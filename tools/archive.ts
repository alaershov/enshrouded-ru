import { closeSync, existsSync, fstatSync, openSync, readFileSync, readSync } from 'node:fs'
import { join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'

export type Catalog = Record<string, string>
export type ArgumentTable = Record<string, {type:number, id:number}[]>
export type Snapshot = {
  version: string, en: Catalog, ru: Catalog, keenglish?: Catalog,
  arguments?: { en: ArgumentTable, ru: ArgumentTable }
}

function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message)
}

function slice(b: Buffer, start: number, size: number) {
  check(start >= 0 && size >= 0 && start + size <= b.length, 'Выход за границу таблицы KFC')
  return b.subarray(start, start + size)
}

function range(file: string, offset: number, size: number) {
  const fd = openSync(file, 'r')
  try {
    check(size > 0 && size <= 128 * 1024 ** 2 && offset + size <= fstatSync(fd).size,
      'Некорректная длина блока ' + file)
    const buf = Buffer.alloc(size)
    for (let done = 0; done < size;) {
      const n = readSync(fd, buf, done, size - done, offset + done)
      check(n > 0, 'Неполное чтение ' + file)
      done += n
    }
    return buf
  } finally {
    closeSync(fd)
  }
}

// KFC4 stores arrays as a relative byte offset and an element count.
function table(buf: Buffer, field: number, stride: number) {
  const start = field + buf.readUInt32LE(field)
  const count = buf.readUInt32LE(field + 4)
  const bytes = slice(buf, start, count * stride)
  return { count, at: (index: number) => slice(bytes, index * stride, stride) }
}

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

export function readTags(bytes: Buffer, args?: ArgumentTable): Catalog {
  const tags = table(bytes, 0, 24)
  check(tags.count > 0, 'Пустой словарь')
  const result: Catalog = {}
  for (let i = 0; i < tags.count; i++) {
    const row = tags.at(i)
    const id = row.readUInt32LE(0)
    check(!Object.hasOwn(result, id), 'Повтор ID ' + id)
    const pos = row.byteOffset - bytes.byteOffset
    const text = slice(bytes, pos + 4 + row.readUInt32LE(4), row.readUInt32LE(8))
    result[id] = decoder.decode(text)
    // LocaTagResource.arguments is a separate ordered array for each language.
    if (args && row.readUInt32LE(16)) {
      const entries = table(bytes, pos + 12, 8)
      args[id] = Array.from({length:entries.count}, (_, j) => {
        const arg = entries.at(j)
        return {type:arg.readUInt32LE(4), id:arg.readUInt32LE(0)}
      })
    }
  }
  return result
}

function readVersion(kfc: Buffer) {
  check(kfc.toString('ascii', 0, 4) === 'KFC4' && kfc.readUInt32LE(8) === 12,
    'Неподдерживаемая версия индекса. Ожидается KFC4 v12')
  const version = decoder.decode(slice(kfc, 16 + kfc.readUInt32LE(16), kfc.readUInt32LE(20))).replace(/\0+$/, '')
  check(/^\d+\|/.test(version), 'Неизвестная версия игры')
  return version
}

function openIndex(dir: string, original: boolean) {
  const file = join(dir, 'enshrouded.kfc')
  let kfc = readFileSync(file)
  const version = readVersion(kfc)
  // EML appends data to the containers, leaving the original offsets valid.
  if (original && existsSync(file + '.bak')) {
    const backup = readFileSync(file + '.bak')
    if (readVersion(backup) === version) kfc = backup
  }
  const keys = table(kfc, 96, 32)
  const offsets = table(kfc, 104, 8)
  const blocks = table(kfc, 136, 20)
  check(keys.count === offsets.count, 'Неполный индекс ресурсов')
  return {kfc, version, keys, offsets, blocks}
}

export function visitResources(dir: string, version: string, wanted: Set<number>,
  visit: (kind: number, key: string, bytes: Buffer) => void) {
  const index = openIndex(dir, true)
  check(index.version === version, 'Версия индекса не совпадает с версией словаря')
  readResources(dir,index,wanted,visit)
}

function readResources(dir:string, index:ReturnType<typeof openIndex>, wanted:Set<number>,
  visit:(kind:number, key:string, bytes:Buffer)=>void) {
  const {keys, offsets, blocks} = index
  const selected = []
  for (let i = 0; i < keys.count; i++) {
    const key = keys.at(i)
    const kind = key.readUInt32LE(16)
    if (!wanted.has(kind)) continue
    const row = offsets.at(i)
    selected.push({kind, key:key.toString('hex',0,16), start:row.readUInt32LE(0), length:row.readUInt32LE(4)})
  }
  selected.sort((a,b) => a.start - b.start)
  // Read only blocks containing selected resources, retaining the last block for reuse.
  let i = 0, start = 0, bytes:Buffer = Buffer.alloc(0)
  for (const entry of selected) {
    const parts: Buffer[] = []
    const end = entry.start + entry.length
    for (let pos = entry.start; pos < end;) {
      if (pos >= start + bytes.length) {
        while (i < blocks.count && blocks.at(i).readUInt32LE(12) + blocks.at(i).readUInt32LE(16) <= pos) i++
        check(i < blocks.count, 'Ресурс за пределами архива')
        const block = blocks.at(i++)
        start = block.readUInt32LE(12)
        const size = block.readUInt32LE(16)
        const packed = range(join(dir, 'enshrouded.kfc_resources'), block.readUInt32LE(0), block.readUInt32LE(8))
        bytes = zstdDecompressSync(packed, { maxOutputLength: 128 * 1024 ** 2 })
        check(bytes.length === size, 'Повреждён блок ресурсов')
      }
      check(pos >= start && bytes.length > 0, 'Нарушен порядок блоков ресурсов')
      parts.push(bytes.subarray(pos - start, end - start))
      pos = start + bytes.length
    }
    const resource = parts.length === 1 ? parts[0] : Buffer.concat(parts)
    check(resource.length === entry.length, 'Неполный ресурс')
    visit(entry.kind, entry.key, resource)
  }
}

export function extract(dir: string, original = false): Snapshot {
  const index = openIndex(dir, original)
  const {kfc, version} = index
  const matches: Buffer[] = []
  // keen::LocaTagCollectionResource
  readResources(dir,index,new Set([0x3f13ff35]),(_kind,_key,b) => matches.push(b))
  check(matches.length === 1, 'Ожидался один ресурс локализации, найдено ' + matches.length)
  const resource = matches[0]
  check(resource.length > 0 && resource.length <= 1024 ** 2, 'Неизвестный размер ресурса локализации')
  const languages = table(resource, 32, 40)
  const hashes = table(kfc, 72, 16)
  const files = table(kfc, 80, 16)
  check(hashes.count === files.count, 'Неполный индекс данных')

  function dictionary(ref: Buffer, args?: ArgumentTable) {
    for (let i = 0; i < hashes.count; i++) {
      if (!hashes.at(i).equals(ref)) continue
      const entry = files.at(i)
      const index = String(entry.readUInt16LE(6)).padStart(3, '0')
      const file = join(dir, 'enshrouded_' + index + '.dat')
      return readTags(range(file, entry.readUIntLE(0, 6), ref.readUInt32LE(0)), args)
    }
    throw new Error('Не найден архив словаря ' + ref.toString('hex'))
  }

  function language(code: number, args: ArgumentTable) {
    const refs: Buffer[] = []
    for (let i = 0; i < languages.count; i++) {
      const lang = languages.at(i)
      if (lang.readUInt32LE(0) === code) refs.push(lang.subarray(8, 24))
    }
    check(refs.length === 1, 'Не удалось однозначно определить язык ' + code)
    return dictionary(refs[0], args)
  }
  const args = {en:{}, ru:{}}
  // keenglishData is a separate content reference before the language array.
  const ref = resource.subarray(0,16)
  const keenglish = ref.some(Boolean) ? dictionary(ref) : undefined
  return { version, en: language(1,args.en), ru: language(9,args.ru), keenglish, arguments:args }
}
