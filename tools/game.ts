import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export function findGame() {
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
  throw new Error('Игра не найдена. Задай ENSHROUDED_DIR или укажи папку через --game в командной строке.')
}
