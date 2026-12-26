import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Snapshot } from './archive.ts'

type Note = { ids: number[], en: string, ru: string, note: string, inGame?: string }
type Notes = Record<string, Record<string, string>>

// Check both excerpts so that reusing an ID after a game update isn't enough.
export function reviewData(dir: string, data: Snapshot) {
  const file = join(dir, 'translations', 'review.json')
  const notes: Notes = {}
  const gameChecks: Record<string,string> = {}
  if (!existsSync(file)) return {notes,gameChecks}
  const groups: Record<string, Note[]> = JSON.parse(readFileSync(file, 'utf8'))
  for (const [flag, entries] of Object.entries(groups)) {
    for (const {ids, en, ru, note, inGame} of entries) {
      for (const id of ids) {
        if (!data.en[id]?.includes(en) || !data.ru[id]?.includes(ru)) continue
        notes[id] ??= {}
        notes[id][flag] = note
        if (inGame) gameChecks[id] = inGame
      }
    }
  }
  return {notes,gameChecks}
}

export function reviewNotes(dir: string, data: Snapshot): Notes {
  return reviewData(dir,data).notes
}
