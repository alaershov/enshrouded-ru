import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeWalker, readTypes, type Link, type Item, type Perk, type Skill, type Quest, type Buff, type LoreReading } from '../tools/links.ts'
import { classify, category } from '../tools/categories.ts'

test('распознаёт GUID и прямые ID только в полях локализации, включая наследование и варианты', () => {
  const type = (index:number, name:string, primitiveType:string, size:number, innerType?:number) =>
    ({index,name,primitiveType,size,innerType,qualifiedName:'keen::'+name,qualifiedHash:index+100,fieldCount:0})
  const {wanted,scan} = makeWalker([
    type(0,'LocaTagId','TYPEDEF',4),
    type(1,'ObjectReference<keen::LocaTag>','OBJECT_REFERENCE',16),
    type(2,'NameLocaTag','TYPEDEF',16,1),
    type(3,'Component','STRUCT',1),
    { ...type(4,'Base','STRUCT',4,3), structFields:{title:{name:'title',type:0,dataOffset:0}} },
    { ...type(5,'Derived','STRUCT',20,4), structFields:{name:{name:'name',type:2,dataOffset:4}} },
    type(6,'Variant','BLOB_VARIANT',12,3),
    type(7,'Root','BLOB_ARRAY',8,6),
    type(8,'Unrelated','OBJECT_REFERENCE',16,5)
  ])
  assert.ok(!wanted.has(108))
  assert.ok(wanted.has(107))
  const b=Buffer.alloc(40)
  b.writeUInt32LE(8,0)
  b.writeUInt32LE(1,4)
  b.writeUInt32LE(105,8)
  b.writeUInt32LE(8,12)
  b.writeUInt32LE(20,16)
  b.writeUInt32LE(4294967295,20)
  Buffer.from('4324c4d90f1b8347808c1203bdd118ca','hex').copy(b,24)
  const links:Link[]=[]
  scan(107,'test',b,l=>links.push(l))
  assert.deepEqual(links.map(l=>[l.path,l.id,l.via]),[
    ['Root[0].Derived.title',4294967295,'id'],['Root[0].Derived.name',1425447622,'guid']
  ])
  assert.throws(()=>scan(107,'test',b.subarray(0,39),()=>{}),/структура/)
  b.fill(0,20)
  scan(107,'test',b,()=>assert.fail('Пустая ссылка'))
  b.writeUInt32LE(100,4)
  assert.throws(()=>scan(107,'test',b,()=>{}),/массив/)
})

test('каждый LoreReading принадлежит своему компоненту шаблона, включая пустые записки',()=>{
  const type=(index:number,name:string,size:number,primitiveType='STRUCT')=>({
    index,name,size,primitiveType,qualifiedName:'keen::'+name,qualifiedHash:index+100,fieldCount:0
  })
  const field=(name:string,type:number,dataOffset:number)=>({name,type,dataOffset})
  const {scan}=makeWalker([
    type(0,'LocaTagId',4,'TYPEDEF'),type(1,'ObjectReference<keen::LocaTag>',16,'OBJECT_REFERENCE'),
    type(2,'string',8,'STRING'),type(3,'Component',1),
    {...type(4,'LoreReading',12),innerType:3,structFields:{
      description:field('description',0,0),entryName:field('entryName',0,4),unlockMapMarker:field('unlockMapMarker',0,8)}},
    {...type(5,'Variant',8,'BLOB_VARIANT'),innerType:3},
    {...type(6,'Components',16,'STATIC_ARRAY'),innerType:5,fieldCount:2},
    {...type(7,'TemplateResource',28),structFields:{name:field('name',2,0),components:field('components',6,8),title:field('title',0,24)}}
  ])
  const b=Buffer.alloc(56),lore:LoreReading[]=[],links:Link[]=[]
  ;[52,4,104,16,104,20,42,7,8,9].forEach((value,i)=>b.writeUInt32LE(value,i*4))
  b.write('Note',52)
  scan(107,'key',b,l=>links.push(l),{lore})
  assert.deepEqual(lore,[
    {resource:'key',template:'Note',path:'TemplateResource.components[0].LoreReading',
      fields:[{id:7,path:'description'},{id:8,path:'entryName'},{id:9,path:'unlockMapMarker'}]},
    {resource:'key',template:'Note',path:'TemplateResource.components[1].LoreReading',fields:[]}
  ])
  assert.equal(links.at(-1)?.path,'TemplateResource.title')
})

test('предмет читает ключи перков в порядке слотов, пропуская нулевые ссылки без сдвига',()=>{
  const type=(index:number,name:string,size:number,primitiveType='STRUCT')=>({
    index,name,size,primitiveType,qualifiedName:'keen::'+name,qualifiedHash:index+100,fieldCount:0
  })
  const field=(name:string,type:number,dataOffset:number)=>({name,type,dataOffset})
  const {scan}=makeWalker([
    type(0,'LocaTagId',4,'TYPEDEF'),type(1,'ObjectReference<keen::LocaTag>',16,'OBJECT_REFERENCE'),
    type(2,'ItemId',4,'UINT32'),type(3,'PerkReference',16,'OBJECT_REFERENCE'),
    {...type(4,'Perks',64,'STATIC_ARRAY'),innerType:3,fieldCount:4},
    {...type(5,'ItemInfo',72),structFields:{name:field('name',0,0),itemId:field('itemId',2,4),
      perkReferences:field('perkReferences',4,8)}}
  ])
  const b=Buffer.alloc(72),items:Item[]=[]
  const first='fe010203040506070809101112131415',second='00000000000000000000000000000001'
  b.writeUInt32LE(5,4)
  b.write(first,8,'hex')
  b.write(second,40,'hex')
  b.write(first,56,'hex')
  scan(105,'key',b,()=>assert.fail(),{items})
  assert.deepEqual(items[0].perkReferences,[{slot:1,resource:first},{slot:3,resource:second},{slot:4,resource:first}])
})

test('Perk сохраняет техническое имя, тип, повторные ссылки и ресурсы без текста',()=>{
  const type=(index:number,name:string,size:number,primitiveType='STRUCT')=>({
    index,name,size,primitiveType,qualifiedName:'keen::'+name,qualifiedHash:index+100,fieldCount:0
  })
  const field=(name:string,type:number,dataOffset:number)=>({name,type,dataOffset})
  const {scan}=makeWalker([
    type(0,'LocaTagId',4,'TYPEDEF'),type(1,'ObjectReference<keen::LocaTag>',16,'OBJECT_REFERENCE'),
    type(2,'uint32',4,'UINT32'),type(3,'string',8,'STRING'),
    {...type(4,'SkillLevelPerk',8),structFields:{skillId:field('skillId',2,4),level:field('level',2,0)}},
    {...type(5,'Perk',28),structFields:{
      name:field('name',0,0),description:field('description',0,4),debugName:field('debugName',3,8),
      debugSkillLevel:field('debugSkillLevel',4,16),simpleAttributeBuff:field('simpleAttributeBuff',2,24)
    }}
  ])
  const b=Buffer.alloc(44), perks:Perk[]=[], links:Link[]=[]
  b.writeUInt32LE(7,0)
  b.writeUInt32LE(7,4)
  b.writeUInt32LE(20,8)
  b.writeUInt32LE(b.write('Perk_Test_1',28),12)
  b[16]=3
  b.writeUInt32LE(42,20)
  scan(105,'a',b,l=>links.push(l),{perks})
  assert.deepEqual(links.map(l=>l.path),['Perk.name','Perk.description'])
  assert.deepEqual(perks[0],{resource:'a',debugName:'Perk_Test_1',category:'SkillLevel',skillId:42,skillLevel:3,
    fields:[{id:7,path:'name'},{id:7,path:'description'}]})
  b.fill(0)
  b[24]=1
  scan(105,'b',b,()=>assert.fail(),{perks})
  assert.deepEqual(perks[1],{resource:'b',debugName:'',category:'Attribute',fields:[]})
})

test('дерево навыков сохраняет отдельные узлы, их ID, тип, класс и относительные пути',()=>{
  const type=(index:number,name:string,size:number,primitiveType='STRUCT')=>({
    index,name,size,primitiveType,qualifiedName:'keen::'+name,qualifiedHash:index+100,fieldCount:0
  })
  const field=(name:string,type:number,dataOffset:number)=>({name,type,dataOffset})
  const {scan}=makeWalker([
    type(0,'LocaTagId',4,'TYPEDEF'),type(1,'ObjectReference<keen::LocaTag>',16,'OBJECT_REFERENCE'),
    type(2,'SkillNodeId',4,'UINT32'),
    {...type(3,'SkillNodeType',1,'ENUM'),enumFields:{Root:{name:'Root',value:0},PassiveSkill:{name:'PassiveSkill',value:3}}},
    {...type(4,'ClassType',1,'ENUM'),enumFields:{Warrior:{name:'Warrior',value:0}}},
    {...type(5,'SkillTreeNode',16),structFields:{
      id:field('id',2,0),name:field('name',0,4),perLevelEffectDescription:field('perLevelEffectDescription',0,8),
      type:field('type',3,12),classAlignment:field('classAlignment',4,13)
    }},
    {...type(6,'Nodes',8,'BLOB_ARRAY'),innerType:5},
    {...type(7,'SkillTreeResource',8),structFields:{nodes:field('nodes',6,0)}}
  ])
  const b=Buffer.alloc(40), skills:Skill[]=[], links:Link[]=[]
  b.writeUInt32LE(8,0)
  b.writeUInt32LE(2,4)
  b.writeUInt32LE(3576056527,8)
  b.writeUInt32LE(7,12)
  b.writeUInt32LE(8,16)
  b[20]=3
  b.writeUInt32LE(42,24)
  b.writeUInt32LE(7,28)
  scan(107,'tree',b,l=>links.push(l),{skills})
  assert.deepEqual(skills,[
    {resource:'tree',path:'SkillTreeResource.nodes[0]',skillId:3576056527,category:'PassiveSkill',alignment:'Warrior',
      fields:[{id:7,path:'name'},{id:8,path:'perLevelEffectDescription'}]},
    {resource:'tree',path:'SkillTreeResource.nodes[1]',skillId:42,category:'Root',alignment:'Warrior',fields:[{id:7,path:'name'}]}
  ])
  assert.deepEqual(links.map(l=>l.path),skills.flatMap(s=>s.fields.map(f=>s.path+'.'+f.path)))
})

test('кеш типов EML выбирается по версии словаря для Kiln и обычной установки',t=>{
  const dir=mkdtempSync(join(tmpdir(),'enshrouded-types-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const kiln=join(dir,'kiln','eml','cache')
  mkdirSync(kiln,{recursive:true})
  mkdirSync(join(dir,'.cache'))
  writeFileSync(join(kiln,'enshrouded-types.json'),JSON.stringify({version:'2',types:[{name:'New'}]}))
  writeFileSync(join(dir,'.cache','types.json'),JSON.stringify({version:'1',types:[{name:'Old'}]}))
  assert.equal(readTypes(dir,'2')[0].name,'New')
  assert.equal(readTypes(dir,'1')[0].name,'Old')
  assert.throws(()=>readTypes(dir,'3'),/Версия типов/)
})

test('массив эффектов сохраняет ID, тип слота, видимость и записи без локализации',()=>{
  const type=(index:number,name:string,size:number,primitiveType='STRUCT')=>({
    index,name,size,primitiveType,qualifiedName:'keen::'+name,qualifiedHash:index+100,fieldCount:0
  })
  const field=(name:string,type:number,dataOffset:number)=>({name,type,dataOffset})
  const {scan}=makeWalker([
    type(0,'LocaTagId',4,'TYPEDEF'),type(1,'ObjectReference<keen::LocaTag>',16,'OBJECT_REFERENCE'),
    type(2,'BuffTypeId',4,'UINT32'),type(3,'bool',1,'BOOL'),
    {...type(4,'BuffSlotType',1,'ENUM'),enumFields:{Food:{name:'Food',value:0},Debuff:{name:'Debuff',value:2}}},
    {...type(5,'BuffType',16),structFields:{buffTypeId:field('buffTypeId',2,0),slot:field('slot',4,4),
      hideInUi:field('hideInUi',3,5),name:field('name',0,8),description:field('description',0,12)}},
    {...type(6,'Buffs',8,'BLOB_ARRAY'),innerType:5},
    {...type(7,'BuffTypeCollectionResource',8),structFields:{buffs:field('buffs',6,0)}}
  ])
  const b=Buffer.alloc(40), buffs:Buff[]=[], links:Link[]=[]
  ;[8,2,3451821184,2,7,8,42].forEach((v,i)=>b.writeUInt32LE(v,i*4))
  b[29]=1
  scan(107,'key',b,l=>links.push(l),{buffs})
  assert.deepEqual(buffs,[
    {resource:'key',path:'BuffTypeCollectionResource.buffs[0]',buffTypeId:3451821184,category:'Debuff',hideInUi:false,
      fields:[{id:7,path:'name'},{id:8,path:'description'}]},
    {resource:'key',path:'BuffTypeCollectionResource.buffs[1]',buffTypeId:42,category:'Food',hideInUi:true,fields:[]}
  ])
  assert.deepEqual(links.map(l=>l.path),buffs[0].fields.map(f=>buffs[0].path+'.'+f.path))
})

test('задание наследует ID журнала, сохраняет пустой этап и не дублируется из DevJournal',()=>{
  const type=(index:number,name:string,size:number,primitiveType='STRUCT')=>({
    index,name,size,primitiveType,qualifiedName:'keen::'+name,qualifiedHash:index+100,fieldCount:0
  })
  const field=(name:string,type:number,dataOffset:number)=>({name,type,dataOffset})
  const journal={quests:field('quests',7,0)}
  const {scan}=makeWalker([
    type(0,'LocaTagId',4,'TYPEDEF'),type(1,'ObjectReference<keen::LocaTag>',16,'OBJECT_REFERENCE'),
    type(2,'uint32',4,'UINT32'),
    {...type(3,'JournalEntryResource',12),structFields:{entryId:field('entryId',2,0),name:field('name',0,4),text:field('text',0,8)}},
    {...type(4,'Entries',8,'BLOB_ARRAY'),innerType:3},
    {...type(5,'JournalCollectionResource',20),structFields:{entryId:field('entryId',2,0),name:field('name',0,4),
      isTutorial:field('isTutorial',2,8),entries:field('entries',4,12)}},
    {...type(6,'JournalQuestResource',24),innerType:5,structFields:{isMainQuest:field('isMainQuest',2,20)}},
    {...type(7,'Quests',8,'BLOB_ARRAY'),innerType:6},
    {...type(8,'JournalRegistryResource',8),structFields:journal},
    {...type(9,'DevJournalRegistryResource',8),structFields:journal}
  ])
  const b=Buffer.alloc(56), quests:Quest[]=[]
  ;[8,1,42,7,0,12,2,1,99,0,0,100,8,9].forEach((v,i)=>b.writeUInt32LE(v,i*4))
  scan(108,'journal',b,()=>{},{quests})
  scan(109,'dev',b,()=>{},{quests})
  assert.deepEqual(quests,[{resource:'journal',questId:42,path:'JournalRegistryResource.quests[0]',category:'Main',
    stageIds:[99,100],fields:[{id:7,path:'name'},{id:8,path:'entries[1].name'},{id:9,path:'entries[1].text'}]}])
})

test('учитывает контекст, оставляет несколько назначений и отделяет неизвестные строки', () => {
  const link=(id:number,path:string):Link=>({id,path,resource:'test',via:'id'})
  const en={1:'Hold',2:'Hold',3:'Hold',4:'Hold'}
  const result=classify({en,ru:en,version:'test'},[
    link(1,'ItemInfo.name'),link(1,'ItemInfo.name'),link(2,'NpcCollection.npcs[1].name'),
    link(2,'ItemInfo.name'),link(4,'Unknown.name'),link(5,'ItemInfo.description')
  ])
  assert.deepEqual(result.entries[1].categories,['Предметы'])
  assert.equal(result.stats.categories['Предметы'],2)
  assert.deepEqual(result.multiple,[2])
  assert.deepEqual(result.unlinked,[3])
  assert.deepEqual(result.uncertain,[4])
  assert.equal(result.entries[5],undefined)
  const entry=link(1,'JournalRegistryResource.collections[4].entries[2].text')
  assert.equal(category({...entry,tutorial:true}),'Обучение')
  assert.equal(category({...entry,tutorial:false}),'История мира')
  assert.equal(category(link(2,'ItemInfo.uiValues[4].locaId')),'Характеристики')
  assert.equal(category(link(3,'FbUiBundle.locatags.menuStrings.logicEditor.nodes.hold.name')),'Логика')
})
