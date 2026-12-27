import {translationProgress,translationQueue} from './validation.js'

const legacy={items:'Предметы',quests:'Задания',skills:'Навыки',menu:'Меню',ui:'Интерфейс',lore:'История мира',dialogue:'Диалоги',places:'Карта'}
const fieldNames={name:'Название',description:'Описание',perLevelEffectDescription:'Эффект за уровень',lore:'Пометка',caption:'Подпись',acquisitionHint:'Как получить',
  primaryAction:'Основное действие',secondaryAction:'Второе действие',tertiaryAction:'Третье действие',locaId:'Характеристика',locaTag:'Эффект'}
const questFields={name:'Цель',text:'Описание',mapMarkerReference:'Метка на карте',objective:'Цель'}
const loreFields={entryName:'Заголовок',description:'Текст',unlockMapMarker:'Метка на карте'}
const stagePath=/^entries\[(\d+)\]\.(.+)$/
function role(path,kind,withStage=false){
  if(kind==='lore')return loreFields[path]??path
  const stage=path.match(stagePath)
  if(stage)return (withStage?'Этап '+(Number(stage[1])+1)+' · ':'')+(questFields[stage[2]]??stage[2])
  if(path==='referencedDocumentName')return 'Связанный документ'
  return fieldNames[path.split('.').at(-1)]??path
}
export function questSections(quest){
  const header=[], stages=quest.stageIds.map(id=>({id,fields:[]}))
  for(const f of quest.fields){
    const match=f.path.match(stagePath)
    if(match)stages[Number(match[1])].fields.push(f)
    else header.push(f)
  }
  return {header,stages}
}
const plurals=new Intl.PluralRules('ru')
const stageCount=q=>q.stageIds.length+' '+({one:'этап',few:'этапа',many:'этапов'})[plurals.select(q.stageIds.length)]
const text=r=>r?.edit?.translation??r?.ru??''
const perkTypes={SkillLevel:'Уровень навыка',Attribute:'Характеристика',Other:'Прочие перки'}
const skillTypes={Root:'Корневой узел',Attribute:'Характеристика',ActiveSkill:'Активный',PassiveSkill:'Пассивный'}
const buffTypes={Food:'Еда',Buff:'Усиление',Debuff:'Ослабление',Rested:'Отдых',TerrainDebuff:'Ослабление от местности'}
const alignments={Warrior:'Воин',Mage:'Маг',Ranger:'Следопыт',Neutral:'Общие'}
export const kinds={
  items:{root:'ItemInfo',icon:'box',title:'Предметы',singular:'предмета',plural:'предметов',to:'К предмету',button:'openItem',tab:'iTab'},
  perks:{root:'Perk',icon:'spark',title:'Перки',singular:'перка',plural:'перков',to:'К перку',button:'openPerk',tab:'pTab'},
  skills:{root:'SkillTreeResource',icon:'tree',title:'Навыки',singular:'навыка',plural:'навыков',to:'К навыку',button:'openSkill',tab:'sTab'},
  buffs:{root:'BuffTypeCollectionResource',icon:'pulse',title:'Эффекты',singular:'эффекта',plural:'эффектов',to:'К эффекту',button:'openBuff',tab:'bTab'},
  quests:{root:'JournalRegistryResource',icon:'scroll',title:'Задания',singular:'задания',plural:'заданий',to:'К заданию',button:'openQuest',tab:'qTab'},
  lore:{root:'TemplateResource',icon:'note',title:'Записки',singular:'записки',plural:'записок',to:'К записке',button:'openLore',tab:'lTab'}
}
const identifier=i=>i.kind==='skills'?String(i.skillId):String(i.buffTypeId??i.questId??i.itemId??(i.debugName||i.template||i.resource))
const fallbackNames={items:'Предмет',skills:'Навык',quests:'Задание',buffs:'Эффект'}
const title=i=>clean(text(i.name))||clean(i.name?.en??'')||
  (i.kind==='perks'||i.kind==='lore'?identifier(i):fallbackNames[i.kind]+' '+identifier(i))
const label=o=>o.kind?title(o)+' · '+o.type+' · '+identifier(o):o.title
export const none='Без категории'
export const norm=s=>s.toLowerCase().replaceAll('ё','е')
export const withoutTags=s=>s.replace(/<[^<>]+>/g,'')
export const clean=s=>withoutTags(s).replace(/\s+/g,' ').trim()
export function indexSearch(r,data) {
  r.search=norm([r.id,r.en,r.ru,r.edit?.translation,clean(r.en),clean(r.ru),r.edit&&clean(r.edit.translation)].join('\n'))
  r.keenglish=data.keenglish?.[r.id]??''
  r.keenSearch=norm(r.keenglish+'\n'+clean(r.keenglish))
  r.paths=data.catalog?.resourcePaths?.[r.id]??[]
  r.pathSearch=r.paths.map(norm)
}
export function matchingPath(r,q) {
  return q?r.pathSearch.findIndex(path=>path.includes(q)):-1
}
export function matchesSearch(r,q) {
  return !q||r.search.includes(q)||r.keenSearch.includes(q)||matchingPath(r,q)>=0
}
// A saved row can stay on screen between matches without counting towards the page.
export function rowNavigation(results,current,size,previous={}) {
  let at=results.indexOf(current)
  const outside=!!current&&at<0
  if(outside){
    // Resolving a duplicate can also remove other rows before the current one.
    at=Math.min(previous.at??0,results.length)
    if(previous.results){
      const remaining=new Set(results)
      at=0
      for(let i=0;i<previous.at;i++)if(remaining.has(previous.results[i]))at++
    }
  }
  const page=Math.max(0,Math.floor(Math.min(at,results.length-1)/size))
  const visible=results.slice(page*size,(page+1)*size)
  if(outside)visible.splice(at-page*size,0,current)
  return {results,at,page,visible,outside,prev:results[at-1],next:results[outside?at:at+1]}
}
export function matchesItem(item,byId,q) {
  if(!q||norm(identifier(item)).includes(q)||item.resource.includes(q))return true
  // A shared string may also appear in unrelated resources.
  const root=item.path??kinds[item.kind??'items'].root
  if(item.path&&(norm(root).includes(q)||norm(item.alignment??'').includes(q)||norm(item.type).includes(q)))return true
  if(item.stageIds?.some(id=>String(id).includes(q)))return true
  return item.fields.some(f=>{
    const r=byId.get(f.id)
    return String(f.id).includes(q)||norm(root+'.'+f.path).includes(q)||
      r?.search.includes(q)||r?.keenSearch.includes(q)
  })
}
export function classifyRow(r,overrides) {
  const old=r.edit?.category
  const override=overrides[r.id]??(old&&old!=='other'&&old!=='auto'?{category:Object.hasOwn(legacy,old)?legacy[old]:old}:null)
  const cat=override?.category
  const inferred=r.auto.filter(([name])=>name===cat)
  r.manual=!!cat
  r.tags=cat ? (override.subcategory||!inferred.length ? [[cat,override.subcategory||'']] : inferred)
    : r.auto.length?r.auto:[[none,'']]
}
export function matchesCategory(r,cat,sub) {
  return r.tags.some(([a,b])=>(!cat||a===cat)&&(!sub||b===sub))
}
export function categoryProgress(rows,taxonomy) {
  // A row can belong to several subcategories of the same category.
  const groups=new Map()
  for(const [category,subs] of taxonomy){
    const children=new Map()
    for(const sub of subs)children.set(sub,new Set())
    groups.set(category,{members:new Set(),children})
  }
  for(const row of rows)for(const [category,sub] of row.tags){
    const group=groups.get(category)
    group.members.add(row)
    if(sub)group.children.get(sub).add(row)
  }
  const byName=([a],[b])=>a.localeCompare(b,'ru')
  return [...groups].sort(byName).map(([category,group])=>({
    category,subcategory:'',...translationProgress([...group.members]),
    children:[...group.children].sort(byName).map(([subcategory,members])=>
      ({category,subcategory,...translationProgress([...members])}))
  }))
}
function equipmentLinks(items,perks){
  const links=new Map(), byResource=new Map(perks.map(p=>[p.resource,p]))
  if(!items.some(i=>i.perkReferences))return links
  for(const perk of perks)links.set(perk,[])
  for(const item of items){
    if(!item.perkReferences?.length)continue
    const slotsByPerk=new Map()
    // Keep repeat occurrences in the item's unlock order, but list the item only once per perk.
    links.set(item,item.perkReferences.map(({slot,resource})=>{
      const target=byResource.get(resource)
      if(target){
        if(!slotsByPerk.has(target))slotsByPerk.set(target,[])
        slotsByPerk.get(target).push(slot)
      }
      return {target,slots:[slot],resource}
    }))
    for(const [perk,slots] of slotsByPerk)links.get(perk).push({target:item,slots})
  }
  return links
}
export function makeCatalog(data,rows) {
  const byId=new Map(rows.filter(r=>!r.missing).map(r=>[r.id,r]))
  const {items=[],perks=[],skills=[],buffs=[],quests=[],lore=[],groups=[],tags={},inventory={}}=data.catalog??{}
  for(const r of rows) {
    r.auto=tags[r.id]??[]
    r.owners=[]
    classifyRow(r,data.overrides)
  }
  const types={items:inventory,perks:perkTypes,skills:{...skillTypes},buffs:{...buffTypes},quests:{Main:'Основное',Side:'Побочное'},
    lore:{Marker:'С меткой карты',Plain:'Без метки карты'}}
  const recordsByKind={items,perks,skills,buffs,quests,lore}
  for(const [kind,records] of Object.entries(recordsByKind)) {
    for(const item of records) {
      item.kind=kind
      if(kind==='lore'){
        item.category=item.fields.some(f=>f.path==='unlockMapMarker')?'Marker':'Plain'
        item.fields.sort((a,b)=>Number(b.path==='entryName')-Number(a.path==='entryName'))
      }
      item.type=types[kind][item.category]??item.category
      if(kind==='skills'||kind==='buffs')types[kind][item.category]??=item.type
      if(item.alignment)item.type+=' · '+(alignments[item.alignment]??item.alignment)
      if(item.hideInUi)item.type+=' · Скрыт в игре'
      const nameField=kind==='lore'?'entryName':'name'
      item.name=byId.get(item.fields.find(f=>f.path===nameField)?.id)
      for(const id of new Set(item.fields.map(f=>f.id))) byId.get(id)?.owners.push(item)
    }
    // Numbered notes in a story share a template prefix.
    records.sort((a,b)=>Number(!a.name)-Number(!b.name)||(kind!=='lore'&&(a.name?.en??'').localeCompare(b.name?.en??'','en'))||
      identifier(a).localeCompare(identifier(b),'en',{numeric:true}))
  }
  for(const group of groups) {
    const fields=group.fields
    const owner={fields,title:group.name}
    for(const id of new Set(fields.map(f=>f.id))) byId.get(id)?.owners.push(owner)
  }
  // Only the node ID connects these resources. Names and localization IDs can repeat.
  const related=new Map()
  const nodes=new Map()
  for(const skill of skills) {
    if(!nodes.has(skill.skillId))nodes.set(skill.skillId,[])
    nodes.get(skill.skillId).push(skill)
  }
  for(const perk of perks){
    if(!perk.skillId)continue
    const matches=nodes.get(perk.skillId)
    if(!matches)continue
    related.set(perk,matches)
    for(const skill of matches){
      if(!related.has(skill))related.set(skill,[])
      related.get(skill).push(perk)
    }
  }
  for(const skill of skills)related.get(skill)?.sort((a,b)=>(a.skillLevel??0)-(b.skillLevel??0))
  return {...recordsByKind,related,equipment:equipmentLinks(items,perks),byId,inventory,types,baseCategories:Object.values(legacy)}
}

export function catalogView(model,ui) {
  const {byId,types,related,equipment}=model
  const {$,esc,icon,fmt,options,statuses,goRow,goResource,renderFilterBar,priorityBadge}=ui
  let kind, info, items, found=[], selected, focusId, page=0
  const saved={}
  const size=60
  const state=()=>({kind,selected,focusId,query:$('itemQuery').value,type:$('inventory').value,
    expanded:Array.from($('itemDetail').querySelectorAll('details[open]'),el=>el.id),
    linkQuery:$('linkQuery')?.value,linkScroll:$('equipmentList')?.scrollTop,
    status:$('itemState').value,scroll:$('itemWorkspace').scrollTop,list:$('itemList').scrollTop})
  function open(next, target) {
    kind=next
    info=kinds[kind]
    items=model[kind]
    const s=target??saved[kind]??{}
    $('items').classList.toggle('opened',!!target)
    $('catalogTitle').textContent=info.title
    $('itemCount').textContent=fmt(items.length)
    $('itemQuery').ariaLabel='Поиск '+info.plural
    $('itemQuery').placeholder=kind==='perks'?'Текст, debugName, ID, путь, Keenglish':
      kind==='lore'?'Текст, шаблон, ID, путь, Keenglish':'Текст, ID, путь, Keenglish'
    $('inventory').ariaLabel='Тип '+info.singular
    $('inventory').innerHTML=options({'':'Все типы',...Object.fromEntries(Object.entries(types[kind]).sort((a,b)=>a[1].localeCompare(b[1],'ru')))},'')
    $('itemState').ariaLabel='Правки '+info.singular
    $('itemState').options[0].textContent='Все '+info.title.toLowerCase()
    $('itemPrev').ariaLabel='Предыдущая страница '+info.plural
    $('itemNext').ariaLabel='Следующая страница '+info.plural
    $('itemBack').innerHTML=icon('left')+'К списку '+info.plural
    $('itemQuery').value=s.query??''
    $('inventory').value=s.type??''
    $('itemState').value=s.status??''
    focusId=s.focusId
    search(s.selected)
    if(target&&s.selected&&selected!==s.selected){
      // The edited text may no longer match a search or review filter.
      $('itemQuery').value=$('itemState').value=''
      search(s.selected)
    }
    if(s.selected&&s.selected===selected){
      for(const id of s.expanded??[])$(id).open=true
      if(s.linkQuery&&$('linkQuery')){
        $('linkQuery').value=s.linkQuery
        filterEquipment()
      }
      if($('equipmentList'))$('equipmentList').scrollTop=s.linkScroll??0
    }
    if(s.scroll!=null) $('itemWorkspace').scrollTop=s.scroll
    if(s.list!=null) $('itemList').scrollTop=s.list
  }
  function search(keep) {
    const q=norm($('itemQuery').value.trim()),type=$('inventory').value,status=$('itemState').value
    renderFilterBar($('itemFilters'),[
      ['inventory','Тип',type&&types[kind][type]],
      ['itemState','Правки',status&&$('itemState').selectedOptions[0].textContent]
    ],key=>{
      if(!key||key==='inventory')$('inventory').value=''
      if(!key||key==='itemState')$('itemState').value=''
      focusId=null
      search(selected)
    })
    found=items.filter(i=>{
      if(type&&i.category!==type)return false
      const rows=i.fields.map(f=>byId.get(f.id)).filter(Boolean)
      if(status==='empty'&&rows.length||status==='edited'&&!rows.some(r=>r.edit)||
        (status==='review'||status==='test')&&!rows.some(r=>translationQueue(r)===status))return false
      return matchesItem(i,byId,q)
    })
    if(q) {
      const rank=i=>norm(identifier(i))===q||i.resource===q?0:
        i.name&&[i.name.en,i.name.ru,text(i.name)].some(s=>norm(clean(s))===q)?1:
        i.name?.search.includes(q)?2:3
      found.sort((a,b)=>rank(a)-rank(b))
    }
    choose(found.includes(keep)?keep:found[0],focusId)
  }
  function choose(i,focus) {
    selected=i
    focusId=focus
    page=Math.max(0,Math.floor(found.indexOf(i)/size))
    const y=$('itemList').scrollTop
    $('itemList').innerHTML=found.slice(page*size,(page+1)*size).map((v,j)=>
      '<button class="row" aria-current="'+(v===i)+'" data-idx="'+(page*size+j)+'"><strong>'+esc(title(v))+'</strong><small>'+
      esc(clean(v.name?.en||'Без названия'))+'</small>'+(kind==='perks'||kind==='lore'?'<small class="debugName">'+esc(v.name?identifier(v):v.type)+'</small>':
      '<small>'+esc(v.type)+' · '+(v.stageIds?stageCount(v)+' · ':'')+esc(identifier(v))+'</small>')+'</button>').join('')||'<p>'+info.title+' не найдены</p>'
    $('itemList').scrollTop=i===found[0]?0:y
    $('itemList').querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'})
    $('itemRange').textContent=found.length?fmt(page*size+1)+'–'+fmt(Math.min(found.length,(page+1)*size))+' из '+fmt(found.length):'0 '+info.plural
    $('itemPrev').disabled=!page
    $('itemNext').disabled=(page+1)*size>=found.length
    $('itemWorkspace').scrollTop=0
    $('itemDetail').innerHTML=i?detail(i):'<p>'+(items.length?'Измени поиск или фильтры.':'Каталог недоступен. Выполни node tools/cli.ts links с актуальным кешем EML и обнови страницу.')+'</p>'
    if(!items.length)$('itemList').innerHTML=$('itemDetail').innerHTML
    if(focus) $('itemDetail').querySelector('[data-row="'+focus+'"]')?.scrollIntoView({block:'nearest'})
  }
  function resourceLinks(item) {
    const targets=related.get(item)
    if(!targets)return ''
    const links='<div class="resourceLinks">'+targets.map((target,index)=>{
      const meta=kinds[target.kind], level=(target.kind==='perks'?target:item).skillLevel
      const hint=target.path??identifier(target)
      return '<button data-related="'+index+'">'+icon(meta.icon)+'<span><b>'+meta.to+'</b> · '+esc(title(target))+
        (level?' · ур. '+level:'')+'<code class="technical">'+esc(hint)+'</code></span>'+icon('right')+'</button>'
    }).join('')+'</div>'
    if(targets.length===1)return links
    const heading=item.kind==='skills'?'Связанные перки':'Связанные навыки'
    return '<details id="relatedResources"><summary>'+heading+' <span class="count">'+targets.length+'</span></summary>'+links+'</details>'
  }
  function equipmentSection(item){
    const links=equipment.get(item)
    if(!links)return ''
    if(!links.length)return '<p class="noEquipment">В каталоге нет предметов с этим перком.</p>'
    const heading=item.kind==='items'?'Перки в порядке открытия':'Предметы с этим перком'
    return '<details id="equipment"><summary>'+heading+' <span class="count" id="linkCount">'+links.length+'</span></summary>'+
      (links.length>8?'<input type="search" id="linkQuery" aria-label="Поиск среди связанных предметов" placeholder="Название или ID предмета">':'')+
      '<div id="equipmentList">'+links.map(({target,slots,resource},index)=>{
        const hint=target?.kind==='items'?target.type+' · ID '+target.itemId:target?.debugName||resource
        return '<button data-equipment="'+index+'" '+(target?'':'disabled')+'><b title="Порядок открытия">'+slots.join(', ')+'</b>'+
          '<span>'+esc(target?title(target):'Перк не найден')+'<small>'+esc(hint)+'</small></span>'+icon('right')+'</button>'
      }).join('')+'</div></details>'
  }
  function filterEquipment(){
    const q=norm($('linkQuery').value.trim()), links=equipment.get(selected)
    let count=0
    for(const button of $('equipmentList').children){
      const item=links[Number(button.dataset.equipment)].target
      button.hidden=!!q&&!norm([item.itemId,item.name?.en,item.name?.ru,title(item)].join('\n')).includes(q)
      if(!button.hidden)count++
    }
    $('linkCount').textContent=q?count+' из '+links.length:links.length
    $('equipmentList').scrollTop=0
  }
  function field({path,id}) {
      const r=byId.get(id)
      if(!r&&path==='referencedDocumentName')return '<p class="missingDocument">Связанный документ · '+id+' · Нет строки в словаре</p>'
      const counts=Object.keys(kinds).map(k=>[k,r?.owners.filter(o=>o.kind===k).length])
      const usage=counts.reduce((sum,[,n])=>sum+(n??0),0)>1?
        counts.filter(([,n])=>n).map(([k,n])=>' · '+kinds[k].plural+' '+fmt(n)).join(''):''
      const status=r?.saved?esc(statuses[r.status]):''
      const official=r?.edit?esc(r.ru):''
      return '<button class="itemField '+(focusId===id?'highlight':'')+'" data-row="'+id+'" '+(!r?'disabled':'')+'>'+
        '<span class="pair fieldHead"><span class="fieldInfo"><b>'+esc(role(path,kind))+'</b>'+
        '<span class="technical"><code>'+esc(path)+'</code> · '+id+'</span>'+usage+(r?priorityBadge(r):'')+'</span>'+
        '<span class="fieldMeta">'+
          (status?'<span class="fieldStatus '+esc(r.status)+'" title="'+status+'">'+status+'</span>':'')+
          (official?'<span class="fieldOfficial" title="Официальный RU · '+official+'"><span>Официальный </span>RU · '+official+'</span>':'')+
          (r?icon('feather'):'')+'</span></span>'+
        (r?'<span class="pair"><span lang="en">'+esc(r.en)+'</span><span>'+esc(text(r))+'</span></span>':
          '<small>Нет строки в словаре</small>')+'</button>'
  }
  function questDetail(item){
    const {header,stages}=questSections(item)
    return header.map(field).join('')+stages.map((s,i)=>
      '<section class="questStage" id="stage-'+i+'"><h3>Этап '+(i+1)+' <small class="technical">ID '+s.id+'</small></h3>'+
      (s.fields.map(field).join('')||'<p>Нет ссылок на текст</p>')+'</section>').join('')
  }
  function detail(item) {
    const ids=new Set(item.fields.filter(f=>byId.has(f.id)).map(f=>f.id))
    const fields=item.stageIds?questDetail(item):item.fields.map(field).join('')
    const jumps=item.stageIds?.length>1?'<div class="stageJumps">К этапу'+item.stageIds.map((_,i)=>
      '<button data-stage="'+i+'" aria-label="К этапу '+(i+1)+'">'+(i+1)+'</button>').join('')+'</div>':''
    const source=item.path??info.root
    const id=item.kind==='perks'?item.debugName:item.kind==='lore'?item.template:identifier(item)
    const idLabel=item.kind==='perks'?'debugName':item.kind==='lore'?'Шаблон':'ID'
    return '<div class="itemHero">'+icon(info.icon)+'<div><h1>'+esc(title(item))+'</h1>'+
      (item.name?.en?'<small lang="en">'+esc(item.name.en)+'</small>':'')+'</div><span class="itemType">'+esc(item.type)+'</span></div>'+
      '<details id="technicalInfo"><summary>Технические данные</summary><div>'+
      '<code>'+esc(source)+'</code>'+(id?'<span>'+idLabel+' <code>'+esc(id)+'</code></span>':'')+
      '<span>Ресурс <code>'+esc(item.resource)+'</code></span></div></details>'+resourceLinks(item)+equipmentSection(item)+
      '<div class="line editHead"><h2>'+(item.stageIds?'Задание · '+stageCount(item):'Поля локализации')+'</h2><span class="count">'+ids.size+' стр.</span>'+jumps+'</div>'+
      (fields?'<div class="pair fieldLabels"><span>EN · Оригинал</span><span>RU · Перевод с правками</span></div>'+fields:
      '<p>Нет ссылок на текст.</p>')
  }
  function connections(r,preferred) {
    const owners=r.owners
    for(const {button} of Object.values(kinds))$(button).hidden=true
    $('connections').hidden=!owners.length
    if(!owners.length)return
    const context=$('context')
    context.innerHTML=owners.map((o,i)=>'<option value="'+i+'">'+esc(label(o))+'</option>').join('')
    context.value=String(Math.max(0,owners.indexOf(preferred)))
    const draw=()=>{
      const owner=owners[Number(context.value)]
      r.context=owner
      const children=new Map()
      for(const f of owner.fields)if(f.id!==r.id&&byId.has(f.id)&&!children.has(f.id))children.set(f.id,role(f.path,owner.kind,true))
      $('siblingCount').textContent=children.size
      $('siblings').innerHTML=[...children].map(([id,field])=>{
        const row=byId.get(id)
        return '<button class="sibling" data-row="'+id+'"><small>'+esc(field)+' · '+id+' '+priorityBadge(row)+'</small><span>'+esc(clean(row.en))+'</span><span>'+esc(clean(text(row)))+'</span>'+icon('right')+'</button>'
      }).join('')||'<p>Других строк в этом объекте нет.</p>'
      for(const [key,meta] of Object.entries(kinds)){
        const matches=owners.filter(o=>o.kind===key)
        if(!matches.length)continue
        const target=owner.kind===key?owner:matches[0]
        const button=$(meta.button)
        button.hidden=false
        button.innerHTML=icon(meta.icon)+meta.to+(matches.length>1?' · '+matches.length:'')+icon('right')
        button.title=label(target)
        button.onclick=()=>goResource(target,r.id)
      }
    }
    context.onchange=draw
    draw()
  }
  $('itemQuery').oninput=$('inventory').onchange=$('itemState').onchange=()=>{focusId=null;search()}
  $('itemPrev').onclick=()=>choose(found[(page-1)*size])
  $('itemNext').onclick=()=>choose(found[(page+1)*size])
  $('itemList').onclick=e=>{
    const btn=e.target.closest('[data-idx]')
    if(btn){$('items').classList.add('opened');choose(found[Number(btn.dataset.idx)])}
  }
  $('itemBack').onclick=()=>$('items').classList.remove('opened')
  $('itemDetail').oninput=e=>{if(e.target.id==='linkQuery')filterEquipment()}
  $('siblings').onclick=$('itemDetail').onclick=e=>{
    const gear=e.target.closest('[data-equipment]')
    if(gear&&!gear.disabled)return goResource(equipment.get(selected)[Number(gear.dataset.equipment)].target)
    const jump=e.target.closest('[data-stage]')
    if(jump)return $('stage-'+jump.dataset.stage).scrollIntoView({block:'start'})
    const link=e.target.closest('[data-related]')
    if(link)return goResource(related.get(selected)[Number(link.dataset.related)])
    const btn=e.target.closest('[data-row]')
    if(btn)goRow(byId.get(Number(btn.dataset.row)))
  }
  return {connections,state,open,save:()=>{saved[kind]=state()}}
}
