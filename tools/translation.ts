import type { ArgumentTable, Snapshot } from './archive.ts'

export type Edit = {
  id: number, source: string, original: string, translation: string,
  category: string, status: 'draft' | 'test' | 'approved',
  argumentOrder?: ArgumentTable[string]
}

export type TranslationRow = Edit | {
  id: number, source: string, original: string, status: 'unchanged',
  enOrder?: ArgumentTable[string], ruOrder?: ArgumentTable[string]
}

import { argumentIssue, argumentTypes, countSlots, issues, sameOrder, translationIssues } from '../editor/validation.js'
export { issues }

export function selectEdits(snapshot: Snapshot, rows: TranslationRow[], test: boolean) {
  if (!Array.isArray(rows)) throw new Error('Ожидался массив правок')
  const ids = new Set<number>()
  const selected: Edit[] = []
  const errors: string[] = []
  for (const row of rows) {
    const {id, source, original, status} = row
    if (!Number.isInteger(id) || id < 0 || id > 0xffffffff || ids.has(id)) {
      throw new Error('Повтор или неверный ID ' + id)
    }
    ids.add(id)
    if (status === 'unchanged') continue
    const {translation, category} = row
    if (![source, original, translation, category].every(v => typeof v === 'string') ||
        !['draft','test','approved'].includes(status)) throw new Error('Неверные поля ID ' + id)
    if (status === 'draft' || (status === 'test' && !test)) continue
    if (snapshot.en[id] !== source) errors.push(id + ' изменён или отсутствует EN')
    if (snapshot.ru[id] !== original) errors.push(id + ' изменён или отсутствует RU')
    const problems = translationIssues(snapshot, id, translation)
    if (problems.length) errors.push(id + ' ' + problems.join(', '))
    const order=row.argumentOrder
    if (argumentIssue(snapshot,id,order) || countSlots(source)!==countSlots(translation)) {
      errors.push(id + ' неверный набор аргументов %k')
      continue
    }
    if (original !== translation || (order && !sameOrder(order,snapshot.arguments?.ru[id]??[]))) selected.push(row)
  }
  if (errors.length) throw new Error(errors.join('\n'))
  if (!selected.length) throw new Error('Нет готовых правок. Для тестовых записей используй --test')
  return selected.sort((a,b) => a.id - b.id)
}

export function luaString(s: string) {
  return '"' + s.replace(/["\\\x00-\x1f\x7f]/g, ch =>
    '\\' + ch.charCodeAt(0).toString().padStart(3, '0')) + '"'
}

export function generate(template: string, edits: Edit[]) {
  const marker = '-- GENERATED'
  if (template.split(marker).length !== 2) throw new Error('Проверь шаблон Lua')
  const lines = edits.map(e => {
    const fields = [e.source, e.original, e.translation].map(luaString)
    if (e.argumentOrder) fields.push('{' + e.argumentOrder.map(a =>
      '{type=' + luaString(argumentTypes[a.type]) + ', id=' + a.id + '}').join(', ') + '}')
    return '    [' + e.id + '] = {' + fields.join(', ') + '},'
  })
  return template.replace(marker, () => '\n' + lines.join('\n'))
}

export function compare(old: Snapshot, current: Snapshot) {
  const ids = new Set([...Object.keys(old.en), ...Object.keys(old.ru),
    ...Object.keys(current.en), ...Object.keys(current.ru)])
  const changes = []
  for (const id of ids) {
    if (old.en[id] === current.en[id] && old.ru[id] === current.ru[id]) continue
    const change = old.en[id] == null && old.ru[id] == null ? 'added' :
      current.en[id] == null && current.ru[id] == null ? 'removed' : 'changed'
    changes.push({ id, change, before: [old.en[id], old.ru[id]], after: [current.en[id], current.ru[id]] })
  }
  return changes
}
