import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Snapshot } from './archive.ts'
import { validPriority } from '../editor/validation.js'

type Note = { ids: number[], en: string, ru: string, note: string, inGame?: string, priority?: number }
type Notes = Record<string, Record<string, string>>

// Check both excerpts so that reusing an ID after a game update isn't enough.
export function reviewData(dir: string, data: Snapshot) {
  const file = join(dir, 'translations', 'review.json')
  const notes: Notes = {}
  const notePriorities: Record<string,Record<string,number>> = {}
  const gameChecks: Record<string,string> = {}
  if (!existsSync(file)) return {notes,gameChecks,notePriorities}
  const groups: Record<string, Note[]> = JSON.parse(readFileSync(file, 'utf8'))
  for (const [flag, entries] of Object.entries(groups)) {
    for (const {ids, en, ru, note, inGame, priority} of entries) {
      for (const id of ids) {
        if (!data.en[id]?.includes(en) || !data.ru[id]?.includes(ru)) continue
        notes[id] ??= {}
        notes[id][flag] = note
        if (priority!==undefined && validPriority(priority)) {
          notePriorities[id] ??= {}
          notePriorities[id][flag] = priority
        }
        if (inGame) gameChecks[id] = inGame
      }
    }
  }
  return {notes,gameChecks,notePriorities}
}

export function reviewNotes(dir: string, data: Snapshot): Notes {
  return reviewData(dir,data).notes
}
