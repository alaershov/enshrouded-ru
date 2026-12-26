import { test } from 'node:test'
import assert from 'node:assert/strict'
import { prepareRelease, buildRelease } from '../tools/release.ts'
import { correctionsMarkdown } from '../tools/corrections.ts'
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

test('список исправлений совпадает с составом беты и стабильного релиза', () => {
  const rows = [...inputs.rows, {...edit,id:4,status:'unchanged' as const},
    {...edit,id:5,translation:edit.original}]
  const snapshot = {...game,en:{...game.en,5:edit.source},ru:{...game.ru,5:edit.original}}
  for (const version of [tag,'v0.1.0']) {
    const release = prepareRelease({...inputs,rows},snapshot,version)
    const {edits} = buildRelease({...inputs,rows},release)
    const doc = correctionsMarkdown(release,edits)
    assert.ok(doc.includes(version) && doc.includes('SVN **123**'))
    assert.ok(doc.includes('Правок в сборке — **' + edits.length + '**'))
    assert.ok(doc.includes('| Дерево | Древесина | `1` |'))
    assert.deepEqual([...doc.matchAll(/\| `(\d+)` \|$/gm)].map(m=>Number(m[1])),version===tag?[1,2]:[1])
    assert.equal(correctionsMarkdown(release,edits.toReversed()),doc)
  }
})

test('список показывает замену аргумента без изменения текста', () => {
  const a={type:1,id:1}, b={type:1,id:2}
  const row = {...edit,source:'%k %k',original:'%k и %k',translation:'%k и %k',argumentOrder:[a,b]}
  const data = {version:'42',en:{1:row.source},ru:{1:row.original},arguments:{en:{1:[a,b]},ru:{1:[b,b]}}}
  const release = prepareRelease({...inputs,rows:[row]},data,tag)
  const {edits} = buildRelease({...inputs,rows:[row]},release)
  assert.ok(correctionsMarkdown(release,edits).includes('| `%k·B` и `%k·B` | `%k·A` и `%k·B` | `1` |'))
})

test('таблицы сохраняют игровые теги, переносы и спецсимволы Markdown', () => {
  const release = prepareRelease(inputs,game,tag)
  const doc = correctionsMarkdown(release,[
    {...edit,original:'Кузница',translation:'<craftingstation>Кузница</craftingstation>'},
    {...edit,id:2,original:'А | Б\r\n&',translation:'<script>\n*`*'}
  ])
  assert.ok(doc.includes('## Разметка'))
  assert.ok(doc.includes('&lt;craftingstation&gt;Кузница&lt;/craftingstation&gt;'))
  assert.ok(doc.includes('А \\| Б<br>&amp; | &lt;script&gt;<br>\\*\\`\\*'))
})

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
