import { test } from 'node:test'
import assert from 'node:assert/strict'
import { catalog } from '../tools/catalog.ts'
import { makeCatalog, matchesCategory, classifyRow, indexSearch, matchingPath, matchesSearch, matchesItem, norm, questSections } from '../editor/catalog.js'
import { classify } from '../tools/categories.ts'
import type { Link, Perk, Skill, Quest, Buff } from '../tools/links.ts'

const en={1:'Wood',2:'Description',3:'Quest',4:'Quest step',5:'Unrelated',6:'Other quest'}
const snapshot={version:'1',en,ru:en}
const link=(id:number,path:string):Link=>({id,path,resource:'journal',via:'id'})

test('поиск находит Keenglish и любой путь и не смешивает поля предметов с общим ID',()=>{
  const row={id:1,en:'Gloves',ru:'Перчатки',edit:{translation:'Рукавицы'}}
  const paths=['ItemInfo.name','FbUiBundle.menu.crafting.recipes.trees[7].label']
  const data={keenglish:{1:'Armor_T7_<b>Tank</b>_Arms_name'},catalog:{resourcePaths:{1:paths}}}
  indexSearch(row,data)
  for(const q of ['1','перчатки','GLOVES','рукавицы','Armor_T7_Tank','itemINFO.name','trees[7].Label'])
    assert.ok(matchesSearch(row,norm(q)),q)
  assert.equal(matchingPath(row,'trees[7]'),1)
  assert.ok(!matchesSearch(row,'trees[8]'))
  const item={itemId:22,resource:'abc',fields:[{id:1,path:'name'}]}
  const byId=new Map([[1,row]])
  assert.ok(matchesItem(item,byId,'iteminfo.name'))
  assert.ok(matchesItem(item,byId,'armor_t7'))
  assert.ok(!matchesItem(item,byId,'fbui'))
  indexSearch(row,{})
  assert.ok(!matchesSearch(row,'armor_t7'))
  assert.ok(matchesSearch(row,'рукавицы'))
})

test('перевод с неразрывным пробелом находится и по обычному пробелу',()=>{
  const row={id:1,en:'2m roofs',ru:'Крыши: 2 м',edit:{translation:'Крыши длиной 2\u00a0м'}}
  indexSearch(row,{})
  assert.ok(matchesSearch(row,'длиной 2 м'))
  assert.ok(matchesSearch(row,'длиной 2\u00a0м'))
})

test('карточки перков различают варианты с общим ID и не дублируют группы связанных строк',()=>{
  const item={itemId:22,resource:'abc',category:'Weapons',fields:[{id:1,path:'name'}]}
  const perks:Perk[]=['t2','t1'].map(resource=>({resource,category:'Other',debugName:'Perk_Test_'+resource,
    fields:[{id:1,path:'name'},{id:2,path:'description'},{id:1,path:'uiValues[0].locaId'}]}))
  const links=perks.flatMap(p=>p.fields.map(f=>({...link(f.id,'Perk.'+f.path),resource:p.resource})))
  const index=catalog(snapshot,[...links,link(1,'ItemInfo.name')],[item],perks)
  assert.equal(index.groups.length,0)
  assert.deepEqual(index.tags[1],[['Перки','Название'],['Характеристики','Перки'],['Предметы','Общее']])
  const data={catalog:index,overrides:{},keenglish:{2:'Perk_Hint'}}
  const rows=[{id:1,en:en[1],ru:'Лес',edit:{translation:'Древесина'}},{id:2,en:en[2],ru:'Описание'}]
  for(const row of rows)indexSearch(row,data)
  const model=makeCatalog(data,rows)
  assert.deepEqual(model.perks.map(p=>p.resource),['t1','t2'])
  assert.deepEqual(model.byId.get(1).owners.map(o=>o.kind),['items','perks','perks'])
  const perk=model.perks[0]
  assert.equal(perk.name,rows[0])
  for(const q of ['perk_test_t1','perk.uivalues[0]','perk_hint','древесина','description','лес','2'])
    assert.ok(matchesItem(perk,model.byId,q),q)
  assert.ok(!matchesItem(perk,model.byId,'perk_test_t2'))
  assert.ok(!matchesItem(perk,model.byId,'iteminfo.name'))
  assert.ok(!matchesItem(item,model.byId,'perk.name'))
})

test('перки предмета сохраняют порядок и повторы, обратный список различает одноимённые предметы',()=>{
  const perks:Perk[]=['a','b','c'].map(resource=>({resource,debugName:'perk_'+resource,
    category:'Other',fields:[{id:1,path:'name'}]}))
  const items=[['b','a','b','unknown'],['b']].map((refs,i)=>({resource:'i'+i,itemId:10+i,category:'Weapons',
    fields:[{id:1,path:'name'}],perkReferences:refs.map((resource,j)=>({resource,slot:j+1}))}))
  const {equipment}=makeCatalog({catalog:{items,perks},overrides:{}},[{id:1,en:'Wood',ru:'Дерево'}])
  assert.deepEqual(equipment.get(items[0]).map(l=>l.target?.resource),['b','a','b',undefined])
  assert.deepEqual(equipment.get(perks[1]).map(l=>[l.target.itemId,l.slots]),[[10,[1,3]],[11,[1]]])
  assert.deepEqual(equipment.get(perks[2]),[])
})

test('навыки и перки связаны в обе стороны только по ID узла, независимо от общих строк',()=>{
  const skills:Skill[]=[42,43].map((skillId,i)=>({skillId,resource:'tree',path:'SkillTreeResource.nodes['+i+']',
    category:'PassiveSkill',alignment:'Warrior',fields:[{id:1,path:'name'},{id:2,path:'description'}]}))
  const perks:Perk[]=[42,42,99,undefined].map((skillId,i)=>({skillId,resource:'p'+i,debugName:'Perk_Test_'+i,
    category:skillId?'SkillLevel':'Other',fields:[{id:i===0?3:1,path:'name'}]}))
  const links=skills.flatMap(s=>s.fields.map(f=>({...link(f.id,s.path+'.'+f.path),resource:s.resource})))
  const index=catalog(snapshot,links,[],perks,skills)
  assert.deepEqual(index.groups,[])
  const data={catalog:index,overrides:{}}
  const rows=[1,2,3].map(id=>({id,en:en[id],ru:en[id]}))
  for(const row of rows)indexSearch(row,data)
  const {related,byId}=makeCatalog(data,rows)
  const skill=skills.find(s=>s.skillId===42)!
  const targets=related.get(skill)
  assert.deepEqual(targets.map(p=>p.resource).sort(),['p0','p1'])
  for(const p of targets)assert.deepEqual(related.get(p),[skill])
  assert.equal(related.size,3)
  assert.equal(byId.get(2).owners.length,2)
  for(const q of ['42','воин','skilltreeresource.nodes[0].name','description'])assert.ok(matchesItem(skill,byId,q),q)
  assert.ok(!matchesItem(skill,byId,'nodes[1]'))
  assert.ok(!matchesItem(skill,byId,'perk.name'))
})

test('эффекты с общей строкой различаются по ID и пути, повторные поля не дублируют контекст',()=>{
  const buffs:Buff[]=[42,43].map((buffTypeId,i)=>({buffTypeId,resource:'journal',
    path:'BuffTypeCollectionResource.buffs['+i+']',category:i?'Debuff':'Food',hideInUi:!!i,
    fields:[{id:1,path:'name'},{id:2,path:'impactValues.simple[0].FloatImpactConfig.locaTag'},
      {id:2,path:'uiValues[0].locaId'}]}))
  const links=buffs.flatMap(b=>b.fields.map(f=>link(f.id,b.path+'.'+f.path)))
  const index=catalog(snapshot,links,[],[],[],[],buffs)
  assert.deepEqual(index.groups,[])
  const data={catalog:index,overrides:{}}
  const rows=[1,2].map(id=>({id,en:en[id],ru:en[id]}))
  for(const row of rows)indexSearch(row,data)
  const model=makeCatalog(data,rows)
  assert.deepEqual(model.byId.get(2).owners,model.buffs)
  assert.deepEqual(model.buffs.map(b=>b.type),['Еда','Ослабление · Скрыт в игре'])
  const first=model.buffs[0]
  for(const q of ['42','еда','buffs[0].uivalues[0]','description'])assert.ok(matchesItem(first,model.byId,q),q)
  assert.ok(!matchesItem(first,model.byId,'buffs[1]'))
  assert.ok(!matchesItem(first,model.byId,'43'))
})

test('точное поле уточняет категорию, метки Keenglish не создают вымышленных связей',()=>{
  const data={...snapshot,keenglish:{1:'02_00 journal page name dummy: Test',2:'ArmorSetTag_T6_Mage',
    3:'03_01 Journal page description dummy: Text',4:'02_00 Note name dummy: Name',5:'Wood'}}
  const links=[link(1,'JournalRegistryResource.quests[1].entries[0].name'),
    link(2,'FbUiBundle.menu.crafting.recipes.trees[1].groups[2].sets[3].label'),
    link(6,'TemplateResource.components[40].ShroudForge.name')]
  const index=catalog(data,links,[])
  assert.deepEqual(index.tags,{
    1:[['Задания','Названия этапов']],2:[['Ремесло','Комплекты брони']],
    3:[['Журнал','Текст']],4:[['История мира','Название']],6:[['Ремесло','Кузницы самоцветов']]
  })
  const report=classify(data,links)
  assert.deepEqual(report.inferred,[3,4])
  assert.deepEqual(report.unlinked,[3,4,5])
  assert.deepEqual(report.entries[3],{categories:['Журнал'],links:[]})
  assert.equal(index.resourcePaths[3],undefined)
  const {byId}=makeCatalog({catalog:index,overrides:{3:{category:'Задания',subcategory:'Название'}}},[{id:3}])
  assert.ok(matchesCategory(byId.get(3),'Задания','Название'))
})

test('подразделы интерфейса учитывают вложенные поля и различают volume и volumetric',()=>{
  const fields=['locatags.rpgTerms.npcNames.farmer','locatags.rpgTerms.attributes.health.displayInfo.tooltip',
    'locatags.menuStrings.settings.volumeMaster','locatags.menuStrings.settings.volumetricShadowQuality',
    'emotes[0].chatMessage','loreIntro.allSlides[0].slideText']
  const result=catalog(snapshot,fields.map((p,i)=>link(i+1,'FbUiBundle.'+p)),[])
  assert.deepEqual(result.tags,{
    1:[['Персонажи','Имена']],2:[['Характеристики','Описания параметров']],
    3:[['Настройки','Звук и речь']],4:[['Настройки','Изображение']],
    5:[['Эмоции','Сообщения в чате']],6:[['История мира','Вступление']]
  })
})

test('контекст хранит точные пути независимо от категории, групп и повторов',()=>{
  const {resourcePaths}=catalog(snapshot,[
    link(1,'ItemInfo.name'),{...link(1,'ItemInfo.name'),resource:'another'},
    link(2,'FbUiBundle.locatags.uiActions.playLoreVideo'),
    link(3,'DevJournalRegistryResource.quests[7].name'),
    link(3,'JournalRegistryResource.quests[7].name'),
    link(4,'TemplateResource.components[2].NpcDialog.dialogResource.dialogOptions[1].optionText'),
    link(4,'Unknown.field'),link(7,'Unknown.missing')
  ],[])
  assert.deepEqual(resourcePaths,{
    1:['ItemInfo.name'],
    2:['FbUiBundle.locatags.uiActions.playLoreVideo'],
    3:['JournalRegistryResource.quests[7].name','DevJournalRegistryResource.quests[7].name'],
    4:['TemplateResource.components[2].NpcDialog.dialogResource.dialogOptions[1].optionText','Unknown.field']
  })
})

test('группирует этапы одного задания по порядку, не смешивая соседние задания',()=>{
  const result=catalog(snapshot,[
    link(3,'JournalRegistryResource.quests[1].name'),
    link(4,'JournalRegistryResource.quests[1].entries[0].name'),
    link(2,'JournalRegistryResource.quests[1].entries[0].text'),
    link(6,'JournalRegistryResource.quests[2].name')
  ],[])
  assert.deepEqual(result.tags[4],[['Задания','Названия этапов']])
  assert.equal(result.groups.length,1)
  assert.deepEqual(result.groups[0].fields.map(f=>f.id),[3,4,2])
  assert.equal(result.groups[0].fields[1].path,'Этап 1 · Название')
})

test('карточка задания сохраняет повторные метки, этапы без перевода и отдельный контекст',()=>{
  const quest:Quest={resource:'journal',questId:77,category:'Main',path:'JournalRegistryResource.quests[5]',
    stageIds:[42,43],fields:[{id:3,path:'name'},{id:4,path:'entries[0].name'},{id:2,path:'entries[0].text'},
      {id:1,path:'entries[0].mapMarkerReference'},{id:99,path:'entries[1].name'},{id:1,path:'entries[1].mapMarkerReference'}]}
  const links=quest.fields.map(f=>link(f.id,quest.path+'.'+f.path))
  const index=catalog(snapshot,links,[],[],[],[quest])
  const data={catalog:index,overrides:{}}
  const rows=Object.keys(en).map(id=>({id:Number(id),en:en[id],ru:en[id]}))
  for(const row of rows)indexSearch(row,data)
  const {quests,byId}=makeCatalog(data,rows)
  assert.deepEqual(byId.get(1).owners,quests)
  assert.deepEqual(byId.get(2).owners,quests)
  const {header,stages}=questSections(quests[0])
  assert.deepEqual(header,[{id:3,path:'name'}])
  assert.deepEqual(stages.map(s=>[s.id,...s.fields.map(f=>f.id)]),[[42,4,2,1],[43,99,1]])
  for(const q of ['77','43','99','quests[5].entries[1]','description','quest step'])assert.ok(matchesItem(quests[0],byId,q))
  assert.ok(!matchesItem(quests[0],byId,'quests[6]'))
})

test('один ID в двух предметах, парная фильтрация, переопределение и сброс',()=>{
  const items=['Weapons','Materials'].map((category,index)=>({
    category,resource:'key'+index,itemId:index,fields:[{id:1,path:'name'},{id:2,path:'description'},{id:1,path:'caption'}]
  }))
  const links=items.map(i=>({...link(1,'ItemInfo.name'),itemCategory:i.category,resource:i.resource}))
  const index=catalog(snapshot,[...links,link(1,'JournalRegistryResource.quests[0].name')],items)
  const rows=Object.keys(en).map(id=>({id:Number(id)}))
  const {byId}=makeCatalog({catalog:index,overrides:{}},rows)
  const r=byId.get(1)
  assert.equal(r.owners.length,2)
  assert.ok(r.owners.every(o=>o.fields.some(f=>f.id===2)))
  assert.ok(matchesCategory(r,'Предметы','Оружие'))
  assert.ok(matchesCategory(r,'Предметы','Материалы'))
  assert.ok(matchesCategory(r,'Задания','Название'))
  assert.ok(!matchesCategory(r,'Предметы','Название'))
  assert.ok(matchesCategory(byId.get(5),'Без категории',''))
  r.edit={category:'items'}
  classifyRow(r,{})
  assert.ok(matchesCategory(r,'Предметы','Материалы'))
  classifyRow(r,{1:{category:'Диалоги',subcategory:'Приветствия'}})
  assert.ok(matchesCategory(r,'Диалоги','Приветствия'))
  assert.ok(!matchesCategory(r,'Предметы',''))
  classifyRow(r,{1:{category:'',subcategory:''}})
  assert.ok(matchesCategory(r,'Задания','Название'))
  assert.equal(r.manual,false)
})
