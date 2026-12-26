import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Snapshot } from './archive.ts'

type Note = { ids: number[], en: string, ru: string, note: string }
type Notes = Record<string, Record<string, string>>

// Check both excerpts so that reusing an ID after a game update isn't enough.
export function reviewNotes(dir: string, data: Snapshot): Notes {
  const file = join(dir, 'translations', 'review.json')
  if (!existsSync(file)) return {}
  const groups: Record<string, Note[]> = JSON.parse(readFileSync(file, 'utf8'))
  const notes: Notes = {}
  for (const [flag, entries] of Object.entries(groups)) {
    for (const {ids, en, ru, note} of entries) {
      for (const id of ids) {
        if (!data.en[id]?.includes(en) || !data.ru[id]?.includes(ru)) continue
        notes[id] ??= {}
        notes[id][flag] = note
      }
    }
  }
  return notes
}
