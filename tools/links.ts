import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { visitResources, type Snapshot } from './archive.ts'

type Field = {name:string, type:number, dataOffset:number}
type Type = {
  index:number, name:string, qualifiedName:string, qualifiedHash:number,
  primitiveType:string, size:number, innerType?:number, fieldCount:number,
  structFields?:Record<string,Field>, enumFields?:Record<string,{name:string,value:number}>
}
export type Link = {id:number, path:string, via:'id'|'guid', resource:string,
  itemCategory?:string, template?:string, tutorial?:boolean}
type LocalizedResource = {resource:string, fields:{id:number,path:string}[]}
export type Item = LocalizedResource & {itemId:number, category:string, perkReferences?:{slot:number,resource:string}[]}
export type Perk = LocalizedResource & {debugName:string, category:'SkillLevel'|'Attribute'|'Other',
  skillId?:number, skillLevel?:number}
export type Skill = LocalizedResource & {skillId:number, path:string, category:string, alignment?:string}
export type Buff = LocalizedResource & {buffTypeId:number, path:string, category:string, hideInUi:boolean}
export type Quest = LocalizedResource & {questId:number, path:string, category:'Main'|'Side', stageIds:number[]}
export type LoreReading = LocalizedResource & {path:string, template:string}

type Config = {tag?:number, format?:string, value?:number, scaled:boolean}
type Configs = Map<string,Config|null>

// A configId is local to one item, perk or skill node.
function configKey(resource:string, path:string, id:number) {
  const owner=path.match(/^(ItemInfo|Perk|SkillTreeResource\.nodes\[\d+\])\./)?.[1]
  return owner ? resource+'/'+owner+'/'+id : ''
}

export function argumentInfo(data:Snapshot, links:Link[], configs:Configs, types:Type[]) {
  const names = (name:string) => Object.fromEntries(Object.values(
    types.find(t=>t.qualifiedName===name)?.enumFields ?? {}
  ).map(f=>[f.value,f.name]))
  const sources = new Map<number,Link[]>()
  const resolved: Record<number,Record<number,Config>> = {}
  const args=data.arguments
  if (args) {
    for (const link of links) {
      if (!args.en[link.id] && !args.ru[link.id]) continue
      if (!sources.has(link.id)) sources.set(link.id,[])
      sources.get(link.id)!.push(link)
    }
    for (const [id,refs] of sources) {
      const both = [...(args.en[id]??[]), ...(args.ru[id]??[])]
      for (const arg of both) {
        if (arg.type!==2) continue
        const matches=refs.map(l=>configs.get(configKey(l.resource,l.path,arg.id)))
        const first=matches[0]
        if (first && matches.every(c=>isDeepStrictEqual(c,first))) {
          resolved[id] ??= {}
          resolved[id][arg.id]=first
        }
      }
    }
  }
  return {configs:resolved, input:names('keen::input_mapping::runtime::GameplayAction'),
    balancing:names('keen::BalancingLocaIds')}
}

function readConfig(b:Buffer, start:number, base:Type, variant:Type, types:Type[]) {
  const f=base.structFields!
  const id=b.readUInt32LE(start+f.configId.dataOffset)
  const offset=start+f.locaTag.dataOffset
  const tag=b.subarray(offset,offset+16).some(Boolean) ? locaId(b,offset) : undefined
  const format=Object.values(types[f.valueFormat.type].enumFields!).find(
    v=>v.value===b[start+f.valueFormat.dataOffset])?.name
  const field=variant.structFields?.value
  const scaled=types[variant.innerType!]?.name==='ScaledImpactConfig'
  let value
  if (field && !scaled) {
    const at=start+field.dataOffset
    if (variant.name==='FloatImpactConfig') value=b.readFloatLE(at)
    if (variant.name==='Sint32ImpactConfig') value=b.readInt32LE(at)
    if (variant.name==='Uint32ImpactConfig') value=b.readUInt32LE(at)
  }
  return {id,config:{tag,format,value,scaled}}
}

// EML GuidHelper.hash uses FNV-1a on the 16 bytes in storage order.
export function locaId(b: Buffer, offset: number) {
  let hash = 2166136261
  for (let j = offset; j < offset + 16; j++) hash = Math.imul(hash ^ b[j], 16777619)
  return hash >>> 0
}

const direct = 'keen::LocaTagId'
const reference = 'keen::ObjectReference<keen::LocaTag>'
const containers = new Set(['TYPEDEF','STRUCT','STATIC_ARRAY','BLOB_ARRAY','BLOB_OPTIONAL'])

export function makeWalker(types: Type[]) {
  const byHash = new Map(types.map(t => [t.qualifiedHash,t]))
  const fields = types.map(t => Object.values(t.structFields ?? {}))
  // Follow only embedded data. A reference to another game object is not its inline value.
  const needed = new Set(types.filter(t => [direct,reference].includes(t.qualifiedName)).map(t => t.index))
  if (needed.size !== 2) throw new Error('Нет типов ссылок локализации')
  const bases = new Set<number>()
  let before
  do {
    before = needed.size
    for (const t of types) {
      if (needed.has(t.index)) continue
      const embedded = containers.has(t.primitiveType) && (needed.has(t.innerType!) ||
        fields[t.index].some(f => needed.has(f.type)))
      if (embedded || (t.primitiveType === 'BLOB_VARIANT' && bases.has(t.innerType!))) needed.add(t.index)
    }
    for (const i of needed) {
      let t = types[i]
      while (t.primitiveType === 'STRUCT' && t.innerType != null && !bases.has(t.innerType)) {
        bases.add(t.innerType)
        t = types[t.innerType]
      }
    }
  } while (needed.size !== before)
  const wanted = new Set([...needed].map(i => types[i].qualifiedHash))
  const children = fields.map(fs => fs.filter(f => needed.has(f.type)))
  function scan(kind:number, resource:string, b:Buffer, emit:(link:Link)=>void,
    {items,perks,skills,quests,buffs,lore,configs}:{items?:Item[],perks?:Perk[],skills?:Skill[],quests?:Quest[],buffs?:Buff[],lore?:LoreReading[],configs?:Configs}={}) {
    const root = byHash.get(kind)!
    const extra: Pick<Link,'itemCategory'|'template'> = {}
    let record:LocalizedResource | undefined
    function enumName(pos:number,field?:Field) {
      if (!field) return
      return Object.values(types[field.type].enumFields??{}).find(v=>v.value===b[pos+field.dataOffset])?.name
    }
    function readString(field?:Field) {
      if (!field) return ''
      const p = field.dataOffset
      const start = p + b.readUInt32LE(p)
      return b.toString('utf8',start,start + b.readUInt32LE(p+4))
    }
    if (root.name === 'ItemInfo') {
      extra.itemCategory = enumName(0,root.structFields!.category)
      const item:Item = {resource,itemId:b.readUInt32LE(root.structFields!.itemId.dataOffset),
        category:extra.itemCategory ?? 'Other',fields:[]}
      const refs=root.structFields!.perkReferences
      if (refs) {
        const array=types[refs.type]
        const size=types[array.innerType!]?.size
        if (array.primitiveType!=='STATIC_ARRAY' || size!==16 || refs.dataOffset+array.fieldCount*size>b.length)
          throw new Error('Некорректный массив ItemInfo.perkReferences')
        item.perkReferences=[]
        for (let i=0;i<array.fieldCount;i++) {
          const start=refs.dataOffset+i*size
          const key=b.subarray(start,start+size)
          if (key.some(Boolean)) item.perkReferences.push({slot:i+1,resource:key.toString('hex')})
        }
      }
      items?.push(item)
      record=item
    }
    if (root.name === 'Perk' && perks) {
      const {debugName,debugSkillLevel,simpleAttributeBuff}=root.structFields!
      const bonus=debugSkillLevel && types[debugSkillLevel.type].structFields
      const skillId=bonus?.skillId && b.readUInt32LE(debugSkillLevel.dataOffset+bonus.skillId.dataOffset)
      const attribute=simpleAttributeBuff && b[simpleAttributeBuff.dataOffset]
      const perk:Perk={resource,debugName:readString(debugName),fields:[],
        category:skillId?'SkillLevel':attribute?'Attribute':'Other'}
      if (skillId) {
        perk.skillId=skillId
        if (bonus?.level) perk.skillLevel=b[debugSkillLevel.dataOffset+bonus.level.dataOffset]
      }
      perks.push(perk)
      record=perk
    }
    if (root.name === 'TemplateResource') {
      extra.template = readString(root.structFields!.name)
    }
    function walk(i:number, pos:number, path:string, depth=0, tutorial?:boolean, node?:Skill|Quest|Buff|LoreReading) {
      const t = types[i]
      if (depth > 64 || pos + t.size > b.length) throw new Error('Некорректная структура ' + path)
      if (lore && t.name==='LoreReading' && root.name==='TemplateResource') {
        node={resource,path,template:extra.template??'',fields:[]}
        lore.push(node)
      }
      if (skills && t.name==='SkillTreeNode' && root.name==='SkillTreeResource') {
        const {id,type,classAlignment}=t.structFields!
        node={resource,path,skillId:b.readUInt32LE(pos+id.dataOffset),fields:[],
          category:enumName(pos,type)??'Other',alignment:enumName(pos,classAlignment)}
        skills.push(node)
      }
      if (buffs && t.name==='BuffType' && root.name==='BuffTypeCollectionResource') {
        const {buffTypeId,slot,hideInUi}=t.structFields!
        node={resource,path,buffTypeId:b.readUInt32LE(pos+buffTypeId.dataOffset),fields:[],
          category:enumName(pos,slot)??'Other',hideInUi:!!(hideInUi && b[pos+hideInUi.dataOffset])}
        buffs.push(node)
      }
      if (quests && t.name==='JournalQuestResource' && root.name==='JournalRegistryResource') {
        // The quest ID and the entries array belong to the inherited JournalCollectionResource.
        const base=types[t.innerType!].structFields!
        node={resource,path,questId:b.readUInt32LE(pos+base.entryId.dataOffset),fields:[],stageIds:[],
          category:b[pos+t.structFields!.isMainQuest.dataOffset]?'Main':'Side'}
        quests.push(node)
      }
      if (node && 'stageIds' in node && t.name==='JournalEntryResource') {
        node.stageIds.push(b.readUInt32LE(pos+t.structFields!.entryId.dataOffset))
      }
      if (t.qualifiedName === direct || t.qualifiedName === reference) {
        const via = t.qualifiedName === direct ? 'id' : 'guid'
        if (via === 'guid' && b.subarray(pos,pos+16).every(x => !x)) return
        const id = via === 'id' ? b.readUInt32LE(pos) : locaId(b,pos)
        if (id) {
          const owner=node??record
          owner?.fields.push({id,path:path.slice((node?.path??root.name).length+1)})
          emit({id, path, via, resource, ...extra, tutorial})
        }
        return
      }
      const inner = t.innerType!
      switch (t.primitiveType) {
        case 'STRUCT':
        case 'TYPEDEF':
          if (t.name === 'JournalCollectionResource') tutorial = !!b[pos+t.structFields!.isTutorial.dataOffset]
          if (needed.has(inner)) walk(inner,pos,path,depth+1,tutorial,node)
          for (const f of children[i]) walk(f.type,pos+f.dataOffset,path+'.'+f.name,depth+1,tutorial,node)
          break
        case 'STATIC_ARRAY':
        case 'BLOB_ARRAY': {
          const blob = t.primitiveType === 'BLOB_ARRAY'
          const start = blob ? pos + b.readUInt32LE(pos) : pos
          const count = blob ? b.readUInt32LE(pos+4) : t.fieldCount
          const size = types[inner].size
          if (count && (!size || start + count*size > b.length)) throw new Error('Некорректный массив ' + path)
          for (let j=0; j<count; j++) walk(inner,start+j*size,path+'['+j+']',depth+1,tutorial,node)
          break
        }
        case 'BLOB_OPTIONAL': {
          const offset = b.readUInt32LE(pos)
          if (offset) walk(inner,pos+offset,path,depth+1,tutorial,node)
          break
        }
        case 'BLOB_VARIANT': {
          const hash = b.readUInt32LE(pos)
          if (!hash) break
          const variant = byHash.get(hash)
          if (!variant) throw new Error('Неизвестный вариант ' + path)
          const start=pos+4+b.readUInt32LE(pos+4)
          if (needed.has(variant.index)) walk(variant.index,start,path+'.'+variant.name,depth+1,tutorial,node)
          if (configs && types[inner]?.qualifiedName==='keen::impact::ImpactConfig' &&
              /^((ItemInfo|Perk)\.impactValues|SkillTreeResource\.nodes\[\d+\]\.configValues)\./.test(path)) {
            const {id,config}=readConfig(b,start,types[inner],variant,types)
            const key=configKey(resource,path,id)
            configs.set(key,configs.has(key)?null:config)
          }
          break
        }
      }
    }
    walk(root.index,0,root.name)
  }
  return {wanted, scan}
}

export function readTypes(dir:string, version:string):Type[] {
  const paths=[join(dir,'kiln','eml','cache','enshrouded-types.json'),join(dir,'.cache','types.json')]
  const files=paths.filter(file=>existsSync(file))
  if (!files.length) throw new Error('Не найден кеш типов EML или Kiln')
  for (const file of files) {
    const meta=JSON.parse(readFileSync(file,'utf8'))
    if (meta.version===version) return meta.types
  }
  throw new Error('Версия типов EML не совпадает со словарём')
}

export function findLinks(dir:string, snapshot:Snapshot) {
  const types=readTypes(dir,snapshot.version)
  const {wanted,scan} = makeWalker(types)
  const links: Link[] = []
  const items: Item[] = []
  const perks: Perk[] = []
  const skills: Skill[] = []
  const quests: Quest[] = []
  const buffs: Buff[] = []
  const lore: LoreReading[] = []
  const configs: Configs = new Map()
  let scanned = 0
  visitResources(dir,snapshot.version,wanted,(kind,key,b) => {
    scanned++
    scan(kind,key,b,link => links.push(link),{items,perks,skills,quests,buffs,lore,configs})
  })
  return {scanned,links,items,perks,skills,quests,buffs,lore,argumentInfo:argumentInfo(snapshot,links,configs,types)}
}
