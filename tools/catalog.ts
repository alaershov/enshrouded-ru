import { category, keenglishCategory } from './categories.ts'
import type { Link, Item, Perk, Skill, Quest, Buff, LoreReading } from './links.ts'
import type { Snapshot } from './archive.ts'

const inventory:Record<string,string> = {
  Equipment:'Снаряжение',Weapons:'Оружие',BuildTools:'Строительство',Materials:'Материалы',
  Consumables:'Расходники',Ammunition:'Боеприпасы',Collectibles:'Коллекционные предметы',
  ColorPalette:'Красители',Blueprints:'Чертежи',WeaponGem:'Самоцветы',Tools:'Инструменты',
  AnimalFood:'Корм для животных',PetFood:'Корм для питомцев',Instrument:'Музыкальные инструменты',
  FishingRod:'Удочки',Currency:'Валюта',Customization:'Внешность',Other:'Прочее'
}
const roles:Record<string,string> = {
  name:'Название',description:'Описание',text:'Текст',entryName:'Заголовок',loreCategory:'Рубрика',
  referencedDocumentName:'Связанный документ',mapMarkerReference:'Метка на карте',
  bodyTexts:'Реплика',optionText:'Вариант ответа',headline:'Заголовок',workshopLabel:'Профессия',
  perLevelEffectDescription:'Эффект за уровень',objective:'Цель',hintDescription:'Подсказка',
  setName:'Название набора',categoryName:'Название категории',locaId:'Характеристика',
  locaTag:'Обозначение',labelId:'Название группы',markerId:'Метка',unlockMapMarker:'Метка на карте'
}
const ui:Record<string,string> = {
  settings:'Настройки',pregame:'Главное меню и подключение',system:'Системное меню',
  journal:'Журнал',skilltree:'Дерево навыков',social:'Игроки',logicEditor:'Редактор логики',
  languages:'Языки',building:'Строительство',flameAltar:'Алтарь Пламени',updateInfo:'Обновления',
  shroudForge:'Кузница',itemTinting:'Окрашивание',userPermissions:'Права игроков',
  uiActions:'Действия интерфейса',gameplayActions:'Игровые действия',inputStrings:'Устройства ввода',
  hudStrings:'Игровой экран',hud:'Игровой экран',inventory:'Инвентарь',crafting:'Ремесло',
  systemErrors:'Сообщения об ошибках',adventureSharingMessages:'Обмен мирами',
  itemEquipmentSlots:'Ячейки снаряжения',privacyPolicyParagraphs:'Конфиденциальность',
  termsConditionsParagraphs:'Условия использования',eulaParagraphs:'Лицензия',difficulty:'Сложность',
  difficultySettings:'Сложность',gyro:'Гироскоп',touch:'Сенсорное управление',npcNames:'Имена',
  attributes:'Характеристики',perkAttributes:'Свойства перков',rpgTerms:'Общие понятия',
  menu:'Игровые меню',sharedWorldTags:'Метки миров',collectionCategories:'Коллекции',
  loreCategories:'Рубрики журнала',itemSlot:'Ячейки предметов',loreIntro:'Вступление',loreOutro:'Финал',
  worldEvents:'События мира',serverRoleSettings:'Роли на сервере',logicGraphEntityCategories:'Типы объектов',
  tintableItemTypeSetups:'Окрашивание',genericStrings:'Общие обозначения',punctuations:'Пунктуация'
}
const sections:Record<string,string> = {
  initLines:'Приветствия',transitionLines:'Переходные реплики',farewellLines:'Прощания',
  dialogOptions:'Основные реплики',workshops:'Станции',craftingProps:'Оборудование',
  itemTags:'Метки предметов',weaponCategories:'Виды оружия',spawnable:'Объекты',
  sfx:'Звуки',entityTypes:'Типы объектов',launchable:'Снаряды',spawnCategories:'Группы объектов',
  triggerSetups:'Триггеры',sfxCategories:'Группы звуков',recipes:'Рецепты'
}
function settingsSection(field:string) {
  if (/^(binding|controlScheme|controls|controller|hotkey|gamepad|axisInversion|aimSnap|aiming|stickyAim|adaptiveTrigger|changePushToTalkBinding)/.test(field)) return 'Управление'
  if (/^(volume[A-Z]|voiceover|voiceChat|music|audio|changeVolume)/.test(field)) return 'Звук и речь'
  if (/^(camera|dynamicCamera|enableAutoCamera|screenShake|fov|sectionCamera)/.test(field)) return 'Камера'
  if (/^(displayMode|hdr|dlss|ssao|antialiasing|fsr3|xess|shadow|volShadow|volumetricShadow|contactShadow|brightness|contrast|gamma|bloom|texture|resolution|reflections|renderScale|vsync|fpsCap|fogQuality|fullscreen|windowed|sharpness|PS5Graphic)/.test(field)) return 'Изображение'
  if (/Visibility$|^(display|hideHUD|showHUD|hud|uiSectionHud|textScale|environmentDamageNumber)/.test(field)) return 'Интерфейс'
  return ui[field] ?? 'Общие настройки'
}
function subdivision(l:Link, cat:string, keenglish?:string) {
  const p=l.path.replace(/\[\d+\]/g,'')
  const [root,a,b,c,d]=p.split('.')
  const role=roles[p.split('.').at(-1)!]
  if (cat==='Характеристики' && root!=='FbUiBundle') return ({ItemInfo:'Предметы',Perk:'Перки',BuffTypeCollectionResource:'Эффекты'} as Record<string,string>)[root]
  if (root==='ItemInfo') return cat==='Предметы' ? inventory[l.itemCategory!] ?? l.itemCategory : 'Действия с предметом'
  if (root==='ItemKnowledgeResource') return 'Открываемые описания'
  if (root==='EmoteResource'||root==='FbUiBundle'&&a==='emotes') return p.endsWith('.chatMessage')?'Сообщения в чате':'Название'
  if (root==='TemplateResource') {
    if (b==='ShroudForge') return 'Кузницы самоцветов'
    if (b==='BossHealthBar') return 'Имена'
    if (b==='ItemCollectionComponent') return c==='uiSlottingVerb'?'Действия':'Названия меню'
    if (cat==='Объекты мира') return l.template?.includes('FlameAltar')||l.template?.includes('Altar_Flame')?'Алтарь Пламени':'Обозначение'
    if (cat==='Персонажи') return 'Имена'
  }
  if (/^ArmorSetTag_/i.test(keenglish??'') && (a==='itemTags'||p.includes('.recipes.trees.groups.sets.'))) return 'Комплекты брони'
  if (root==='FbUiBundle') {
    if (a==='menu'&&b==='crafting') return p.includes('.sets.')?'Наборы рецептов':'Группы рецептов'
    if (a==='menu'&&b==='skilltree') return 'Классы'
    if (a==='collectionCategories') return 'Категории коллекций'
    if (b==='rpgTerms') {
      if (c==='attributes') return p.endsWith('.tooltip')?'Описания параметров':'Названия параметров'
      if (/^(?:bowDamage|damage|armorResistance)/.test(c)) return 'Урон и сопротивления'
      if (/^(?:status|restedBuff)/.test(c)) return 'Состояния'
      if (c.startsWith('rarity')) return 'Редкость'
      return ui[c] ?? ui[b]
    }
    if (b==='menuStrings') {
      if (c==='settings') return settingsSection(d)
      if (c==='pregame'&&d==='baseSharing') return 'Обмен мирами'
      if (c==='pregame'&&/^(customization|character)/.test(d)) return 'Персонаж'
      if (/^(?:map[A-Z]|customMapMarker)/.test(c)) return 'Карта'
      if (c.startsWith('screenshot')) return 'Снимки экрана'
      if (c.startsWith('voiceChat')) return 'Голосовой чат'
      return ui[c] ?? 'Прочие меню'
    }
    return ui[a] ?? ui[b] ?? ui[c] ?? 'Прочее'
  }
  if (cat==='Карта') return p.includes('Journal') ? 'Метки журнала' : 'Метки мира'
  if (a==='quests' && b==='entries') return c==='name' ? 'Названия этапов' : 'Описания этапов'
  if (a==='collections' && b==='name') return 'Названия коллекций'
  if (b==='NpcDialog') return cat==='Диалоги' ? (p.endsWith('.optionText') ? 'Варианты ответа' : sections[d]) : 'Разговор с NPC'
  if (b==='NonModalHint') return 'Подсказки'
  if (b==='LoreReading') return c==='entryName' ? 'Название' : 'Текст'
  if (cat==='Взаимодействия') return 'Действия в мире'
  if (root==='NpcCollection' && a==='npcs') return b==='name'?'Имена':'Профессии'
  return sections[a] ?? role ?? 'Общее'
}

// Only group siblings within the same logical owner, never the entire journal/UI bundle.
function owner(l:Link) {
  const p=l.path
  const record=p.match(/^(JournalRegistryResource\.(?:quests|collections)\[\d+\]|JournalRegistryResource\.itemSetCategories\[\d+\]\.entries\[\d+\]|(?:BuffTypeCollectionResource\.buffs|NpcCollection\.npcs|WorkshopRegistryResource\.\w+)\[\d+\])/)
  if (record) return record[1]
  if (p.startsWith('TemplateResource.')) {
    return p.match(/^.*?\.NpcDialog\.dialogResource\.\w+\[\d+\]/)?.[0] ??
      p.match(/^.*?\.LoreReading(?=\.)/)?.[0]
  }
  if (p.startsWith('FbUiBundle.')) return p.replace(/(?:Description|Desc)$/,'')
}

export function catalog(data:Snapshot, links:Link[], items:Item[], perks:Perk[]=[], skills:Skill[]=[], quests:Quest[]=[], buffs:Buff[]=[], lore:LoreReading[]=[]) {
  const tags:Record<string,[string,string][]>={}
  const resourcePaths:Record<string,string[]>={}
  const groups=new Map<string,{name:string,fields:{id:number,path:string}[]}>()
  const cardKeys=new Set([...quests,...buffs,...lore].map(o=>o.resource+'/'+o.path))
  for (const link of links) {
    const {id,path,resource}=link
    if (!Object.hasOwn(data.en,id) && !Object.hasOwn(data.ru,id)) continue
    const paths=resourcePaths[id] ??= []
    if (!paths.includes(path)) paths.push(path)
    if (path.startsWith('DevJournalRegistryResource.') || !Object.hasOwn(data.en,id)) continue
    const cat=category(link)
    if (cat) {
      const sub=subdivision(link,cat,data.keenglish?.[id]) ?? 'Общее'
      const pairs=tags[id] ??= []
      if (!pairs.some(([a,b])=>a===cat&&b===sub)) pairs.push([cat,sub])
    }
    const key=owner(link)
    if (!key) continue
    const groupKey=resource+'/'+key
    if (cardKeys.has(groupKey)) continue
    if (!groups.has(groupKey)) groups.set(groupKey,{name:link.template ? link.template+' · '+key.split('.').at(-1) : key,fields:[]})
    const last=path.split('.').at(-1)!.replace(/\[\d+\]/g,'')
    const entry=path.match(/\.entries\[(\d+)\]/)
    const prefix=entry ? (path.includes('.quests[')?'Этап ':'Запись ')+(Number(entry[1])+1)+' · ' : ''
    groups.get(groupKey)!.fields.push({id,path:prefix+(roles[last] ?? last)})
  }
  for (const id of Object.keys(data.en)) {
    if (resourcePaths[id]) continue
    const hint=keenglishCategory(data.keenglish?.[id])
    if (hint) tags[id]=[hint]
  }
  // Show the live journal before its developer copy, retaining both exact paths.
  const dev=(path:string)=>Number(path.startsWith('DevJournalRegistryResource.'))
  for (const paths of Object.values(resourcePaths)) paths.sort((a,b)=>dev(a)-dev(b))
  return {version:data.version,resourcePaths,tags,inventory,items,perks,skills,quests,buffs,lore,groups:[...groups.values()].filter(g=>new Set(g.fields.map(f=>f.id)).size>1)}
}
