import { sameOrder, sourceParts } from '../editor/validation.js'
import type { Edit } from './translation.ts'
import type { Release } from './release.ts'

function cell(text: string, showTags: boolean) {
  const escaped = text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    .replace(/[\\|`*_~\[\]]/g, '\\$&').replace(/\r\n?|\n/g, '<br>')
  return showTags ? escaped : escaped.replace(/&lt;(\/?[bi])&gt;/g, '<$1>')
}

const plain = (s: string) => s.replace(/<[^<>\n]+>/g,'')
const short = 'Названия и короткие фразы', long = 'Описания и подсказки'
const markup = 'Разметка', slots = 'Подстановки'

export function correctionsMarkdown(release: Release, edits: Edit[]) {
  const lines = [
    '<!-- Файл создаётся командой node tools/cli.ts prepare TAG. -->',
    '# Исправленные строки Enshrouded RU',
    '',
    'Версия **' + release.tag + '** · SVN **' + release.svn + '** · Правок в сборке — **' + edits.length + '**',
    '',
    '[Установка мода](README.md#установка) · [Исходные переводы и правки](translations/ru.json)',
    ''
  ]
  const groups: Record<string,string[]> = {[short]:[], [long]:[], [markup]:[], [slots]:[]}
  const collator = new Intl.Collator('ru')
  for (const edit of edits.toSorted((a,b) => collator.compare(plain(a.original),plain(b.original)) || a.id-b.id)) {
    const {id, original, translation, argumentOrder} = edit
    const ru = release.arguments.ru[id] ?? []
    const changedOrder = argumentOrder && !sameOrder(ru, argumentOrder)
    const description = /[\r\n]/.test(original + translation) || Math.max(original.length, translation.length) > 80
    const group = changedOrder ? slots : plain(original) === plain(translation) ? markup : description ? long : short

    function format(text: string, order = ru) {
      if (!changedOrder) return cell(text, group === markup)
      // Use the editor's labels so repeated arguments keep the same letter.
      return sourceParts(release, id, 'ru', text, order).map(part =>
        part.letter ? '`%k·' + part.letter + '`' : cell(part.text, false)).join('')
    }
    groups[group].push('| ' + format(original) + ' | ' + format(translation, argumentOrder) + ' | `' + id + '` |')
  }
  for (const [title, rows] of Object.entries(groups)) {
    if (!rows.length) continue
    lines.push('## ' + title, '')
    if (title === markup) lines.push('В этих строках изменились только игровые теги.', '')
    if (title === slots) lines.push('Вместо `%k` игра подставляет значение. Одинаковые буквы в одной строке обозначают один и тот же параметр. Знак `?` означает, что привязку определить не удалось.', '')
    lines.push('| В игре | С модом | ID |', '| --- | --- | --- |', ...rows, '')
  }
  return lines.join('\n')
}
