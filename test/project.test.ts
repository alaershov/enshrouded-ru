import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readTags } from '../tools/archive.ts'
import { compare, generate, issues, selectEdits, type Edit } from '../tools/translation.ts'

const edit: Edit = {id: 4294967295, source:'Wood', original:'Дерево', translation:'Древесина',
  category:'item', status:'approved'}
const base = {version:'1', en:{[edit.id]:edit.source}, ru:{[edit.id]:edit.original}}

test('UTF-8, беззнаковый ID и относительные смещения', () => {
  const bytes = Buffer.alloc(44)
  bytes.writeUInt32LE(8,0)
  bytes.writeUInt32LE(1,4)
  bytes.writeUInt32LE(edit.id,8)
  bytes.writeUInt32LE(20,12)
  bytes.writeUInt32LE(bytes.write(edit.original,32),16)
  assert.deepEqual(readTags(bytes), base.ru)
  assert.throws(() => readTags(bytes.subarray(0,43)), /границу/)
  bytes[32] = 255
  assert.throws(() => readTags(bytes))
})

test('строит список добавлений, замен и удалений', () => {
  const before = {version:'1', en:{1:'a',2:'b'},ru:{1:'а',2:'б'}}
  const after = {version:'2', en:{1:'a',3:'c'},ru:{1:'А',3:'в'}}
  assert.deepEqual(compare(before,after).map(x=>x.change),['changed','removed','added'])
  assert.deepEqual(compare(before,before),[])
})

test('защита от дубликатов и устаревших переводов', () => {
  assert.throws(()=>selectEdits(base,[edit,edit],true), /Повтор/)
  assert.throws(()=>selectEdits(base,[{...edit,source:'Other'}],true), /EN/)
  assert.throws(()=>selectEdits(base,[{...edit,original:'Другое'}],true), /RU/)
  assert.throws(()=>selectEdits(base,[{...edit,translation:'%k'}],true), /variables/)
})

test('черновики и тестовые строки исключены из релиза', () => {
  const rows: Edit[] = [edit,{...edit,id:1,status:'draft'},{...edit,id:2,status:'test'}]
  assert.deepEqual(selectEdits(base,rows,false),[edit])
  assert.throws(()=>selectEdits(base,rows.slice(1),false),/Нет готовых/)
  assert.equal(selectEdits(base,[{...edit,status:'test'}],true).length,1)
})

test('утверждения без правок не попадают в тест и релиз после обновления игры',()=>{
  const approval={id:1,status:'unchanged' as const,source:'Old',original:'Старый'}
  for(const testBuild of [false,true]){
    assert.deepEqual(selectEdits(base,[approval,edit],testBuild),[edit])
    assert.throws(()=>selectEdits(base,[approval],testBuild),/Нет готовых/)
  }
})

test('числа, проценты, переносы, вложенность, теги без закрытия', () => {
  assert.deepEqual(issues('<style=m>%k</style> <img edit> <u+00d7>', '<img edit> <style=m>%k</style> <u+00d7>'),[])
  assert.deepEqual(issues('<i><b>a</b></i>','<i><b>а</i></b>'),['markup'])
  assert.deepEqual(issues('%k 5%%\n%k','%k 4%'),['variables','numbers','lines'])
  assert.deepEqual(issues('a',''),['text'])
})

test('сборка Lua сохраняет кавычки, кириллицу и специальные символы', () => {
  const lua = generate('local edits = { -- GENERATED\n}',[{...edit,translation:'"Ё"\\\n$&'}])
  assert.ok(lua.includes('[4294967295]'))
  assert.ok(lua.includes('\\034Ё\\034\\092\\010$&'))
  assert.throws(()=>generate('local edits = {}',[edit]), /шаблон/)
})
