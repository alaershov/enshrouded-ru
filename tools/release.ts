import { createHash } from 'node:crypto'
import type { ArgumentTable, Snapshot } from './archive.ts'
import { generate, selectEdits, type TranslationRow } from './translation.ts'

type Inputs = {
  manifest: { id: string, version: string },
  template: string,
  rows: TranslationRow[]
}

export type Release = {
  tag: string, svn: string, sha256: string,
  arguments: { en: ArgumentTable, ru: ArgumentTable }
}

function render({manifest, template, rows}: Inputs, data: Snapshot, tag: string) {
  const match = /^v((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))(-beta\.[1-9]\d*)?$/.exec(tag)
  if (!match || match[1] !== manifest.version || manifest.id !== 'enshrouded_rus')
    throw new Error('Ожидается тег vX.Y.Z или vX.Y.Z-beta.N с базовой версией из mod/mod.json')
  const beta = !!match[2]
  const edits = selectEdits(data, rows, beta)
  const lua = generate(template.replaceAll('\r\n','\n'), edits)
  const mod = {...manifest, version:tag.slice(1)}
  const svn = data.version.split('|')[0]
  const sha256 = createHash('sha256').update(JSON.stringify([svn, mod, lua])).digest('hex')
  return {lua, mod, beta, sha256, svn, edits}
}

// Only the arguments needed to repeat validation are absent from translations/ru.json.
export function prepareRelease(inputs: Inputs, game: Snapshot, tag: string): Release {
  const {sha256, svn, beta} = render(inputs, game, tag)
  const args: Release['arguments'] = {en:{}, ru:{}}
  for (const {id,status} of inputs.rows) {
    if (status !== 'approved' && !(beta && status === 'test')) continue
    for (const lang of ['en','ru'] as const) {
      const order = game.arguments?.[lang][id]
      if (order?.length) args[lang][id] = order
    }
  }
  return {tag, svn, sha256, arguments:args}
}

export function buildRelease(inputs: Inputs, release: Release, tag = release.tag) {
  if (tag !== release.tag) throw new Error('Тег не совпадает с release.json')
  if (!/^\d+$/.test(release.svn) || !release.arguments?.en || !release.arguments.ru)
    throw new Error('Некорректный release.json')
  const data: Snapshot = {version:release.svn, arguments:release.arguments, en:{}, ru:{}}
  for (const row of inputs.rows) {
    data.en[row.id] = row.source
    data.ru[row.id] = row.original
  }
  const result = render(inputs, data, tag)
  if (result.sha256 !== release.sha256)
    throw new Error('Содержимое мода изменилось. Повтори локальную проверку: node tools/cli.ts prepare ' + tag)
  return result
}
