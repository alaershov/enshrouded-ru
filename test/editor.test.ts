import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { makeEditor } from '../tools/editor.ts'
import { generate, issues } from '../tools/translation.ts'
import { comparePriority, indexTranslationMatches, issueCounts, priorityCounts, rowPriority,
  savedStatus, translationPair, translationProgress } from '../editor/validation.js'

function reviewRow(en:string,ru:string) {
  return {en,ru,flags:[] as string[],missing:false,edit:null as {translation:string}|null}
}

test('счётчики проблем учитывают каждую причину и пропускают строки без замечаний',()=>{
  const rows=[{flags:['meaning','variableOrder']},{flags:['meaning']},{flags:[],status:'test'}]
  assert.deepEqual(issueCounts(rows),{meaning:2,variableOrder:1})
  assert.deepEqual(issueCounts([]),{})
})

test('приоритет учитывает самое важное замечание, ручной выбор и только активные проблемы',()=>{
  const rows=[
    {id:1,flags:[],manualPriority:1},
    {id:2,flags:['wording','lines','sameTranslation']},
    {id:3,flags:['meaning','variableOrder'],manualPriority:5},
    {id:4,flags:['meaning','markup'],notePriorities:{meaning:2}},
    {id:5,flags:['numbers','meaning']},
    {id:6,flags:['markup','lines']},
    {id:7,flags:['variableOrder','wording']}
  ]
  assert.deepEqual(rows.map(rowPriority),[null,3,5,2,1,4,2])
  assert.deepEqual(priorityCounts(rows),{1:1,2:2,3:1,4:1,5:1})
  assert.deepEqual(rows.toSorted(comparePriority).map(r=>r.id),[5,4,7,2,6,3,1])
  assert.equal(rowPriority({flags:['variableOrder'],edit:{translation:'X'},notePriorities:{variableOrder:4}}),2)
})

test('одинаковый перевод отмечается только для разных EN с непустой парой',()=>{
  const a=reviewRow('Use item','Использовать')
  const b=reviewRow(' USE\n ITEM ',' использовать ')
  const c=reviewRow('Activate','Использовать')
  const missing={...c,missing:true}
  const rows=[a,b,missing,reviewRow(' ','Использовать'),reviewRow('Empty',''),reviewRow('Blank',' ')]
  indexTranslationMatches(rows)
  assert.ok(rows.every(r=>!r.flags.length))
  const matches=indexTranslationMatches([...rows,c])
  for (const r of [a,b,c]) assert.deepEqual(r.flags,['sameTranslation'])
  assert.deepEqual(matches(a,a.ru),[c])
  assert.deepEqual(matches(c,c.ru),[a,b])
  assert.deepEqual(matches(missing,missing.ru),[])
  assert.deepEqual(matches(c,'<b>Использовать</b>'),[])
})

test('ввод, сохранение и удаление правки обновляют совпадения у всех участников',()=>{
  const a=reviewRow('Tools','Инструменты')
  const b=reviewRow('Instruments','Инструменты')
  const c=reviewRow('Equipment','Снаряжение')
  const rows=[a,b,c]
  a.flags.push('meaning')
  const matches=indexTranslationMatches(rows)
  assert.deepEqual(matches(b,c.ru),[c])
  assert.deepEqual(matches(b,'Музыкальные инструменты'),[])
  assert.deepEqual(a.flags,['meaning','sameTranslation'])
  assert.deepEqual(c.flags,[])
  b.edit={translation:c.ru}
  indexTranslationMatches(rows)
  assert.deepEqual(rows.map(r=>r.flags),[['meaning'],['sameTranslation'],['sameTranslation']])
  assert.deepEqual(rows.map(rowPriority),[1,3,3])
  b.edit=null
  indexTranslationMatches(rows)
  assert.deepEqual(rows.map(r=>r.flags),[['meaning','sameTranslation'],['sameTranslation'],[]])
  assert.deepEqual(rows.map(rowPriority),[1,3,null])
})

test('допуск симметричен, касается только выбранной пары и учитывает изменения EN и RU',()=>{
  const a={id:0,...reviewRow('Change','Изменить')}
  const b={id:1,...reviewRow('Edit','изменить')}
  const c={id:2,...reviewRow('Customize','Изменить')}
  const pair=translationPair(b,a)
  assert.ok(pair)
  assert.deepEqual(pair,translationPair(a,b))
  a.flags.push('meaning')
  const matches=indexTranslationMatches([a,b],[pair])
  assert.deepEqual(a.flags,['meaning'])
  assert.deepEqual(b.flags,[])
  assert.deepEqual(matches(a,a.ru),[])
  assert.deepEqual(matches(b,b.ru,true),[a])
  const withThird=indexTranslationMatches([a,b,c],[pair])
  assert.deepEqual(withThird(a,a.ru),[c])
  assert.deepEqual(withThird(c,c.ru),[a,b])
  assert.ok([a,b,c].every(r=>r.flags.includes('sameTranslation')))
  b.en='Modify'
  assert.deepEqual(indexTranslationMatches([a,b],[pair])(a,a.ru),[b])
  b.en='Edit'
  a.edit=b.edit={translation:'Поменять'}
  assert.deepEqual(indexTranslationMatches([a,b],[pair])(a,a.edit.translation),[b])
  a.edit=b.edit=null
  assert.deepEqual(indexTranslationMatches([a,b],[])(a,a.ru),[b])
})

async function fixture(t: import('node:test').TestContext, install?:Parameters<typeof makeEditor>[1]) {
  const root = mkdtempSync(join(tmpdir(),'enshrouded-editor-'))
  const server = makeEditor(root,install)
  t.after(async () => {
    await new Promise<void>(resolve=>server.close(()=>resolve()))
    rmSync(root,{recursive:true,force:true})
  })
  mkdirSync(join(root,'data'))
  mkdirSync(join(root,'translations'))
  writeFileSync(join(root,'data/current.json'),JSON.stringify({
    version:'1', en:{7:'Power %k',8:'Play'},ru:{7:'Сила %k',8:'Играть'}
  }))
  writeFileSync(join(root,'translations/ru.json'),'[]')
  writeFileSync(join(root,'translations/glossary.json'),'[]')
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const address=server.address()
  if (!address || typeof address==='string') throw Error('Нет порта')
  const url='http://127.0.0.1:'+address.port
  const post=(route:string,body:object,origin=url)=>fetch(url+'/api/'+route,{
    method:'POST',headers:{'Content-Type':'application/json',origin},body:JSON.stringify(body)
  })
  const read=(name:string)=>JSON.parse(readFileSync(join(root,name),'utf8'))
  return {root,url,post,read}
}

const input={version:'1',before:null,id:7,status:'test',category:'skills',translation:'Мощь %k'}

test('редактор и Lua сохраняют неразрывные пробелы в начале строки и после запятых',async t=>{
  const {post,read,root}=await fixture(t)
  writeFileSync(join(root,'data/current.json'),JSON.stringify({
    version:'1',en:{7:'d,h,min,s'},ru:{7:'дни,часы,минуты,секунды'}
  }))
  const translation='\u00a0д,\u00a0ч,\u00a0мин,\u00a0с'
  assert.equal((await post('edit',{...input,translation})).status,200)
  const rows=read('translations/ru.json')
  assert.equal(rows[0].translation,translation)
  assert.ok(generate('-- GENERATED',rows).includes('"'+translation+'"'))
})

test('установка из редактора принимает только текущую версию и сохранённые правки',async t=>{
  const calls:unknown[]=[]
  const {post,root,read}=await fixture(t,(dir,version,rows)=>{
    calls.push([dir,version,rows])
    throw new Error('Закрой Enshrouded')
  })
  assert.equal((await post('install',{version:'1'},'https://example.org')).status,403)
  assert.equal((await post('install',{version:'2'})).status,409)
  assert.equal((await post('edit',input)).status,200)
  const response=await post('install',{version:'1',rows:[],target:'elsewhere'})
  assert.equal(response.status,400)
  assert.deepEqual(await response.json(),{error:'Закрой Enshrouded'})
  assert.deepEqual(calls,[[root,'1',read('translations/ru.json')]])
})

test('контекст выдаётся по ID и не использует пути от другой версии игры',async t=>{
  const {root,url,read}=await fixture(t)
  const keenglish={7:'<b>Power</b>',8:'Play',9:'Unused'}
  const resourcePaths={8:['FbUiBundle.locatags.menuStrings.pregame.mainMenuPlay']}
  writeFileSync(join(root,'data/current.json'),JSON.stringify({...read('data/current.json'),keenglish}))
  for(const version of ['1','2']) {
    writeFileSync(join(root,'data/catalog.json'),JSON.stringify({version,resourcePaths}))
    const data=await (await fetch(url+'/api/data')).json()
    assert.deepEqual(data.keenglish,keenglish)
    assert.deepEqual(data.catalog,version==='1'?{version,resourcePaths}:null)
    assert.equal(data.en[9],undefined)
  }
})

test('утверждение без правок сохраняется отдельно от текста правки, заменяется и снимается',async t=>{
  const {url,post,read}=await fixture(t)
  const request={...input,status:'unchanged',translation:'Сила %k'}
  assert.equal((await post('edit',{...request,translation:'Мощь %k'})).status,400)
  assert.equal((await post('edit',{...request,status:'approved'})).status,400)
  const saved=await post('edit',request)
  assert.equal(saved.status,200)
  const {row}=await saved.json()
  assert.deepEqual(row,{id:7,source:'Power %k',original:'Сила %k',status:'unchanged'})
  const data=await (await fetch(url+'/api/data')).json()
  assert.deepEqual(data.rows,[row])
  assert.equal(savedStatus(data,7,row),'unchanged')
  assert.equal((await post('edit',input)).status,409)
  const edit=await (await post('edit',{...input,before:row})).json()
  assert.equal(edit.row.translation,input.translation)
  assert.equal((await post('edit',{...request,before:edit.row})).status,200)
  assert.deepEqual(read('translations/ru.json'),[row])
  assert.equal((await post('edit',{...request,before:row,remove:true})).status,200)
  assert.deepEqual(read('translations/ru.json'),[])
  assert.deepEqual(read('data/backups/ru.previous.json'),[row])
})

test('утверждение привязано к обоим текстам и исходным порядкам %k',async t=>{
  const {root,post,read}=await fixture(t)
  const a={type:0,id:1},b={type:0,id:2}
  const translation='Сила %k на %k'
  const data={version:'1',en:{7:'Power %k for %k'},ru:{7:translation},arguments:{en:{7:[a,b]},ru:{7:[b,a]}}}
  writeFileSync(join(root,'data/current.json'),JSON.stringify(data))
  const request={...input,status:'unchanged',translation}
  assert.equal((await post('edit',{...request,argumentOrder:[a,b]})).status,400)
  assert.equal((await post('edit',request)).status,200)
  const [row]=read('translations/ru.json')
  assert.equal(savedStatus(data,7,row),'unchanged')
  assert.equal(savedStatus({...data,ru:{7:'Новый текст'}},7,row),'stale')
  assert.equal(savedStatus({...data,en:{}},7,row),'stale')
  assert.equal(savedStatus(data,7,{...row,enOrder:[b,a]}),'stale')
  assert.equal(savedStatus(data,7,{...row,ruOrder:[a,b]}),'stale')
  const changed=await post('edit',{...input,before:row,translation:translation+'!'})
  assert.equal(changed.status,200)
  assert.equal('ruOrder' in (await changed.json()).row,false)
})

test('готовность суммирует актуальные утверждения, каждая строка имеет один статус',()=>{
  const rows=['none','draft','test','approved','unchanged','stale','unchanged'].map(status=>({status}))
  assert.deepEqual(translationProgress(rows),{done:3,total:7,
    counts:{none:1,draft:1,test:1,approved:1,unchanged:2,stale:1}})
  assert.equal(translationProgress([]).done,0)
  const a={...reviewRow('Change','Изменить'),status:'unchanged'}
  const b=reviewRow('Edit','Изменить')
  assert.deepEqual(indexTranslationMatches([a,b])(a,a.ru),[b])
  assert.deepEqual(a.flags,[])
  assert.deepEqual(b.flags,['sameTranslation'])
})

test('API сохраняет отдельную перестановку, отклоняет подмену и удаляет порядок при возврате к RU',async t=>{
  const {root,post,read}=await fixture(t)
  const a={type:0,id:0}, b={type:2,id:0}
  const translation='Сила %k на %k'
  writeFileSync(join(root,'data/current.json'),JSON.stringify({
    version:'1',en:{7:'Power %k for %k'},ru:{7:translation},arguments:{en:{7:[a,b]},ru:{7:[a,b]}}
  }))
  for (const argumentOrder of [[a,b],[b,b],[a],[],[null,b],[a,{type:2,id:1}],['A','B']]) {
    assert.equal((await post('edit',{...input,translation,argumentOrder,status:'draft'})).status,400)
  }
  const saved=await post('edit',{...input,translation,argumentOrder:[b,a]})
  assert.equal(saved.status,200)
  const {row}=await saved.json()
  assert.deepEqual(read('translations/ru.json')[0].argumentOrder,[b,a])
  assert.equal((await post('edit',{...input,translation,argumentOrder:[b,a]})).status,409)
  const reset=await post('edit',{...input,before:row,translation:'Мощь %k на %k',argumentOrder:null})
  assert.equal(reset.status,200)
  assert.equal(read('translations/ru.json')[0].argumentOrder,undefined)
})

test('API требует аргументы EN даже при правке только текста и сохраняет исправление только привязок',async t=>{
  const {root,post,read}=await fixture(t)
  const a={type:2,id:1}, b={type:2,id:2}, c={type:2,id:3}
  const translation='Шанс %k, на %k урон %k'
  writeFileSync(join(root,'data/current.json'),JSON.stringify({
    version:'1',en:{7:'Chance %k, damage %k for %k'},ru:{7:translation},arguments:{en:{7:[a,b,c]},ru:{7:[c,c,b]}}
  }))
  const edit={...input,translation:translation+'!'}
  for (const argumentOrder of [null,undefined,[c,c,b],[c,b,c]]) {
    assert.equal((await post('edit',{...edit,argumentOrder})).status,400)
  }
  const argumentOrder=[a,c,b]
  for (const text of [translation+' %k',translation.replace('%k','')]) {
    assert.equal((await post('edit',{...input,translation:text,argumentOrder})).status,400)
  }
  const saved=await post('edit',{...input,translation,argumentOrder})
  assert.equal(saved.status,200)
  const {row}=await saved.json()
  assert.deepEqual(row.argumentOrder,argumentOrder)
  assert.equal((await post('edit',{...edit,before:row,argumentOrder:null})).status,400)
  assert.deepEqual(read('translations/ru.json'),[row])
})

test('отметки хранятся отдельно, проверяются по сохранённому переводу и снимаются с резервной копией',async t=>{
  const {url,post,read}=await fixture(t)
  const load=async()=> (await (await fetch(url+'/api/data')).json()).allowedMatches
  assert.deepEqual(await load(),[])
  const pair={ids:[7,8],en:['power %k','play'],ru:'играть'}
  const request={version:'1',pair,allow:true}
  assert.equal((await post('match',request)).status,409)
  assert.equal((await post('edit',{...input,status:'draft',translation:'Играть'})).status,200)
  assert.equal((await post('match',{...request,version:'0'})).status,409)
  assert.equal((await post('match',{...request,pair:{...pair,ids:[7,999]}})).status,400)
  assert.equal((await post('match',{...request,pair:{...pair,en:['old','play']}})).status,409)
  assert.equal((await post('match',request)).status,200)
  assert.deepEqual(await load(),[pair])
  assert.deepEqual(read('translations/allowed-matches.json'),[pair])
  assert.equal((await post('match',request)).status,409)
  assert.equal((await post('match',{...request,allow:false})).status,200)
  assert.deepEqual(await load(),[])
  assert.deepEqual(read('data/backups/allowed-matches.previous.json'),[pair])
  assert.equal(read('translations/ru.json')[0].translation,'Играть')
})

test('порядок одинаковых %k проверяется по контексту официальной пары, отдельно от сборки',async t=>{
  const {root,url,post}=await fixture(t)
  const en='%k damage for %k seconds',ru='На %k сек.\nурон %k'
  writeFileSync(join(root,'data/current.json'),JSON.stringify({
    version:'1',en:{7:en,8:en,9:'New',10:en},ru:{7:ru,8:'Другой текст',9:ru,10:ru}
  }))
  const note='Урон и время поменялись местами.'
  writeFileSync(join(root,'translations/review.json'),JSON.stringify({
    variableOrder:[{ids:[7,8,9],en:'damage for',ru:'На %k сек.',note,priority:4,inGame:'Сверь секунды.'}]
  }))
  const data=await (await fetch(url+'/api/data')).json()
  assert.deepEqual(data.notes,{7:{variableOrder:note}})
  assert.deepEqual(data.notePriorities,{7:{variableOrder:4}})
  assert.deepEqual(data.gameChecks,{7:'Сверь секунды.'})
  assert.deepEqual(issues(en,ru,data.notes[7]),['lines','variableOrder'])
  const translation='Урон %k на %k сек.'
  assert.deepEqual(issues(en,translation),[])
  assert.equal((await post('edit',{...input,translation})).status,200)
})

test('сохранение, конкурентная правка, смена статуса, удаление и копия',async t=>{
  const {post,read,url}=await fixture(t)
  const saved=await post('edit',input)
  assert.equal(saved.status,200)
  const {row}=await saved.json()
  assert.equal(row.original,'Сила %k')
  assert.equal(row.source,'Power %k')
  assert.deepEqual((await (await fetch(url+'/api/data')).json()).rows,[row])
  assert.equal((await post('edit',input)).status,409)
  const approved=await post('edit',{...input,before:row,status:'approved'})
  const confirmed=(await approved.json()).row
  assert.equal(confirmed.status,'approved')
  assert.equal((await post('edit',{...input,before:confirmed,remove:true})).status,200)
  assert.deepEqual(read('translations/ru.json'),[])
  assert.deepEqual(read('data/backups/ru.previous.json'),[confirmed])
})

test('защита от сломанных переводов, чужих запросов и старой версии',async t=>{
  const {post,url}=await fixture(t)
  const broken={...input,translation:'Мощь'}
  assert.equal((await post('edit',broken)).status,400)
  assert.equal((await post('edit',{...broken,status:'draft'})).status,200)
  assert.equal((await post('edit',{...input,version:'0'})).status,409)
  assert.equal((await post('edit',input,'http://other.invalid')).status,403)
  assert.equal((await fetch(url+'/translations/ru.json')).status,404)
  assert.equal((await post('build',{version:'1',variant:'probe'})).status,400)
})

test('ручной приоритет сохраняется отдельно, сбрасывается и привязан к исходным текстам',async t=>{
  const {url,post,read,root}=await fixture(t)
  const load=async()=> (await (await fetch(url+'/api/data')).json()).manualPriorities
  const request={version:'1',id:7,before:null,priority:2}
  assert.deepEqual(await load(),{})
  for(const priority of [0,6,2.5,'2',true,undefined])
    assert.equal((await post('priority',{...request,priority})).status,400)
  assert.equal((await post('priority',{...request,id:9})).status,400)
  assert.equal((await post('priority',{...request,version:'0'})).status,409)
  assert.equal((await post('priority',request)).status,200)
  assert.deepEqual(await load(),{7:2})
  assert.equal((await post('priority',{...request,priority:3})).status,409)
  assert.equal((await post('priority',{...request,before:2,priority:null})).status,200)
  assert.deepEqual(await load(),{})
  assert.equal(read('data/backups/priorities.previous.json')[7].priority,2)
  assert.deepEqual(read('translations/ru.json'),[])
  assert.equal((await post('priority',request)).status,200)
  const data=read('data/current.json')
  data.ru[7]='Другой перевод %k'
  writeFileSync(join(root,'data/current.json'),JSON.stringify(data))
  assert.deepEqual(await load(),{})
})

test('отдельное назначение категории без перевода и защита от перезаписи',async t=>{
  const {post,read,url}=await fixture(t)
  const request={version:'1',id:8,before:null,category:'Меню',subcategory:'Главное меню'}
  const saved=await post('category',request)
  assert.equal(saved.status,200)
  const {value}=await saved.json()
  const data=await (await fetch(url+'/api/data')).json()
  assert.deepEqual(data.overrides[8],value)
  assert.equal(data.catalog,null)
  assert.deepEqual(read('translations/ru.json'),[])
  assert.equal((await post('category',request)).status,409)
  assert.equal((await post('category',{...request,id:9})).status,400)
  assert.equal((await post('category',{...request,version:'0'})).status,409)
  assert.equal((await post('category',{...request,before:value,category:'',subcategory:''})).status,200)
  assert.deepEqual(read('data/backups/categories.previous.json'),{8:value})
  assert.equal(read('translations/categories.json')[8].category,'')
})

test('словарь терминов, уникальность, исправление и удаление',async t=>{
  const {post,read}=await fixture(t)
  const term={en:'Power',ru:'Сила'}
  assert.equal((await post('term',{...term,before:null})).status,200)
  assert.equal((await post('term',{...term,en:'power',before:null})).status,400)
  const edited={...term,ru:'Мощь'}
  assert.equal((await post('term',{...edited,before:term})).status,200)
  assert.deepEqual(read('translations/glossary.json'),[edited])
  assert.equal((await post('term',{before:term,remove:true})).status,409)
  assert.equal((await post('term',{before:edited,remove:true})).status,200)
  assert.deepEqual(read('translations/glossary.json'),[])
})
