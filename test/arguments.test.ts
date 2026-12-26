import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readTags, type ArgumentTable } from '../tools/archive.ts'
import { argumentInfo, type Link } from '../tools/links.ts'
import { translationQueue, argumentIssue, changeArgument, countSlots, missingArguments, sourceParts, validOrder, issues } from '../editor/validation.js'
import { diffParts } from '../editor/diff.js'
import { generate, selectEdits, type Edit } from '../tools/translation.ts'

test('исправленная строка переходит из проблем в тест и после утверждения покидает обе очереди',()=>{
  const en='%k damage for %k seconds'
  const original=issues(en,'%k секунд урона за %k',{variableOrder:'Сверь урон и время.'})
  assert.equal(translationQueue({status:'none',flags:original}),'review')
  const flags=issues(en,'%k урона за %k секунд')
  assert.equal(translationQueue({status:'test',flags}),'test')
  for(const status of ['draft','approved','unchanged','none'])
    assert.equal(translationQueue({status,flags}),null)
  assert.equal(translationQueue({status:'test',flags:['sameTranslation']}),'review')
  assert.equal(translationQueue({status:'stale',flags:['stale']}),'review')
})

test('arguments читаются по относительному смещению, сохраняют порядок, повторы и нулевой ID',()=>{
  const bytes=Buffer.alloc(64)
  bytes.writeUInt32LE(8,0)
  bytes.writeUInt32LE(1,4)
  bytes.writeUInt32LE(7,8)
  bytes.writeUInt32LE(20,12)
  bytes.writeUInt32LE(bytes.write('%k%k%k',32),16)
  bytes.writeUInt32LE(20,20)
  bytes.writeUInt32LE(3,24)
  bytes.writeUInt32LE(0xffffffff,40)
  bytes.writeUInt32LE(2,44)
  bytes.writeUInt32LE(0xffffffff,56)
  bytes.writeUInt32LE(2,60)
  const args:ArgumentTable={}
  assert.equal(readTags(bytes,args)[7],'%k%k%k')
  assert.deepEqual(args[7],[{type:2,id:0xffffffff},{type:0,id:0},{type:2,id:0xffffffff}])
  assert.throws(()=>readTags(bytes.subarray(0,63),{}),/границу/)
})

test('метки совпадают по типу и ID, порядок берётся отдельно для EN и RU',()=>{
  const a={type:2,id:4}, b={type:2,id:9}, c={type:0,id:4}
  const data={
    en:{7:'<b>%k</b> 50%% %k %k'},ru:{7:'%k %k %k'},
    arguments:{en:{7:[a,b,c]},ru:{7:[b,a,b]}},
    catalog:{argumentInfo:{configs:{7:{4:{format:'Percentage',value:0.25},9:{value:5}}}}}
  }
  const slots=(lang:string)=>sourceParts(data,7,lang).filter(p=>p.letter)
  assert.deepEqual(slots('en').map(p=>[p.letter,p.label]),[['A','25%'],['B','5'],['C','']])
  assert.deepEqual(slots('ru').map(p=>p.letter),['B','A','B'])
  assert.equal(sourceParts(data,7,'en').map(p=>p.text).join(''),data.en[7])
  data.arguments.ru[7].pop()
  assert.ok(slots('ru').every(p=>p.letter==='?' && !p.raw))
})

test('одинаковый configId у разных навыков не переносит значение на другую строку',()=>{
  const args={1:[{type:2,id:9}],2:[{type:2,id:9}]}
  const data={version:'1',en:{},ru:{},arguments:{en:args,ru:args}}
  const link=(id:number,node:number):Link=>({id,path:'SkillTreeResource.nodes['+node+'].description',resource:'r',via:'id'})
  const configs=new Map([
    ['r/SkillTreeResource.nodes[0]/9',{value:5,scaled:false}],
    ['r/SkillTreeResource.nodes[1]/9',{value:8,scaled:false}]
  ])
  const info=argumentInfo(data,[link(1,0),link(2,1),link(2,0)],configs,[])
  assert.equal(info.configs[1][9].value,5)
  assert.equal(info.configs[2],undefined)
})

test('52545612: шанс вместо повторной длительности, сохранение порядка RU и сборка без изменения текста',()=>{
  const id=52545612
  const en=[3873308466,2433146344,3818255048,1986484213,3817825337,893974534,2508806332,3384989681]
    .map(id=>({type:2,id}))
  const ru=[en[7],en[1],en[2],en[7],...en.slice(3,7)]
  const source='Chance %k, health %k, mana %k, buffs %k %k %k %k for %k'
  const original='Шанс %k, здоровье %k, мана %k, на %k усиления %k %k %k %k'
  const data={version:'1',en:{[id]:source},ru:{[id]:original},arguments:{en:{[id]:en},ru:{[id]:ru}}}
  const order=changeArgument(data,id,ru,0,en[0])
  assert.equal(validOrder(data,id,ru),false)
  assert.deepEqual(missingArguments(en,ru),[en[0]])
  assert.deepEqual(missingArguments(ru,en),[en[7]])
  assert.equal(validOrder(data,id,order),true)
  assert.deepEqual(changeArgument(data,id,order,1,en[2]),[en[0],en[2],en[1],...ru.slice(3)])
  const official=sourceParts(data,id,'ru')
  const preview=sourceParts(data,id,'ru',original,order)
  const letters=(parts:typeof preview)=>parts.map(p=>p.letter).join('')
  assert.equal(letters(official),'HBCHDEFG')
  assert.equal(letters(preview),'ABCHDEFG')
  assert.deepEqual(diffParts(official,preview).map(line=>letters(line.filter(p=>p.changed))),['H','A'])
  const edit:Edit={id,source,original,translation:original,argumentOrder:order,category:'auto',status:'test'}
  const lua=generate('-- GENERATED',selectEdits(data,[edit],true))
  assert.deepEqual([...lua.matchAll(/type="Config", id=(\d+)/g)].map(m=>Number(m[1])),order.map(a=>a.id))
  assert.throws(()=>selectEdits(data,[{...edit,argumentOrder:ru}],true),/аргументов/)
  assert.throws(()=>selectEdits(data,[{...edit,translation:original+'!',argumentOrder:undefined}],true),/аргументов/)
  assert.throws(()=>selectEdits(data,[{...edit,argumentOrder:order.with(3,en[0])}],true),/аргументов/)
  assert.throws(()=>selectEdits({...data,arguments:undefined},[edit],true),/аргументов/)
})

test('число позиций задаёт EN, допустимы только исходные повторы и типы',()=>{
  const a={type:0,id:0}, b={type:2,id:0}, c={type:1,id:1}
  const en=[a,b,a], ru=[a,b,c]
  const data={en:{7:'%k %%k %k %k'},ru:{7:'%k %k %k'},arguments:{en:{7:en},ru:{7:ru}}}
  assert.equal(argumentIssue(data,7),true)
  assert.deepEqual(missingArguments(en,ru),[a])
  assert.deepEqual(changeArgument(data,7,ru,2,a),en)
  assert.deepEqual(changeArgument(data,7,[a],0,b),[b,a,a])
  assert.deepEqual(changeArgument(data,7,[a,b,a,c],2,b),[a,a,b])
  assert.equal(validOrder(data,7,[b,a,a]),true)
  assert.equal(validOrder(data,7,[b,a,b]),false)
  assert.equal(validOrder(data,7,[b,a,c]),false)
  assert.equal(validOrder(data,7,[b,a,{type:0,id:'0'}]),false)
  data.arguments.ru[7]=[b,a,a]
  assert.equal(argumentIssue(data,7),false)
  data.en[7]='%k %k'
  assert.equal(argumentIssue(data,7),true)
  assert.equal(validOrder(data,7,en),false)
})

test('diff сохраняет теги, переменные и пробелы, различает русские слова и переносы',()=>{
  const data={en:{},ru:{7:'<b>Ее</b> %%k\n%k!'},arguments:{ru:{7:[{type:0,id:0}]}}}
  const mine='<b>Её</b> %%k %k!'
  assert.equal(countSlots(mine),1)
  const parts=sourceParts(data,7,'ru')
  const [a,b]=diffParts(parts,sourceParts(data,7,'ru',mine))
  assert.deepEqual([a,b].map(line=>line.map(p=>p.text).join('')),[data.ru[7],mine])
  assert.deepEqual([a,b].map(line=>line.filter(p=>p.changed).map(p=>p.text)),[['Ее','\n'],['Её',' ']])
  assert.ok(diffParts(parts,parts).flat().every(p=>!p.changed))
  assert.deepEqual(diffParts([],parts)[1].map(p=>p.text).join(''),data.ru[7])
})
