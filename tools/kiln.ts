import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { extract } from './archive.ts'
import { findGame } from './game.ts'
import { generate, selectEdits, type TranslationRow } from './translation.ts'

const id = 'enshrouded_rus'
const read = (file:string) => readFileSync(file,'utf8')
const stat = (file:string) => lstatSync(file,{throwIfNoEntry:false})

function checkGameClosed() {
  const shell = join(process.env.SystemRoot ?? 'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe')
  let count
  try {
    count = execFileSync(shell,['-NoProfile','-NonInteractive','-Command',
      "[System.Diagnostics.Process]::GetProcessesByName('enshrouded').Length"],
      {encoding:'utf8',windowsHide:true,timeout:10000}).trim()
  } catch { throw new Error('Не удалось проверить, закрыта ли игра. Установка отменена.') }
  if (count !== '0') throw new Error('Закрой Enshrouded и повтори установку.')
}

function checkProfile(game:string) {
  let profile
  try { profile = JSON.parse(read(join(game,'kiln','profile.json'))) }
  catch { throw new Error('Не удалось прочитать профиль Kiln. Активируй профиль в лаунчере.') }
  if (!profile?.mods || !Array.isArray(profile.mods.eml ?? []) || typeof profile.name!=='string')
    throw new Error('Проверь активный профиль в Kiln.')
  if (!Array.isArray(profile.dropins) || !profile.dropins.includes('eml'))
    throw new Error('В настройках активного профиля Kiln включи Folders and notes → EML mods.')
  const copy = profile.mods.eml?.find((mod:{id:string})=>mod.id===id)
  if (copy) throw new Error('В профиле «'+profile.name+'» уже включена версия '+copy.version+
    '. Отключи Enshrouded RU из библиотеки Kiln в этом профиле и повтори установку.')
  return profile.name
}

function checkFolders(game:string, mods:string) {
  for (const dir of [join(game,'kiln'),join(game,'kiln','eml'),mods,join(game,'mods')]) {
    const info = stat(dir)
    if (info && !info.isDirectory()) throw new Error('Ожидалась обычная папка без ссылок: '+dir)
  }
  for (const dir of [mods,join(game,'mods')]) {
    if (!existsSync(dir)) continue
    for (const name of readdirSync(dir)) {
      if (dir===mods && name===id) continue
      const file = join(dir,name,'mod.json')
      if (!existsSync(file)) continue
      let manifest
      try { manifest = JSON.parse(read(file)) } catch { continue }
      if (manifest?.id===id) throw new Error('Найдена другая копия Enshrouded RU. Перенеси её из папки модов: '+file)
    }
  }
}

// Only replace an intact pair of files installed by this editor.
function signedLua(manifest:string, lua:string) {
  const hash = createHash('sha256').update(manifest).update('\0').update(lua).digest('hex')
  return '-- Enshrouded RU editor '+hash+'\n'+lua
}

function previousInstall(target:string) {
  if (!stat(target)) return null
  const src = join(target,'src'), json = join(target,'mod.json'), script = join(src,'mod.lua')
  const conflict = new Error('В папке есть сторонние или изменённые файлы. Сохрани их и перенеси папку: '+target)
  if (!stat(target)?.isDirectory() || !stat(src)?.isDirectory() || !stat(json)?.isFile() ||
      !stat(script)?.isFile() || readdirSync(target).length!==2 || readdirSync(src).length!==1) throw conflict
  const manifest = read(json), content = read(script)
  const lua = content.slice(content.indexOf('\n')+1)
  if (content!==signedLua(manifest,lua)) throw conflict
  return {mod:JSON.parse(manifest),lua}
}

function publish(eml:string, target:string, previous:ReturnType<typeof previousInstall>, manifest:string, lua:string) {
  mkdirSync(join(eml,'mods'),{recursive:true})
  // Stage outside both discovery folders so Kiln cannot pick up a second mod.
  const temp = mkdtempSync(join(eml,'.enshrouded-ru-'))
  const next = join(temp,'next'), backup = join(temp,'previous')
  let keepBackup = false
  try {
    mkdirSync(join(next,'src'),{recursive:true})
    writeFileSync(join(next,'mod.json'),manifest)
    writeFileSync(join(next,'src','mod.lua'),signedLua(manifest,lua))
    if (previous) renameSync(target,backup)
    try {
      if (previous) {
        const moved = previousInstall(backup)
        if (moved?.mod.version!==previous.mod.version || moved?.lua!==previous.lua)
          throw new Error('Сборка изменилась во время установки. Повтори установку.')
      }
      renameSync(next,target)
    }
    catch (error) {
      if (previous) {
        try { renameSync(backup,target) }
        catch {
          keepBackup = true
          throw new Error('Не удалось вернуть предыдущую сборку. Копия сохранена в '+backup)
        }
      }
      throw error
    }
  } finally {
    if (!keepBackup) rmSync(temp,{recursive:true,force:true})
  }
}

export function installKiln(root:string, version:string, rows:TranslationRow[],
    runtime={findGame,extract,checkGameClosed}) {
  const game = runtime.findGame()
  const eml = join(game,'kiln','eml'), mods = join(eml,'mods'), target = join(mods,id)
  runtime.checkGameClosed()
  const profile = checkProfile(game)
  checkFolders(game,mods)
  const snapshot = runtime.extract(game,true)
  if (snapshot.version!==version) throw new Error('Игра обновилась. Выполни node tools/cli.ts extract и обнови страницу.')
  const edits = selectEdits(snapshot,rows,true)
  const lua = generate(read(join(root,'mod','src','mod.lua')),edits)
  const mod = JSON.parse(read(join(root,'mod','mod.json')))
  if (mod.id!==id || !/^\d+\.\d+\.\d+$/.test(mod.version)) throw new Error('Проверь ID и версию в mod/mod.json.')
  const prefix = mod.version+'-dev.'
  const previous = previousInstall(target)
  const n = previous?.mod.version.startsWith(prefix) ? Number(previous.mod.version.slice(prefix.length)) : 0
  const result = {profile,target,count:edits.length,svn:version.split('|')[0]}
  if (n && previous?.lua===lua && JSON.stringify(previous.mod)===JSON.stringify({...mod,version:prefix+n}))
    return {...result,version:previous.mod.version,changed:false}
  mod.version = prefix+(n+1)
  publish(eml,target,previous,JSON.stringify(mod,null,2)+'\n',lua)
  return {...result,version:mod.version,changed:true}
}
