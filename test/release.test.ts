import { test } from 'node:test'
import assert from 'node:assert/strict'
import { prepareRelease, buildRelease } from '../tools/release.ts'
import type { Edit } from '../tools/translation.ts'

const edit: Edit = {id:1, source:'Wood', original:'Дерево', translation:'Древесина',
  category:'item', status:'approved'}
const trial: Edit = {id:2, source:'Use %k', original:'Взять %k', translation:'Использовать %k',
  category:'item', status:'test', argumentOrder:[{type:1,id:9}]}
const inputs = {
  manifest:{id:'enshrouded_rus',version:'0.1.0'},
  template:'-- GENERATED\n',
  rows:[edit, trial, {...edit,id:3,status:'draft' as const}]
}
const game = {
  version:'123|branch', en:{1:edit.source,2:trial.source,4:'Unrelated'}, ru:{1:edit.original,2:trial.original},
  arguments:{en:{2:[{type:1,id:9}],4:[{type:1,id:11}]},ru:{}}
}
const tag = 'v0.1.0-beta.1'

test('бета собирается без игры и полного словаря, включая замену аргументов', () => {
  const release = prepareRelease(inputs,game,tag)
  assert.deepEqual(release.arguments,{en:{2:trial.argumentOrder},ru:{}})
  assert.equal(release.svn,'123')
  assert.ok(!JSON.stringify(release).includes('Unrelated'))
  const result = buildRelease({...inputs,template:'-- GENERATED\r\n'},JSON.parse(JSON.stringify(release)),tag)
  assert.equal(result.mod.version,'0.1.0-beta.1')
  assert.ok(result.beta)
  assert.deepEqual(result.edits,[edit,trial])
  assert.match(result.lua,/type="Input", id=9/)
})

test('стабильная версия исключает тестовые правки и запрещает пустой выпуск', () => {
  const release = prepareRelease(inputs,game,'v0.1.0')
  const result = buildRelease(inputs,release)
  assert.equal(result.beta,false)
  assert.deepEqual(result.edits,[edit])
  assert.deepEqual(release.arguments,{en:{},ru:{}})
  assert.throws(()=>prepareRelease({...inputs,rows:[trial]},game,'v0.1.0'),/Нет готовых/)
})

test('проверка версии, исходных строк игры и изменений после подготовки', () => {
  for (const invalid of ['v0.1.1','v0.1.0-beta','v0.1.0-beta.0','0.1.0','v0.1.0-test'])
    assert.throws(()=>prepareRelease(inputs,game,invalid),/тег/)
  assert.throws(()=>prepareRelease(inputs,{...game,en:{}},tag),/EN/)
  const release = prepareRelease(inputs,game,tag)
  assert.throws(()=>buildRelease(inputs,release,'v0.1.0'),/Тег/)
  assert.throws(()=>buildRelease({...inputs,rows:[{...edit,translation:'Лес'},trial]},release),/изменилось/)
  assert.throws(()=>buildRelease({...inputs,template:'-- other\n-- GENERATED'},release),/изменилось/)
  assert.throws(()=>buildRelease(inputs,{...release,arguments:{en:{},ru:{}}}),/аргументов/)
})
