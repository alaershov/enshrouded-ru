import type { Link } from './links.ts'
import type { Snapshot } from './archive.ts'

// A category describes one use of a string. A single ID can have several uses.
const resources: Record<string,string> = {
  ItemRegistryResource:'Группы предметов', ItemKnowledgeResource:'Предметы',
  BuffTypeCollectionResource:'Эффекты', Perk:'Перки', SkillTreeResource:'Навыки',
  LogicSystemResource:'Логика', NpcCollection:'Персонажи', EmoteResource:'Эмоции',
  WorkshopRegistryResource:'Ремесло', RecipeRegistryResource:'Ремесло',
  ActorSequenceResource:'Взаимодействия', MidiSongResource:'Названия мелодий',
  SceneResource:'Карта', MapMarkerRegistryResource:'Карта', CommerceProductCollection:'Магазин'
}

// Use explicit developer labels only when there are no resource references.
// Journal pages occur in both lore and quests, so don't infer either one.
export function keenglishCategory(text?:string): [string,string] | undefined {
  if (!text) return
  const label=text.trim().toLowerCase().replace(/\s+/g,' ')
  if (/^part of (?:t\d+[a-z]?|the) [a-z]+ armor(?: set)?\.?$/.test(label)) return ['Предметы','Снаряжение']
  const prefix=label.match(/^\d+_\d+ ([a-z ]+?)(?: dummy)?:/)?.[1]
  if (!prefix) return
  if (prefix==='journal collection name') return ['Журнал','Названия коллекций']
  if (prefix==='journal summary page') return ['Журнал','Страницы']
  if (/^journal (?:page |summary )?name$/.test(prefix)) return ['Журнал','Название']
  if (/^journal (?:page |summary )?(?:desc|descr|description)(?: summary)?$/.test(prefix)) return ['Журнал','Текст']
  if (prefix==='note name') return ['История мира','Название']
  if (prefix==='note description') return ['История мира','Текст']
  if (prefix==='dialog menu') return ['Диалоги','Варианты ответа']
  if (prefix==='item name') return ['Предметы','Название']
}

export function category(link:Link): string | undefined {
  const p = link.path.replace(/\[\d+\]/g,'')
  const [root,section,part,sub] = p.split('.')
  if (section === 'uiValues' || p.includes('.impactValues.') || p.includes('.uiValues.')) return 'Характеристики'
  if (root === 'ItemInfo') return section === 'uiActionHints' ? 'Взаимодействия' : 'Предметы'
  if (root === 'JournalRegistryResource' || root === 'DevJournalRegistryResource') {
    if (p.endsWith('.mapMarkerReference')) return 'Карта'
    if (section === 'quests') return 'Задания'
    if (section === 'collections') return link.tutorial ? 'Обучение' : 'История мира'
    if (section === 'itemSetCategories') return 'Коллекции'
  }
  if (root === 'TemplateResource') {
    if (part === 'NpcDialog') {
      if (p.endsWith('.headline')) return 'Персонажи'
      if (p.endsWith('.bodyTexts') || p.endsWith('.optionText')) return 'Диалоги'
      return 'Взаимодействия'
    }
    if (part === 'LoreReading') return sub === 'unlockMapMarker' ? 'Карта' : 'История мира'
    if (part === 'MapMarker') return 'Карта'
    if (part === 'ShroudForge') return 'Ремесло'
    if (part === 'LocaTagComponent') {
      if (/MapLabel|MapMarker|_areaHint_|_TeleportPoint|^Prop_Signpost_/i.test(link.template ?? '')) return 'Карта'
      if (/^(?:_DEPRECATED_)?NPC_Workshop_/.test(link.template ?? '')) return 'Персонажи'
      if (link.template) return 'Объекты мира'
    }
    if (part === 'BossHealthBar') return 'Боссы'
    if (part === 'NonModalHint') return 'Обучение'
    if (part === 'ItemCollectionComponent') return 'Коллекции'
    if (/Interaction|Animal|Wildlife/.test(part)) return 'Взаимодействия'
  }
  if (root === 'FbUiBundle') {
    if (section==='emotes') return 'Эмоции'
    if (section==='loreIntro'||section==='loreOutro') return 'История мира'
    if (section==='menu'&&part==='crafting') return 'Ремесло'
    if (section==='menu'&&part==='skilltree') return 'Навыки'
    if (section==='collectionCategories') return 'Коллекции'
    if (section==='serverRoleSettings') return 'Настройки'
    if (section === 'locatags') {
      if (part === 'menuStrings') {
        if (sub === 'settings') return 'Настройки'
        if (sub === 'logicEditor') return 'Логика'
        return 'Меню'
      }
      if (['gameplayActions','inputStrings','uiActions'].includes(part)) return 'Управление'
      if (part === 'rpgTerms' && sub === 'npcNames') return 'Персонажи'
      if (part === 'rpgTerms' && (sub==='attributes'||sub==='perkAttributes')) return 'Характеристики'
      if (part === 'rpgTerms') return 'Игровые термины'
    }
    if (section === 'difficultySettings') return 'Настройки'
    if (section === 'logicGraphEntityCategories') return 'Логика'
    if (section.endsWith('Paragraphs')) return 'Правовые документы'
    return 'Интерфейс'
  }
  return resources[root]
}

export function classify(snapshot:Snapshot, links:Link[]) {
  const uses = Object.groupBy(links,link => link.id)
  const counts = new Map<string,number>()
  const entries:Record<string,{categories:string[], links:Omit<Link,'id'>[]}> = {}
  const unlinked:number[] = [], uncertain:number[] = [], multiple:number[] = [], inferred:number[] = []
  let single = 0
  const ids = Object.keys(snapshot.en)
  for (const id of ids) {
    const refs = uses[Number(id)] ?? []
    const categories = [...new Set(refs.map(category).filter(c => c !== undefined))].sort()
    const hint = !refs.length && keenglishCategory(snapshot.keenglish?.[id])
    if (hint) {
      categories.push(hint[0])
      inferred.push(Number(id))
    }
    for (const c of categories) counts.set(c,(counts.get(c) ?? 0)+1)
    if (!refs.length) unlinked.push(Number(id))
    else if (!categories.length) uncertain.push(Number(id))
    else if (categories.length > 1) multiple.push(Number(id))
    else single++
    entries[id] = {categories,links:refs.map(({id,...fields})=>fields)}
  }
  const stats = {
    total:ids.length, linked:ids.length-unlinked.length, single, multiple:multiple.length,
    uncertain:uncertain.length, unlinked:unlinked.length, inferred:inferred.length,
    categories:Object.fromEntries([...counts].sort((a,b)=>b[1]-a[1]))
  }
  return {version:snapshot.version, stats, unlinked, uncertain, multiple, inferred, entries}
}
