import { createServer, type IncomingMessage } from 'node:http'
import { readFileSync, mkdirSync, renameSync, writeFileSync, copyFileSync, statSync, existsSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { isDeepStrictEqual } from 'node:util'
import { selectEdits, type Edit, type TranslationRow } from './translation.ts'
import type { Snapshot } from './archive.ts'
import { reviewData } from './review.ts'
import { installKiln } from './kiln.ts'
import { argumentIssue, sameOrder, translationPair, validPriority } from '../editor/validation.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const resources = new Map([
  ['/', 'index.html'], ['/style.css', 'style.css'], ['/app.js', 'app.js'],
  ['/validation.js', 'validation.js'], ['/mark.svg', 'mark.svg'], ['/landscape.svg','landscape.svg'],
  ['/catalog.js','catalog.js'], ['/diff.js','diff.js']
])
const types = {html:'text/html', js:'text/javascript', css:'text/css', svg:'image/svg+xml'}
class Problem extends Error {
  status: number
  constructor(message: string, status = 400) { super(message); this.status = status }
}
const conflict = 'Запись или исходный текст уже изменены. Скопируй несохранённый текст и обнови страницу.'
const validText = (v: unknown, max: number) =>
  typeof v === 'string' && v.length <= max && v.isWellFormed() && !v.includes('\0')

async function body(req: IncomingMessage) {
  const chunks = []
  let length = 0
  for await (const chunk of req) {
    length += chunk.length
    if (length > 512 * 1024) throw new Problem('Слишком большой запрос', 413)
    chunks.push(chunk)
  }
  try {
    const input = JSON.parse(Buffer.concat(chunks).toString())
    if (input && typeof input === 'object') return input
  } catch {}
  throw new Problem('Неверный JSON')
}

type Term = {en: string, ru: string}
type AllowedMatch = {ids:number[], en:string[], ru:string}
const read = (file: string) => JSON.parse(readFileSync(file,'utf8'))

function translationRow(data: Snapshot, input: any, previous?: TranslationRow): TranslationRow {
  const {id,translation,status,category} = input
  const source = data.en[id], original = data.ru[id]
  if (source == null || original == null) throw new Problem('В игре отсутствует парная строка')
  if (status === 'unchanged') {
    if (translation !== original || input.argumentOrder != null)
      throw new Problem('Для утверждения без правок верни официальный текст и порядок %k.')
    return {id,source,original,status,enOrder:data.arguments?.en[id],ruOrder:data.arguments?.ru[id]}
  }
  if (!validText(translation,50000) || !validText(category,80) ||
      !['test','approved','draft'].includes(status)) throw new Problem('Проверь поля перевода')
  const row: Edit = {...(previous?.status==='unchanged'?undefined:previous), id,source,original,translation,category,status}
  if (input.argumentOrder === null) delete row.argumentOrder
  else if (input.argumentOrder !== undefined) row.argumentOrder = input.argumentOrder
  if (argumentIssue(data,id,row.argumentOrder)) throw new Problem('Для %k нужен полный набор аргументов EN с учётом повторов')
  if (row.argumentOrder) row.argumentOrder = row.argumentOrder.map(({type,id})=>({type,id}))
  if (row.argumentOrder && sameOrder(row.argumentOrder,data.arguments?.ru[id]??[])) delete row.argumentOrder
  if (translation === original && !row.argumentOrder)
    throw new Problem('Текст и аргументы совпадают с официальным переводом. Выбери «Утверждено без правок» или удали правку.')
  if (status !== 'draft') {
    try { selectEdits(data,[row],true) }
    catch (error) { throw new Problem('Исправь ошибки проверки или сохрани как черновик. ' + (error as Error).message) }
  }
  return row
}

export function makeEditor(dir = root, install = installKiln) {
  const translations = join(dir,'translations','ru.json')
  const glossary = join(dir,'translations','glossary.json')
  const snapshot = join(dir,'data','current.json')
  const catalog = join(dir,'data','catalog.json')
  const assignments = join(dir,'translations','categories.json')
  const overrides = () => existsSync(assignments) ? read(assignments) : {}
  const priorityFile = join(dir,'translations','priorities.json')
  const readPriorities = () => existsSync(priorityFile) ? read(priorityFile) : {}
  function currentPriorities(data: Snapshot, entries = readPriorities()) {
    const levels: Record<string,number> = {}
    for (const id of Object.keys(entries)) {
      const {en,ru,priority}=entries[id]
      if (en===data.en[id] && ru===data.ru[id] && validPriority(priority))
        levels[id]=priority
    }
    return levels
  }
  const matchesFile = join(dir,'translations','allowed-matches.json')
  const allowedMatches = (): AllowedMatch[] => existsSync(matchesFile) ? read(matchesFile) : []
  function getCatalog(version:string) {
    if (!existsSync(catalog)) return null
    const index=read(catalog)
    return index.version===version ? index : null
  }
  let cached: Snapshot, stamp = ''
  function current() {
    const stat = statSync(snapshot)
    const id = stat.mtimeMs + '-' + stat.size
    if (id !== stamp) {
      cached = read(snapshot)
      stamp = id
    }
    return cached
  }
  function replace(file: string, rows: unknown) {
    const backup = join(dir,'data','backups')
    mkdirSync(backup,{recursive:true})
    const name = basename(file,'.json')
    if (existsSync(file)) copyFileSync(file, join(backup,name+'.previous.json'))
    const tmp = file + '.' + process.pid + '.tmp'
    writeFileSync(tmp, JSON.stringify(rows,null,2)+'\n', {flush:true})
    renameSync(tmp,file)
  }

  function change(route: string, input: any) {
    if (route === '/api/term') {
      const terms: Term[] = read(glossary)
      const i = terms.findIndex(t=>t.en === input.before?.en)
      if (!isDeepStrictEqual(terms[i] ?? null, input.before)) throw new Problem(conflict,409)
      if (input.remove && i >= 0) terms.splice(i,1)
      else {
        if (!validText(input.en,250) || !validText(input.ru,250) || !input.en.trim() || !input.ru.trim())
          throw new Problem('Заполни оба поля термина')
        const term = {en:input.en.trim(),ru:input.ru.trim()}
        if (terms.some((t,j)=>i!==j && t.en.toLowerCase()===term.en.toLowerCase()))
          throw new Problem('Такой термин уже есть в глоссарии')
        if (i === -1) terms.push(term)
        else terms[i] = term
      }
      replace(glossary,terms)
      return { terms }
    }
    const data = current()
    if (input.version !== data.version) throw new Problem(conflict,409)
    if (route === '/api/priority') {
      const {id,priority} = input
      if (!Number.isInteger(id) || (data.en[id]==null && data.ru[id]==null) ||
          (priority!==null && !validPriority(priority)))
        throw new Problem('Проверь строку и приоритет')
      const entries=readPriorities()
      if ((currentPriorities(data,entries)[id]??null)!==input.before) throw new Problem(conflict,409)
      if (priority===null) delete entries[id]
      else entries[id]={en:data.en[id],ru:data.ru[id],priority}
      replace(priorityFile,entries)
      return {priority}
    }
    if (route === '/api/category') {
      const {id,category,subcategory} = input
      if (!Number.isInteger(id) || !Object.hasOwn(data.en,id) ||
          !validText(category,80) || !validText(subcategory,100) ||
          (!category && subcategory) || category.trim()!==category || subcategory.trim()!==subcategory)
        throw new Problem('Проверь категорию и подкатегорию')
      const values=overrides()
      if (!isDeepStrictEqual(values[id] ?? null,input.before)) throw new Problem(conflict,409)
      values[id]={category,subcategory}
      replace(assignments,values)
      return {value:values[id]}
    }
    const rows: TranslationRow[] = read(translations)
    if (route === '/api/match') {
      const {pair,allow} = input
      if (typeof allow !== 'boolean' || !Array.isArray(pair?.ids) || pair.ids.length !== 2 ||
          !pair.ids.every((id:number)=>Number.isInteger(id) && data.en[id]!=null && data.ru[id]!=null))
        throw new Problem('Проверь пару строк')
      const [a,b] = pair.ids.map((id:number)=>({id,en:data.en[id],ru:data.ru[id],edit:rows.find(r=>r.id===id)}))
      const actual = translationPair(a,b)
      if (!actual || !isDeepStrictEqual(actual,pair)) throw new Problem(conflict,409)
      const matches = allowedMatches()
      const i = matches.findIndex(m=>isDeepStrictEqual(m.ids,actual.ids))
      const accepted = i >= 0 && isDeepStrictEqual(matches[i],actual)
      if (accepted === allow) throw new Problem(conflict,409)
      if (!allow) matches.splice(i,1)
      else if (i >= 0) matches[i]=actual
      else matches.push(actual)
      replace(matchesFile,matches)
      return {allowedMatches:matches}
    }
    if (route === '/api/edit') {
      const {id} = input
      if (!Number.isInteger(id) || id < 0 || id > 0xffffffff) throw new Problem('Неверный ID')
      const i = rows.findIndex(r=>r.id===id)
      if (!isDeepStrictEqual(rows[i] ?? null, input.before)) throw new Problem(conflict,409)
      if (input.remove && i >= 0) {
        rows.splice(i,1)
        replace(translations,rows)
        return {row:null}
      }
      const row = translationRow(data,input,rows[i])
      if (i < 0) rows.push(row)
      else rows[i] = row
      replace(translations,rows)
      return {row}
    }
    if (route === '/api/install') {
      try { return install(dir,data.version,rows) }
      catch (error) { throw new Problem((error as Error).message) }
    }
    if (route === '/api/build') {
      if (!['test','release'].includes(input.variant)) throw new Problem('Выбери вариант сборки')
      const test = input.variant === 'test'
      const {stdout,stderr,status} = spawnSync(process.execPath,
        ['tools/cli.ts','build',...(test?['--test']:[])],{cwd:dir,encoding:'utf8',windowsHide:true,timeout:60000})
      if (status !== 0) throw new Problem(stderr.trim() || 'Не удалось собрать мод')
      return {archive:stdout.trim().split(/\r?\n/).at(-1)}
    }
    throw new Problem('Нет такого действия',404)
  }

  return createServer(async (req,res) => {
    const send = (v: unknown, status = 200) => {
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'})
      res.end(JSON.stringify(v))
    }
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'")
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    try {
      const host = '127.0.0.1:' + req.socket.localPort
      if (req.headers.host !== host) throw new Problem('Только локальный доступ',403)
      const route = req.url ?? '/'
      if (req.method === 'POST') {
        if (req.headers.origin !== 'http://'+host || req.headers['content-type'] !== 'application/json')
          throw new Problem('Запрос отклонён',403)
        return send(change(route,await body(req)))
      }
      if (req.method !== 'GET') throw new Problem('Метод недоступен',405)
      if (route === '/api/data')
        return send({...current(),supportsArgumentOrder:true,supportsUnchanged:true,supportsKiln:true,rows:read(translations),terms:read(glossary),...reviewData(dir,current()),
          catalog:getCatalog(current().version),overrides:overrides(),manualPriorities:currentPriorities(current()),allowedMatches:allowedMatches()})
      const file = resources.get(route)
      if (!file) throw new Problem('Не найдено',404)
      const ext = file.split('.').pop() as keyof typeof types
      const bytes = readFileSync(join(root,'editor',file))
      res.writeHead(200,{'Content-Type':types[ext]+'; charset=utf-8'})
      res.end(bytes)
    } catch (error) {
      if (error instanceof Problem) return send({error:error.message},error.status)
      console.error(error)
      send({error:'Не удалось прочитать или записать данные проекта. Проверь файлы и выполни node tools/cli.ts extract.'},500)
    }
  })
}

export const editorPort = Number(process.env.EDITOR_PORT ?? 4175)
if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const port = editorPort
  const server = makeEditor()
  server.listen(port,'127.0.0.1',()=>console.log('Enshrouded RU — http://127.0.0.1:'+port))
}
