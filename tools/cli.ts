import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { execFileSync } from 'node:child_process'
import { extract, type Snapshot } from './archive.ts'
import { compare, generate, issues, selectEdits, type TranslationRow } from './translation.ts'
import { findLinks } from './links.ts'
import { classify } from './categories.ts'
import { catalog } from './catalog.ts'
import { reviewNotes } from './review.ts'
import { buildRelease, prepareRelease } from './release.ts'
import { correctionsMarkdown } from './corrections.ts'
import { argumentIssue } from '../editor/validation.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const path = (...name: string[]) => join(root, ...name)
const read = (name: string) => readFileSync(path(name), 'utf8')
const save = (name: string, value: unknown) => {
  mkdirSync(dirname(path(name)), {recursive:true})
  writeFileSync(path(name), JSON.stringify(value, null, 2) + '\n')
}

function findGame() {
  if (process.env.ENSHROUDED_DIR) return process.env.ENSHROUDED_DIR
  const steam = join(process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)', 'Steam')
  const locations = [steam]
  const vdf = join(steam, 'steamapps', 'libraryfolders.vdf')
  if (existsSync(vdf)) {
    for (const entry of readFileSync(vdf, 'utf8').matchAll(/"path"\s+"([^"]+)"/g)) {
      locations.push(entry[1].replaceAll('\\\\', '\\'))
    }
  }
  for (const location of locations) {
    const dir = join(location, 'steamapps', 'common', 'Enshrouded')
    if (existsSync(join(dir, 'enshrouded.kfc'))) return dir
  }
  throw new Error('Укажи папку игры через --game')
}

function report(data: Snapshot) {
  const notes = reviewNotes(root, data)
  const ids = new Set([...Object.keys(data.en), ...Object.keys(data.ru)])
  const counts: Record<string, number> = {}
  const findings = []
  for (const id of ids) {
    const en = data.en[id], ru = data.ru[id]
    const flags = en == null ? ['missing-en'] : ru == null ? ['missing-ru'] : issues(en, ru, notes[id])
    if (en!=null && ru!=null && !flags.includes('variableOrder') && argumentIssue(data,id)) flags.push('variableOrder')
    if (!flags.length) continue
    findings.push({id, flags, en, ru, notes:notes[id]})
    for (const flag of flags) counts[flag] = (counts[flag] ?? 0) + 1
  }
  save('data/review.json', {version:data.version, counts, findings})
  console.log('На проверку:', findings.length, counts)
}

function updateCatalog(game:string,data:Snapshot) {
  const {scanned,links,items,perks,skills,quests,argumentInfo}=findLinks(game,data)
  save('data/catalog.json',{...catalog(data,links,items,perks,skills,quests),argumentInfo})
  return {scanned,links}
}

function writeArchive(manifest: {id:string,version:string}, lua:string, variant:string) {
  const folder = 'dist/' + variant + '/mods/' + manifest.id
  mkdirSync(path(folder, 'src'), {recursive:true})
  save(folder + '/mod.json', manifest)
  writeFileSync(path(folder, 'src/mod.lua'), lua)
  const suffix = variant === 'package' ? '' : '-' + variant
  const archive = path('dist', manifest.id + '-' + manifest.version + suffix + '.zip')
  execFileSync('tar.exe', ['-a','-cf', archive, 'mods/' + manifest.id + '/mod.json',
    'mods/' + manifest.id + '/src/mod.lua'], {cwd:path('dist',variant)})
  console.log(archive)
}

function main() {
  const {positionals, values} = parseArgs({
    allowPositionals:true,
    options: { game:{type:'string'}, test:{type:'boolean'}, probe:{type:'boolean'} }
  })
  const action = positionals[0]
  if (action === 'prepare' || action === 'package') {
    const tag = positionals[1]
    if (positionals.length > 2 || values.test || values.probe ||
        (action === 'prepare' ? !tag : values.game !== undefined))
      throw new Error('node tools/cli.ts prepare TAG [--game DIR] | package [TAG]')
    const inputs = {
      manifest: JSON.parse(read('mod/mod.json')),
      template: read('mod/src/mod.lua'),
      rows: JSON.parse(read('translations/ru.json'))
    }
    const release = action === 'prepare'
      ? prepareRelease(inputs, extract(values.game ?? findGame(), true), tag)
      : JSON.parse(read('release.json'))
    const {lua, mod, edits, svn, beta} = buildRelease(inputs, release, tag)
    const corrections = correctionsMarkdown(release, edits)
    if (action === 'package' && (!existsSync(path('CORRECTIONS.md')) ||
        read('CORRECTIONS.md').replaceAll('\r\n','\n') !== corrections))
      throw new Error('Обнови CORRECTIONS.md командой node tools/cli.ts prepare ' + release.tag)
    console.log('SVN', svn, 'Правок:', edits.length)
    writeArchive(mod, lua, 'package')
    if (action === 'prepare') {
      save('release.json', release)
      writeFileSync(path('CORRECTIONS.md'), corrections)
    }
    const notes = [
      'Клиентские исправления русского перевода Enshrouded для Windows.',
      '',
      (beta ? '**Бета-версия.** Включает правки на тестировании. ' : '') +
        'Правок в сборке — ' + edits.length + '. Исходные строки сверены с игрой SVN ' + svn + '.',
      '',
      '[Исправленные строки](https://github.com/alaershov/enshrouded-ru/blob/' + release.tag + '/CORRECTIONS.md)',
      '',
      '### Установка через Kiln',
      '',
      '1. Закройте игру и скачайте `' + mod.id + '-' + mod.version + '.zip` из **Assets**. На сервер мод устанавливать не нужно.',
      '2. Установите [Kiln Launcher для Windows](https://frostdev.io/kiln/download). Откройте лаунчер и установите Kiln в папку Enshrouded.',
      '3. Перетащите ZIP в окно Kiln **без распаковки** и включите **Enshrouded RU** в активном профиле.',
      '4. Нажмите **Play**. Выберите **Settings → Game → Language → Russian**.',
      '',
      '**Проверка.** В главном меню откройте **Моды** и проверьте, что у **Enshrouded RU** стоит **On**. При первом применении мода в `kiln/logs/kiln.log` появится запись `[enshrouded_rus] applied=' + edits.length + ' skipped=0`.',
      '',
      '**Отключение.** Закройте игру, отключите мод в активном профиле и снова запустите игру через Kiln.',
      ''
    ]
    writeFileSync(path('dist', 'notes.md'), notes.join('\n'))
    return
  }
  if (!['extract','review','links','build','verify'].includes(action) || positionals.length !== 1)
    throw new Error('node tools/cli.ts extract|review|links|build|verify|prepare|package [TAG] [--game DIR] [--test] [--probe]')
  if (action === 'review') return report(JSON.parse(read('data/current.json')))
  const game = values.game ?? findGame()
  const data = extract(game, true)
  const version = data.version.split('|')[0]
  console.log('SVN', version, 'EN', Object.keys(data.en).length, 'RU', Object.keys(data.ru).length)
  if (action === 'links') {
    const {scanned,links} = updateCatalog(game,data)
    const report = classify(data,links)
    save('data/resource-links.json',report)
    const payload = JSON.stringify({version:data.version,en:data.en,ru:data.ru,keenglish:data.keenglish,stats:report.stats,entries:report.entries}).replaceAll('<','\\u003c')
    writeFileSync(path('data/resource-links.html'),read('tools/links.html').replace('__LINKS__',()=>payload))
    console.log('Проверено ресурсов',scanned,report.stats)
    return
  }
  if (action === 'extract') {
    const filename = 'data/versions/' + version + '.json'
    if (existsSync(path(filename))) {
      const old = JSON.parse(read(filename))
      if (compare(old, data).length) throw new Error('Словарь этой версии отличается от сохранённого. Проверь наличие модов')
    }
    if (existsSync(path('data/current.json'))) {
      const prev = JSON.parse(read('data/current.json'))
      if (prev.version !== data.version) {
        const changes = compare(prev, data)
        save('data/changes.json', {from:prev.version, to:data.version, changes})
        console.log('Изменения:', changes.length)
      }
    }
    save(filename, data)
    save('data/current.json', data)
    report(data)
    try {
      updateCatalog(game,data)
    } catch (error) {
      console.warn('Каталог не обновлён. Проверь кеш EML и выполни node tools/cli.ts links.',(error as Error).message)
    }
    return
  }

  const test = values.test || values.probe || false
  const rows: TranslationRow[] = JSON.parse(read('translations/ru.json'))
  if (values.probe) {
    const id = 1475995949
    const approval = rows.findIndex(r=>r.id===id && r.status==='unchanged')
    if (approval >= 0) rows.splice(approval,1)
    rows.push({id, source:'Play', original:'Играть', translation:'Играть [RU TEST]', status:'test', category:'menu'})
  }
  const edits = selectEdits(data, rows, test)
  console.log('Правок:', edits.length)
  if (action === 'verify') return
  const lua = generate(read('mod/src/mod.lua'), edits)
  const manifest = JSON.parse(read('mod/mod.json'))
  const variant = values.probe ? 'probe' : test ? 'test' : 'release'
  writeArchive(manifest, lua, variant)
}

try { main() } catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
