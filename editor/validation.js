function variableTokens(text) {
  return (text.match(/%[a-zA-Z]|%%/g) ?? []).sort().join('|')
}

// Keep tags, placeholders, punctuation and ё distinct from е.
const matchKey = text => text.trim().replace(/\s+/g, ' ').toLowerCase()

const translation = row => row.edit?.translation ?? row.ru

// Store both texts alongside the IDs so a game update cannot silently reuse a decision.
export function translationPair(a, b, text = translation(a)) {
  if (a.missing || b.missing || a.id === b.id) return null
  const ru = matchKey(text)
  if (!ru || ru !== matchKey(translation(b))) return null
  const [first, second] = a.id < b.id ? [a,b] : [b,a]
  const en = [matchKey(first.en), matchKey(second.en)]
  if (!en[0] || !en[1] || en[0] === en[1]) return null
  return {ids:[first.id,second.id], en, ru}
}

export function indexTranslationMatches(rows, allowedMatches = []) {
  const groups = new Map()
  const allowed = new Map(allowedMatches.map(pair => [pair.ids.join(':'), pair]))
  for (const row of rows) {
    if (row.flags.includes('sameTranslation')) row.flags = row.flags.filter(f => f !== 'sameTranslation')
    if (row.missing || !row.en.trim()) continue
    const key = matchKey(translation(row))
    if (!key) continue
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  // Preview unsaved text without changing the review list.
  function matches(row, text, accepted = false) {
    if (row.missing || !row.en.trim() || (accepted && !allowed.size)) return []
    const source = matchKey(row.en)
    const key = matchKey(text)
    return (groups.get(key) ?? []).filter(other => {
      if (matchKey(other.en) === source) return false
      if (!allowed.size) return !accepted
      const pair = translationPair(row, other, text)
      if (!pair) return false
      const saved = allowed.get(pair.ids.join(':'))
      const valid = saved?.ru === key && saved.en[0] === pair.en[0] && saved.en[1] === pair.en[1]
      return valid === accepted
    })
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue
    const first = matchKey(group[0].en)
    if (group.every(row => matchKey(row.en) === first)) continue
    for (const row of group) {
      if (row.status!=='unchanged' && matches(row, translation(row)).length) row.flags.push('sameTranslation')
    }
  }
  return matches
}

export const argumentTypes = ['Generic','Input','Config','Balancing']
export const argumentKey = a => a.type + ':' + a.id
export const sameOrder = (a,b) => a.length===b.length && a.every((v,i)=>argumentKey(v)===argumentKey(b[i]))

export const statuses = {none:'Без статуса',draft:'Черновик',test:'На тесте',approved:'Утверждено',
  unchanged:'Утверждено без правок',stale:'Устарело'}

// Resolve outstanding issues (including translation matches) before playtesting.
export function translationQueue(row) {
  if (row.flags.length) return 'review'
  return row.status==='test' ? 'test' : null
}

export function issueCounts(rows) {
  const counts={}
  for (const {flags} of rows) {
    for (const flag of flags) counts[flag]=(counts[flag]??0)+1
  }
  return counts
}

// ROADMAP.md ranks consequences. A check only suggests a starting priority.
export const priorities = {
  1:'П1 · Условия и инструкции', 2:'П2 · Механика и значения', 3:'П3 · Названия',
  4:'П4 · Подписи и подсказки', 5:'П5 · Вычитка'
}
export const validPriority = value => Number.isInteger(value) && Object.hasOwn(priorities,value)

const byIssue = {
  meaning:1, text:1, missing:1,
  variableOrder:2, variables:2,
  terminology:3, sameTranslation:3,
  markup:4, lines:4, stale:4,
  wording:5
}

export function automaticPriority(row) {
  if (!row.flags.length) return null
  const notes=row.edit ? null : row.notePriorities
  let level=Infinity
  for (const flag of row.flags) level=Math.min(level,notes?.[flag] ?? byIssue[flag] ?? 4)
  return level
}

export function rowPriority(row) {
  return row.flags.length ? row.manualPriority ?? automaticPriority(row) : null
}

export function comparePriority(a,b) {
  const left=rowPriority(a), right=rowPriority(b)
  return left===right ? a.id-b.id : (left ?? Infinity) - (right ?? Infinity)
}

export function priorityCounts(rows) {
  const counts={}
  for (const row of rows) {
    const level=rowPriority(row)
    if (level) counts[level]=(counts[level]??0)+1
  }
  return counts
}

export function savedStatus(data,id,saved) {
  if (!saved) return 'none'
  if (saved.source!==data.en[id] || saved.original!==data.ru[id]) return 'stale'
  if (saved.status==='unchanged') {
    if (!sameOrder(saved.enOrder??[],data.arguments?.en[id]??[]) ||
        !sameOrder(saved.ruOrder??[],data.arguments?.ru[id]??[])) return 'stale'
  } else if (saved.argumentOrder && !validOrder(data,id,saved.argumentOrder)) return 'stale'
  return saved.status
}

export function translationProgress(rows) {
  const counts=Object.fromEntries(Object.keys(statuses).map(status=>[status,0]))
  for (const row of rows) counts[row.status]++
  return {counts,done:counts.approved+counts.unchanged,total:rows.length}
}
const splitTokens = text => text.split(/(<[^<>\n]+>|%[a-zA-Z%])/g)
const slotCount = parts => parts.filter((s,i)=>i%2 && s==='%k').length
export const countSlots = text => slotCount(splitTokens(text))

// RU supplies a preferred order, never the set of available arguments.
export function validOrder(data,id,order) {
  return Array.isArray(order) && order.length>0 && order.length===countSlots(data.en[id]??'') &&
    sameArguments(data.arguments?.en?.[id],order)
}

export function argumentIssue(data,id,order) {
  if (order!==undefined) return !validOrder(data,id,order)
  if (!data.arguments) return false // Older snapshots only support text validation.
  const ru=data.arguments.ru[id]??[]
  if (ru.length) return !validOrder(data,id,ru)
  return !!data.arguments.en[id]?.length || countSlots(data.en[id]??'')>0
}

export function sameArguments(args,order) {
  return args?.length===order.length && order.every(a=>Number.isInteger(a?.type) && argumentTypes[a.type]) &&
    !missingArguments(args,order).length
}

// Count occurrences, since an argument can legitimately appear twice in EN.
export function missingArguments(source,order) {
  const remaining=source.slice()
  for (const arg of order) {
    const i=remaining.findIndex(a=>a.type===arg.type && a.id===arg.id)
    if (i>=0) remaining.splice(i,1)
  }
  return remaining
}

export function changeArgument(data,id,order,index,arg) {
  const source=data.arguments.en[id]
  if (order.length!==source.length) order=source
  const next=order.with(index,arg)
  const other=order.findIndex(a=>argumentKey(a)===argumentKey(arg))
  if (other>=0 && !missingArguments(source,order).some(a=>argumentKey(a)===argumentKey(arg))) {
    next[other]=order[index]
  }
  return next
}

// A letter identifies the same (type, id) in both languages, including repeats.
export function argumentChoices(data,id,lang='ru') {
  const choices=new Map()
  const info = data.catalog?.argumentInfo
  for (const a of [...(data.arguments?.en?.[id]??[]),...(data.arguments?.ru?.[id]??[])]) {
    const key=argumentKey(a)
    if (choices.has(key)) continue
    const type=argumentTypes[a.type] ?? ('Type '+a.type)
    const raw=type+' '+a.id
    let label=''
    if (type==='Input') label=info?.input?.[a.id] ?? ''
    if (type==='Balancing') label=info?.balancing?.[a.id] ?? ''
    const cfg=type==='Config' && info?.configs?.[id]?.[a.id]
    if (cfg) {
      const name=cfg.tag && data[lang][cfg.tag]?.trim()
      const percent=cfg.format==='Percentage'
      const value=Number.isFinite(cfg.value) && !cfg.scaled
        ? (cfg.value*(percent?100:1)).toLocaleString('ru',{maximumFractionDigits:5})+(percent?'%':'')
        : ''
      const format=({Percentage:'%', Duration:'длительность', DurationMilliseconds:'длительность, мс'})[cfg.format]
      label=[name,value||(!name && format),!name && cfg.scaled && 'масштабируется'].filter(Boolean).join(' · ')
    }
    choices.set(key,{letter:String.fromCharCode(65+choices.size),label,raw})
  }
  return choices
}

export function sourceParts(data,id,lang,text=data[lang][id]??'',slots=data.arguments?.[lang]?.[id]??[]) {
  const choices=argumentChoices(data,id,lang)
  const parts = splitTokens(text)
  const count = slotCount(parts)
  let index = 0
  return parts.map((s,i)=>{
    if (!(i%2)) return {text:s}
    if (s!=='%k') return {text:s,token:true}
    const arg=count===slots.length && choices.get(argumentKey(slots[index++]))
    return {text:s,token:true,...(arg||{letter:'?',label:'Нет точной привязки',raw:''})}
  })
}

function markup(text) {
  const tags = text.match(/<[^<>\n]+>/g) ?? []
  const stack = []
  for (const tag of tags) {
    if (/^<(?:img [^>]+|u\+[0-9a-f]+)>$/i.test(tag)) continue
    if (tag.startsWith('</')) {
      if (stack.pop() !== tag.slice(2, -1)) return null
    } else {
      stack.push(tag.slice(1, -1).split('=')[0])
    }
  }
  return stack.length ? null : tags.sort().join('|')
}

export function translationIssues(data, id, text, notes) {
  const source = data.en[id] ?? ''
  // The game displays both percent signs literally in the argument-free Skillshot tooltip.
  if (id === 2525142775 && data.arguments && !data.arguments.en[id]?.length && !data.arguments.ru[id]?.length &&
      /^[^%]*\b\d+%%[^%]*\b\d+%%[^%]*$/.test(source) &&
      /^[^%]*\b\d+[ \u00a0]%[^%]*\b\d+[ \u00a0]%[^%]*$/.test(text)) {
    return issues(source.replaceAll('%%', '%'), text, notes)
  }
  return issues(source, text, notes)
}

export function issues(source, text, notes = {}) {
  const reasons = []
  if (!text.trim() || !text.isWellFormed() || /[\0\uFFFD]/u.test(text)) reasons.push('text')
  if (variableTokens(source) !== variableTokens(text)) reasons.push('variables')
  const tags = markup(text)
  if (tags === null || markup(source) !== tags) reasons.push('markup')
  if ((source.match(/\n/g) ?? []).length !== (text.match(/\n/g) ?? []).length) reasons.push('lines')
  return [...reasons, ...Object.keys(notes)]
}
