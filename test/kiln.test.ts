import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { installKiln } from '../tools/kiln.ts'
import type { TranslationRow } from '../tools/translation.ts'

function fixture(t:TestContext) {
  const root = mkdtempSync(join(tmpdir(),'kiln-install-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const game = join(root,'game'), kiln = join(game,'kiln'), target = join(kiln,'eml','mods','enshrouded_rus')
  mkdirSync(kiln,{recursive:true})
  mkdirSync(join(root,'mod','src'),{recursive:true})
  const manifest = {id:'enshrouded_rus',version:'0.1.0'}
  writeFileSync(join(root,'mod','mod.json'),JSON.stringify(manifest))
  writeFileSync(join(root,'mod','src','mod.lua'),'local edits = { -- GENERATED\n}')
  const profile = (mods:object={},dropins=['eml']) =>
    writeFileSync(join(kiln,'profile.json'),JSON.stringify({name:'DEV',mods,dropins}))
  profile()
  const snapshot = {version:'123|test',en:{1:'Wood',2:'Stone'},ru:{1:'Дерево',2:'Камень'}}
  const rows:TranslationRow[] = [
    {id:1,source:'Wood',original:'Дерево',translation:'Древесина',category:'item',status:'test'},
    {id:2,source:'Stone',original:'Камень',translation:'Булыжник',category:'item',status:'approved'},
    {id:3,source:'Old',original:'Старое',translation:'Черновик',category:'item',status:'draft'}
  ]
  const runtime = {findGame:()=>game,checkGameClosed:()=>{},extract:(dir:string,original=false)=>{
    assert.equal(dir,game)
    assert.equal(original,true)
    return snapshot
  }}
  const run = ()=>installKiln(root,'123|test',rows,runtime)
  const lua = ()=>readFileSync(join(target,'src','mod.lua'),'utf8')
  return {root,game,kiln,target,manifest,profile,snapshot,rows,runtime,run,lua}
}

test('Kiln без mods.eml принимает тестовую сборку, обновляет только при изменениях',t=>{
  const {root,kiln,target,manifest,run,lua,rows}=fixture(t)
  const first=run()
  assert.deepEqual(first,{profile:'DEV',target,count:2,svn:'123',version:'0.1.0-dev.1',changed:true})
  assert.match(lua(),/Древесина/)
  assert.match(lua(),/Булыжник/)
  assert.doesNotMatch(lua(),/Черновик|RU TEST|GENERATED/)
  assert.deepEqual(run(),{...first,changed:false})
  Object.assign(rows[0],{translation:'Дрова'})
  assert.deepEqual(run(),{...first,version:'0.1.0-dev.2'})
  assert.match(lua(),/Дрова/)
  assert.equal(JSON.parse(readFileSync(join(target,'mod.json'),'utf8')).version,'0.1.0-dev.2')
  assert.equal(readFileSync(join(root,'mod','mod.json'),'utf8'),JSON.stringify(manifest))
  assert.deepEqual(readdirSync(join(kiln,'eml')),['mods'])
})

test('Kiln проверяет активный профиль, игру и обе папки до записи',t=>{
  const {game,kiln,manifest,profile,runtime,run}=fixture(t)
  profile({},[])
  assert.throws(run,/EML mods/)
  profile({eml:[manifest]})
  assert.throws(run,/библиотеки/)
  profile({eml:[]})
  const other=join(game,'mods','other')
  mkdirSync(other,{recursive:true})
  writeFileSync(join(other,'mod.json'),JSON.stringify(manifest))
  assert.throws(run,/другая копия/)
  writeFileSync(join(other,'mod.json'),'{"id":"other"}')
  runtime.checkGameClosed=()=>{throw Error('Игра запущена')}
  assert.throws(run,/Игра запущена/)
  assert.equal(existsSync(join(kiln,'eml')),false)
})

test('обновление игры и ошибки перевода оставляют рабочую версию на месте',t=>{
  const {snapshot,rows,run,lua}=fixture(t)
  run()
  const before=lua()
  Object.assign(rows[0],{translation:'%k'})
  assert.throws(run,/variables/)
  snapshot.version='124|test'
  assert.throws(run,/extract/)
  assert.equal(lua(),before)
})

test('редактор не затирает ручную установку и изменения в папке мода',t=>{
  const {target,run,lua}=fixture(t)
  run()
  writeFileSync(join(target,'src','mod.lua'),'-- user')
  assert.throws(run,/сторонние/)
  assert.equal(lua(),'-- user')
})
