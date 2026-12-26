import {translationQueue,issueCounts,argumentChoices,argumentIssue,argumentKey,changeArgument,countSlots,indexTranslationMatches,issues,
  priorities,automaticPriority,rowPriority,priorityCounts,comparePriority,
  missingArguments,sameOrder,savedStatus,sourceParts,statuses,translationPair,translationProgress} from './validation.js'
import {makeCatalog,catalogView,kinds,none,classifyRow,matchesCategory,categoryProgress,norm,withoutTags,indexSearch,matchesSearch,matchingPath,rowNavigation} from './catalog.js'

const $ = id => document.getElementById(id)
const icons = {
  chart:'M4 19V9m6 10V4m6 15v-7m5 7H2',
  languages:'M2 5h13M8 2v3M5 8c2 4 5 7 9 8M12 5c-1 5-4 10-10 13m11 3 4.5-12L22 21m-7-4h5',
  book:'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15',
  note:'M5 2h9l5 5v15H5zM14 2v6h5M9 12h6m-6 4h4',
  box:'m12 2 9 5v10l-9 5-9-5V7Zm0 20V12L3 7m9 5 9-5M7.5 4.5l9 5',
  spark:'M10 3Q11 12 19 13Q11 14 10 23Q9 14 1 13Q9 12 10 3ZM19 1v7m-3.5-3.5h7',
  tree:'M12 2l3 3-3 3-3-3zM12 8v4m-7 4v-4h14v4M5 16l3 3-3 3-3-3zM19 16l3 3-3 3-3-3z',
  pulse:'M2 12h5l3-9 4 18 3-9h5',
  scroll:'M5 3h13a3 3 0 0 1 3 3v2h-4M5 3a3 3 0 0 0-3 3v2h4M5 3q2 0 2 3v10m10 5H6a3 3 0 0 1-3-3v-2h11v2a3 3 0 0 0 6 0V8M10 8h4m-4 4h7',
  keyboard:'M2 5h20v14H2ZM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8',
  sliders:'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h5m4 0h9M7 4h4v4H7zm6 6h4v4h-4zm-5 6h4v4H8z',
  search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
  up:'m6 15 6-6 6 6',down:'m6 9 6 6 6-6',left:'m15 6-6 6 6 6',right:'m9 6 6 6-6 6',x:'M6 6l12 12M6 18 18 6',
  copy:'M10 8h9q2 0 2 2v9q0 2-2 2h-9q-2 0-2-2v-9q0-2 2-2Zm5-4V3H4Q3 3 3 4v11h1',
  tag:'M3 3h9l10 10-9 9L3 12ZM8 8h.4v.4H8Z',
  feather:'M3 21 16 8m-9 9v-6l8-8q6-2 6 4l-1 3-3 3h-4l2 2-2 2Z',
  return:'M20 5v10H4m5-5-5 5 5 5',code:'m7 6-5 6 5 6m10-12 5 6-5 6m-3-15-4 18',
  import:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  shield:'m12 2 8 3v6q0 7-8 11-8-4-8-11V5Zm-4 10 3 3 5-6',
  trash:'M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7',
  save:'M3 3h14l4 4v14H3ZM7 3v6h9V3M7 21v-8h10v8',
  plus:'M12 4v16M4 12h16',warning:'M12 3 2 21h20ZM12 9v5m0 3v.2',check:'m5 12 5 5L20 6'
}
const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+icons[name]+'"/></svg>'
document.querySelectorAll('[data-i]').forEach(el => el.outerHTML=icon(el.dataset.i))
const esc = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const fmt = value => value.toLocaleString('ru')
const checks = {
  variables:s=>(s.match(/%[a-zA-Z]|%%/g)??[]).join(' ')||'нет',
  numbers:s=>(s.match(/\d+/g)??[]).join(', ')||'нет',
  lines:s=>String(s.split('\n').length-1),
  markup:'сверь теги с EN и проверь их вложенность',
  text:'нужен непустой текст без повреждённых символов'
}
const messages = {
  variables:'Переменные и %%',markup:'Разметка',numbers:'Числа',lines:'Переносы строк',text:'Текст',
  variableOrder:'Порядок %k',meaning:'Смысл перевода',terminology:'Терминология',wording:'Русский язык',
  sameTranslation:'Одинаковый перевод',missing:'Исходные строки',stale:'Изменения после обновления'
}
let catalog,viewer,translationMatches,catalogMode
const trail=[]
const options = (obj,selected) => Object.entries(obj).map(([id,v])=>'<option value="'+esc(id)+'" '+(selected===id?'selected':'')+'>'+esc(v)+'</option>').join('')
let data, rows=[], current, terms=[], tab='all', termMode=false, saving=false
let order=[], enOrder=[], ruOrder=[], diffParts
const savedOrder=()=>current.edit?.argumentOrder??ruOrder
const size=60
let navigation=rowNavigation([],current,size)
const defaults={category:'',subcategory:'',status:'',issue:'',priority:'',order:''}
const sortOrders={priority:'По приоритету · П1–П5',edits:'Сначала с правками',id:'По ID',alpha:'По оригиналу А–Я'}
const defaultOrder=()=>tab==='review'?'priority':'edits'
let filters={...defaults}
let timer
function toast(message) {
  clearTimeout(timer)
  $('toast').textContent=message
  $('toast').hidden=false
  timer=setTimeout(()=>$('toast').hidden=true,4200)
}
async function api(url,payload) {
  const r=await fetch('/api/'+url,payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{})
  const json=await r.json()
  if (!r.ok) throw Error(json.error)
  return json
}

function modal(title,html,submit,action,cancel='',danger=false) {
  $('modalTitle').textContent=title
  $('modalBody').innerHTML=html
  $('dialogError').textContent=''
  $('modalBtns').innerHTML=(cancel?'<button type="button" class="secondary" id="cancel">'+esc(cancel)+'</button>':'')+
    (submit?'<button class="'+(danger?'danger':'gold')+'">'+esc(submit)+'</button>':'')
  if (cancel) $('cancel').onclick=()=>$('modal').close()
  $('form').onsubmit=async e=>{
    e.preventDefault()
    if (!action || e.submitter?.disabled) return
    const btn=e.submitter
    if (btn) btn.disabled=true
    try {
      const keep=await action()
      if (!keep) $('modal').close()
    } catch(error) { $('dialogError').textContent=error.message }
    finally { if(btn) btn.disabled=false }
  }
  $('modal').showModal()
}
$('close').onclick=()=>$('modal').close()
const initialStatus=()=>current.edit?.status??(current.status==='unchanged'?'unchanged':'none')
function dirty() {
  if (!current || $('detail').hidden) return false
  const edit=current.edit
  return $('translation').value !== (edit?.translation ?? current.ru).replace(/\r\n?/g,'\n') ||
    !sameOrder(order,savedOrder()) ||
    $('status').value !== initialStatus()
}
function guard(action) {
  if (saving) return
  if (!dirty()) return action()
  modal('Несохранённый перевод','<p>При переходе изменения этой строки будут потеряны.</p>','Не сохранять',()=>{
    $('modal').close()
    action()
    return true
  },'Остаться',true)
}
window.addEventListener('beforeunload',e=>{ if(dirty()||saving){e.preventDefault();e.returnValue=true} })

function index(r) {
  r.edit=r.saved?.status==='unchanged'?null:r.saved
  r.status=savedStatus(data,r.id,r.saved)
  r.notes=data.notes?.[r.id]??{}
  r.notePriorities=data.notePriorities?.[r.id]
  r.stale=r.status==='stale'
  r.flags=r.edit ? issues(r.en,r.edit.translation)
    : r.missing?['missing']:issues(r.en,r.ru,r.notes)
  if (!r.missing && !r.flags.includes('variableOrder') && argumentIssue(data,r.id,r.edit?.argumentOrder))
    r.flags.push('variableOrder')
  if (r.stale) r.flags.push('stale')
  if (r.missing && !r.flags.includes('missing')) r.flags.push('missing')
  if (r.status==='unchanged') r.flags=[]
  indexSearch(r,data)
}
const query=()=>norm($('query').value.trim())
function match(r,q,criteria=filters) {
  if(!matchesSearch(r,q)) return false
  if(tab==='edited'&&!r.edit || (tab==='review'||tab==='test')&&translationQueue(r)!==tab) return false
  if(!matchesCategory(r,criteria.category,criteria.subcategory)) return false
  if(criteria.status && criteria.status!==r.status) return false
  if(criteria.priority && rowPriority(r)!==Number(criteria.priority)) return false
  return !criteria.issue || r.flags.includes(criteria.issue)
}
const markSpaces=text=>esc(text).replaceAll('\u00a0','<span class="nbsp" title="Неразрывный пробел">&nbsp;</span>')
function snippets(text,q,raw=false) {
  const s=raw?text:withoutTags(text).replace(/[^\S\u00a0]+/g,' ')
  const i=q?norm(s).replaceAll('\u00a0',' ').indexOf(q.replaceAll('\u00a0',' ')):-1
  if(i===-1)return markSpaces(s.slice(0,120))
  return (i>20?'…':'')+markSpaces(s.slice(Math.max(i-20,0),i))+'<mark>'+markSpaces(s.slice(i,i+q.length))+'</mark>'+markSpaces(s.slice(i+q.length,i+q.length+80))
}
function contextSnippet(r,q) {
  if(!q||r.search.includes(q))return ''
  const at=matchingPath(r,q)
  const label=at>=0?'Ресурс':'Keenglish'
  const value=at>=0?r.paths[at]:r.keenglish
  return '<small class="contextMatch">'+label+' · '+snippets(value,q,norm(value).includes(q))+'</small>'
}
function priorityBadge(row) {
  const level=rowPriority(row)
  if(!level)return ''
  const title=esc([priorities[level],...row.flags.map(f=>messages[f])].join(' · '))
  return '<span class="priority" data-level="'+level+'" title="'+title+'" aria-label="'+title+'">П'+level+'</span>'
}
function renderList() {
  const q=query()
  const {results,page,visible,outside}=navigation
  $('list').innerHTML=visible.map(r=>{
    const status=r.status
    const badge=status!=='none'?'<span class="dot '+status+'" title="'+statuses[status]+'" aria-label="'+statuses[status]+'"></span>':''
    const flag=priorityBadge(r)
    const note=outside&&r===current?'<small class="contextMatch">Вне фильтра</small>':''
    return '<button class="row" data-id="'+r.id+'" aria-current="'+(r===current)+'"><strong>'+snippets(r.en||'ID '+r.id,q)+'</strong><small>'+snippets(r.edit?.translation||r.ru||'—',q)+'</small>'+contextSnippet(r,q)+note+'<span class="badges">'+badge+flag+'</span></button>'
  }).join('')||'<p>Строки не найдены</p>'
  $('range').textContent=results.length?fmt(page*size+1)+'–'+fmt(Math.min(results.length,(page+1)*size))+' из '+fmt(results.length):'0 строк'
  $('pagePrev').disabled=page===0
  $('pageNext').disabled=(page+1)*size>=results.length
  $('list').scrollTop=0
}
const percentFormat=new Intl.NumberFormat('ru',{style:'percent',maximumFractionDigits:3})
function renderProgress(){
  const {counts,done,total}=translationProgress(rows)
  $('completed').textContent=fmt(done)+' из '+fmt(total)
  $('percent').textContent=percentFormat.format(total?done/total:0)
  $('completion').max=total||1
  $('completion').value=done
  for(const button of $('totals').children){
    const status=button.dataset.status
    button.hidden=status==='stale'&&!counts.stale&&filters.status!==status
    button.querySelector('b').textContent=fmt(counts[status])
    button.setAttribute('aria-pressed',String(filters.status===status))
  }
  $('progress').hidden=!!catalogMode||termMode
}
function showCategoryProgress(){
  if(saving)return
  const groups=categoryProgress(rows,taxonomy)
  const columns=Object.entries(statuses).filter(([key])=>key!=='stale'||groups.some(g=>g.counts.stale))
  function progressRow({category,subcategory,counts,done,total,children}){
    const name=esc(subcategory||category)
    const path=esc([category,subcategory].filter(Boolean).join(' / '))
    const toggle=children?.length?
      '<button type="button" class="expand" aria-label="Подкатегории · '+name+'" aria-expanded="false">'+icon('right')+'</button>':''
    const link=(label,status='',title=path)=>'<button type="button" data-status="'+status+'" aria-label="Показать строки · '+title+'">'+label+'</button>'
    const cells=columns.map(([key,label])=>{
      const value=fmt(counts[key])
      return '<td class="'+key+'"><span class="statLabel">'+label+'</span>'+
        (counts[key]?link(value,key,path+' · '+label+' · '+value):'<span class="zero">0</span>')+'</td>'
    }).join('')
    return '<tr data-category="'+esc(category)+'" data-subcategory="'+esc(subcategory)+'"'+(subcategory?' hidden':'')+'>'+
      '<th scope="row">'+toggle+(total?link(name):name)+'</th>'+
      '<td class="ready"><div>'+fmt(done)+' из '+fmt(total)+'<strong>'+(total?percentFormat.format(done/total):'—')+'</strong></div>'+
      '<progress aria-label="Готово · '+path+'" max="'+(total||1)+'" value="'+done+'"></progress></td>'+cells+'</tr>'
  }
  modal('Прогресс по категориям',
    '<p>По всему словарю. В «Готово» входят утверждённые строки с правками и без них. Одна строка может входить в несколько категорий.</p>'+
    '<div id="categoryProgress"><table aria-label="Готовность перевода по категориям">'+
    '<thead><tr><th scope="col">Категория</th><th scope="col">Готово</th>'+
    columns.map(([key,label])=>'<th scope="col" class="'+key+'"><span class="dot"></span> '+label+'</th>').join('')+
    '</tr></thead>'+groups.map(g=>'<tbody>'+progressRow(g)+g.children.map(progressRow).join('')+'</tbody>').join('')+
    '</table></div><p>Стрелка раскрывает подкатегории. Нажми название или число под статусом, чтобы открыть строки. Прежний поиск и фильтры сбросятся.</p>')
  $('categoryProgress').onclick=e=>{
    const button=e.target.closest('button')
    if(!button)return
    if(button.classList.contains('expand')){
      const open=button.getAttribute('aria-expanded')==='false'
      button.setAttribute('aria-expanded',String(open))
      for(const child of button.closest('tbody').querySelectorAll('tr:not(:first-child)'))child.hidden=!open
      return
    }
    const {category,subcategory}=button.closest('tr').dataset
    $('modal').close()
    guard(()=>{
      filters={...defaults,category,subcategory,status:button.dataset.status}
      tab='all'
      $('query').value=''
      $('translations').classList.remove('opened')
      filter()
    })
  }
}
function renderFilterBar(bar,entries,clear){
  const active=entries.filter(([,,value])=>value)
  bar.hidden=!active.length
  bar.innerHTML=active.map(([key,name,value])=>{
    const label=esc('Сбросить · '+name+' · '+value)
    return '<button data-clear="'+key+'" aria-label="'+label+'" title="'+label+'"><span>'+esc(value)+'</span>'+icon('x')+'</button>'
  }).join('')+(active.length>1?'<button data-clear="" class="plain">Сбросить фильтры</button>':'')
  bar.onclick=e=>{
    const button=e.target.closest('[data-clear]')
    if(!button)return
    const index=[...bar.children].indexOf(button)
    clear(button.dataset.clear)
    if(!button.isConnected){
      const next=bar.children[index]??bar.lastElementChild??bar.closest('aside').querySelector('input[type=search]')
      next.focus({preventScroll:true})
    }
  }
}
function filter({keep=false,preserveInput=false,advance=false,previous=navigation}={}) {
  facets()
  lastQuery=$('query').value
  const q=query()
  const results=rows.filter(r=>match(r,q))
  const sort=filters.order||defaultOrder()
  if (sort==='priority') results.sort(comparePriority)
  if (sort==='edits') results.sort((a,b)=>Number(!!b.edit)-Number(!!a.edit))
  if (sort==='alpha') results.sort((a,b)=>a.en.localeCompare(b.en,'en'))
  if (sort==='id') results.sort((a,b)=>a.id-b.id)
  if (q) {
    const rank=r=>String(r.id)===q?0:[r.en,r.ru,r.edit?.translation||''].some(s=>norm(s)===q)?1:
      r.pathSearch.includes(q)||norm(r.keenglish)===q?2:r.search.includes(q)?3:4
    results.sort((a,b)=>rank(a)-rank(b))
  }
  if(!keep)current=results[0]
  navigation=rowNavigation(results,current,size,previous)
  if(advance&&navigation.outside){
    current=navigation.next??navigation.prev
    navigation=rowNavigation(results,current,size)
  }
  $('count').textContent=fmt(rows.length)
  $('edited').textContent=fmt(rows.filter(r=>r.edit).length)
  for(const queue of ['review','test']) $(queue).textContent=fmt(rows.filter(r=>translationQueue(r)===queue).length)
  renderProgress()
  renderFilterBar($('rowFilters'),[
    ['category','Категория',filters.category],
    ['subcategory','Подкатегория',filters.subcategory],
    ['status','Статус',statuses[filters.status]],
    ['issue','Тип проблемы',messages[filters.issue]],
    ['priority','Приоритет',priorities[filters.priority]],
    ['order','Сортировка',sort!==defaultOrder()&&sortOrders[sort]]
  ],key=>guard(()=>changeFilter(key,defaults[key])))
  document.querySelectorAll('[data-filter]').forEach(el=>el.classList.toggle('active',el.dataset.filter===tab))
  renderList()
  if(preserveInput&&current){
    $('list').querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'})
    showPosition()
    showCategory()
    showPriority()
  }else show()
}
function select(r) {
  if(!r || current===r) return
  guard(()=>{
    const {results,page,outside}=navigation
    current=r
    navigation=rowNavigation(results,current,size)
    if(outside||navigation.page!==page)renderList()
    show()
  })
}
function showPosition(){
  const {at,results,outside,prev,next}=navigation
  $('position').textContent=outside?'Вне фильтра':fmt(at+1)+' из '+fmt(results.length)
  $('prev').disabled=!prev
  $('next').disabled=!next
}
function showCategory(){
  const label=current.manual?'Вручную':current.auto.length&&!current.paths.length?'По Keenglish':'Авто'
  $('category').innerHTML=icon('tag')+'<span>'+esc(describe(current.tags))+'</span><small>'+label+'</small>'+icon('down')
}
function showPriority(){
  const level=rowPriority(current)
  const button=$('priority')
  button.hidden=!level
  if(!level)return
  button.dataset.level=level
  button.disabled=data.en[current.id]==null && data.ru[current.id]==null
  button.innerHTML=priorities[level]+(current.manualPriority?' · Вручную':'')+icon('down')
}
// Keep the actual textarea editable and draw only the space markers over it.
const translation=$('translation'), spaceMarks=$('spaceMarks')
function syncSpaceMarks(){
  if(spaceMarks.hidden)return
  spaceMarks.style.width=translation.clientWidth+'px'
  spaceMarks.scrollTop=translation.scrollTop
  spaceMarks.scrollLeft=translation.scrollLeft
}
translation.addEventListener('scroll',syncSpaceMarks)
new ResizeObserver(syncSpaceMarks).observe(translation)
// Reserve space for both sticky panels when the browser scrolls a focused control into view.
const panelSizes=new ResizeObserver(entries=>{
  for(const {target} of entries){
    const edge=target.classList.contains('original')?'Top':'Bottom'
    const height=getComputedStyle(target).position==='sticky'?target.offsetHeight:0
    $('workspace').style['scrollPadding'+edge]=(height+8)+'px'
  }
})
panelSizes.observe(document.querySelector('.original'))
panelSizes.observe(document.querySelector('.actions'))
function showSource(lang,parts=sourceParts(data,current.id,lang)) {
  const field=$(lang)
  const render=({text,token,letter,raw,label})=>{
    if(!token)return markSpaces(text)
    if(!letter)return '<span class="token">'+markSpaces(text)+'</span>'
    const title=esc([label,raw].filter(Boolean).join(' · '))
    const attr='data-arg="'+esc(letter)+'" title="'+title+'"'
    return '<span class="token slot" '+attr+' aria-label="%k '+esc(letter)+' '+title+'">%k</span>'
  }
  field.innerHTML=parts.map(p=>p.changed?'<mark class="difference">'+render(p)+'</mark>':render(p)).join('')||'—'
  const text=lang==='preview'?$('translation').value:current[lang]
  field.parentElement.classList.toggle('long',text.includes('%k')||text.length>68||text.includes('\n'))
}
function preview(text,original) {
  spaceMarks.hidden=!text.includes('\u00a0')
  if(!spaceMarks.hidden){
    spaceMarks.innerHTML=markSpaces(text)+(text.endsWith('\n')?'&#8203;':'')
    syncSpaceMarks()
  }
  const visible=!!current.edit||!original
  $('previewBlock').hidden=!visible
  let ru=sourceParts(data,current.id,'ru')
  if(visible){
    let mine=sourceParts(data,current.id,'ru',text,order)
    if(diffParts&&$('diff').checked) [ru,mine]=diffParts(ru,mine)
    showSource('preview',mine)
  }
  showSource('ru',ru)
}
try { $('diff').checked=localStorage.getItem('highlightDiff')==='true' } catch {}
$('diff').onchange=()=>{
  try { localStorage.setItem('highlightDiff',String($('diff').checked)) } catch {}
  validate()
}
function showArgumentInfo() {
  const choices=argumentChoices(data,current.id)
  $('argumentInfo').hidden=!choices.size
  if(!choices.size)return
  const english=argumentChoices(data,current.id,'en')
  $('argumentInfo').querySelector('.arguments').innerHTML=[...choices].map(([key,{letter,label,raw}])=>{
    const labels=[...new Set([english.get(key)?.label,label].filter(Boolean))]
    return '<span class="arg" data-arg="'+esc(letter)+'"><b>'+esc(letter)+'</b>'+
      labels.map(s=>'<span>'+esc(s)+'</span>').join(' · ')+'<code>'+esc(raw)+'</code></span>'
  }).join('')
}
function showOrder() {
  const choices=argumentChoices(data,current.id)
  $('orderPanel').hidden=!data.supportsArgumentOrder||(!choices.size&&!order.length&&!countSlots(current.en))
  if($('orderPanel').hidden)return
  const available=new Map(enOrder.map(a=>[argumentKey(a),a]))
  const labels=Object.fromEntries([...available.keys()].map(key=>{
    const a=choices.get(key)
    return [key,a.letter+' · '+(a.label||a.raw)]
  }))
  $('slots').innerHTML=enOrder.map((_,i)=>{
    const key=order.length===enOrder.length?argumentKey(order[i]):''
    const missing=available.has(key)?'':'<option selected disabled>Выбери аргумент EN</option>'
    return '<label>'+(i+1)+'<select aria-label="Аргумент '+(i+1)+'" title="'+esc(labels[key]??key)+'">'+
      missing+options(labels,key)+'</select></label>'
  }).join('')
  $('slots').querySelectorAll('select').forEach((select,i)=>{
    select.onchange=()=>{
      const arg=available.get(select.value)
      setOrder(changeArgument(data,current.id,order,i,arg),i)
    }
  })
}
function setOrder(next,focusIndex) {
  if(saving)return
  order=next
  showOrder()
  if(focusIndex!==undefined) $('slots').querySelectorAll('select')[focusIndex].focus({preventScroll:true})
  validate()
}
$('orderEn').onclick=()=>setOrder(enOrder)
$('orderRu').onclick=()=>setOrder(ruOrder)
function checkOrder(text,custom) {
  if($('orderPanel').hidden)return true
  $('orderEn').disabled=saving||!enOrder.length||sameOrder(order,enOrder)
  $('orderRu').disabled=saving||sameOrder(order,ruOrder)
  for(const select of $('slots').querySelectorAll('select')) select.disabled=saving
  const count=countSlots(text), expected=countSlots(current.en)
  const invalid=argumentIssue(data,current.id,custom?order:undefined)
  const mismatch=count!==expected
  $('slotCount').textContent=count+' из '+expected
  $('slotCount').classList.toggle('bad',mismatch)
  const hints=[]
  if(mismatch) hints.push('Количество %k в переводе должно совпадать с EN.')
  if(enOrder.length!==expected) hints.push('Проверь словарь аргументов EN и обнови данные игры.')
  else if(order.length!==enOrder.length) hints.push('Число аргументов отличается от EN. Выбери «Как в EN» или задай первую привязку, остальные заполнятся по EN.')
  else if(invalid) {
    const choices=argumentChoices(data,current.id)
    const letters=args=>args.map(a=>choices.get(argumentKey(a))?.letter??'?').join(', ')
    hints.push('Не хватает '+letters(missingArguments(enOrder,order))+'. Лишние привязки — '+letters(missingArguments(order,enOrder))+'.')
  }
  $('orderHint').classList.toggle('bad',!!hints.length)
  $('orderHint').textContent=hints.join(' ')||'Нумерация %k слева направо. Выбери занятый аргумент, чтобы поменять две позиции местами.'
  return !invalid && (!mismatch||$('status').value==='draft')
}
const originals=$('detail')
originals.addEventListener('pointerover',e=>{
  const letter=e.target.closest('[data-arg]')?.dataset.arg
  for(const el of originals.querySelectorAll('[data-arg]')) el.classList.toggle('paired',el.dataset.arg===letter)
})
originals.addEventListener('pointerleave',()=>{
  for(const el of originals.querySelectorAll('.paired')) el.classList.remove('paired')
})
function showContext(row) {
  const text=row.keenglish
  const at=matchingPath(row,query())
  const paths=at>0?[row.paths[at],...row.paths.toSpliced(at,1)]:row.paths
  $('keenglish').textContent=text?.trim()?text:data.keenglish?'Нет текста':'Словарь не загружен'
  $('keenglish').scrollTop=0
  $('resourcePath').textContent=paths[0]??(data.catalog?.resourcePaths?'Связь не найдена':'Каталог не загружен')
  const more=$('otherPaths')
  more.hidden=paths.length<2
  more.open=false
  more.querySelector('summary').textContent='Ещё '+fmt(Math.max(0,paths.length-1))
  $('pathList').textContent=paths.slice(1).join('\n')
  $('pathList').scrollTop=0
}

function show() {
  $('empty').hidden=!!current
  $('detail').hidden=!current
  if(!current) return
  $('list').querySelector('[aria-current=true]')?.setAttribute('aria-current','false')
  const button=$('list').querySelector('[data-id="'+current.id+'"]')
  button?.setAttribute('aria-current','true')
  button?.scrollIntoView({block:'nearest'})
  showPosition()
  $('id').querySelector('span').textContent='ID '+current.id
  showCategory()
  showPriority()
  showContext(current)
  $('gameHint').textContent=data.gameChecks?.[current.id] ??
    (data.gameChecks ? null : current.notes.variableOrder) ??
    'Сверь перевод с тем, что видишь в игре. Проверь, что текст помещается целиком.'
  viewer.connections(current,current.context)
  $('status').value=initialStatus()
  showSource('en')
  $('en').scrollTop=0
  enOrder=data.arguments?.en?.[current.id]??[]
  ruOrder=data.arguments?.ru?.[current.id]??[]
  order=savedOrder()
  showArgumentInfo()
  showOrder()
  $('stale').hidden=!current.stale&&!current.missing
  $('stale').textContent=current.missing?'Строки больше нет в игре. Можно удалить сохранённую запись.':
    current.stale?(current.edit?'Игра обновилась. Проверь оригинал и официальный перевод. Сохранение привяжет правку к ним.':
      'Утверждение устарело. Проверь текст и порядок %k перед повторным утверждением.')+
      '\nБыло EN — '+current.saved.source+'\nБыло RU — '+current.saved.original:''
  $('translation').value=current.edit?.translation??current.ru
  translation.rows=Math.min(14,Math.max(2,Math.ceil(translation.value.length/75)+(translation.value.match(/\n/g)||[]).length))
  translation.scrollTop=0
  $('remove').hidden=!current.saved
  const removeLabel=current.edit?'Удалить правку':'Снять утверждение'
  $('remove').innerHTML=icon(current.edit?'trash':'x')+removeLabel
  $('remove').title=removeLabel
  $('passed').hidden=true
  $('validation').setAttribute('aria-expanded','false')
  $('allowed').open=false
  $('related').hidden=true
  related()
  validate()
  $('workspace').scrollTop=0
}
function renderMatches(matches,accepted=false){
  if(!matches.length)return ''
  const hint=!data.allowedMatches?'Перезапусти сервер редактора и обнови страницу, чтобы отмечать совпадения.':
    dirty()?'Сохрани или отмени правку, чтобы изменить отметку.':''
  return (accepted?'':'<div class="bad">'+icon('warning')+'Одинаковый перевод у разных оригиналов</div>')+
    matches.map(r=>'<div class="matchLine"><button class="translationMatch" data-row="'+r.id+'"><code>ID '+r.id+'</code>'+
      '<span lang="en">'+esc(r.en)+'</span>'+icon('right')+'</button>'+
      '<button class="matchDecision" data-match="'+r.id+'" '+(saving||hint?'disabled':'')+'>'+
      (accepted?'Вернуть в «Проблемы»':'Допустить')+'</button></div>').join('')+
    (hint?'<small>'+hint+'</small>':'')
}
function renderChecks(text,original,flags,validOrder){
  const matches=translationMatches(current,text)
  const accepted=translationMatches(current,text,true)
  const failed=[],passed=[]
  for(const [key,check] of Object.entries(checks)){
    if(flags.includes(key)){
      const reason=typeof check==='string'?check:'EN — '+check(current.en)+' · RU — '+check(text)
      failed.push('<div class="bad">'+icon('warning')+messages[key]+' · '+esc(reason)+'</div>')
    }else passed.push('<div class="ok">'+icon('check')+messages[key]+'</div>')
  }
  for(const [key,note] of Object.entries(current.notes)){
    const label='Официальный RU · '+esc(messages[key])+' — '+esc(note)
    if(original) failed.push('<div class="bad">'+icon('warning')+label+'</div>')
    else passed.push('<div>'+icon('book')+label+'</div>')
  }
  $('problems').hidden=!failed.length&&!matches.length
  $('problems').innerHTML=failed.join('')+renderMatches(matches)
  $('validation').hidden=!passed.length
  $('validation').querySelector('span').textContent=(!original&&Object.keys(current.notes).length)?
    'Пройденные проверки и замечания к оригиналу':failed.length||matches.length||current.stale||current.missing||!validOrder?
    'Пройденные проверки · '+passed.length:'Проверка пройдена'
  $('passed').innerHTML=passed.join('')
  $('allowed').hidden=!accepted.length
  $('allowed').querySelector('summary').textContent='Допустимые совпадения · '+accepted.length
  $('allowedList').innerHTML=renderMatches(accepted,true)
}
function validate(){
  const text=$('translation').value
  const custom=!sameOrder(order,ruOrder)
  const original=text===current.ru.replace(/\r\n?/g,'\n')&&!custom
  const status=$('status')
  status.querySelector('[value="unchanged"]').disabled=!original||current.missing||!data.supportsUnchanged
  status.querySelector('[value="none"]').disabled=!original||!!current.saved
  if(!original && ['none','unchanged'].includes(status.value)) status.value='draft'
  if(original && !current.edit && status.value==='draft') status.value=initialStatus()
  const approving=status.value==='unchanged'
  const valid=checkOrder(text,custom)
  preview(text,original)
  const flags=issues(current.en,text,original?current.notes:undefined)
  const changed=dirty(), pending=changed||current.stale
  $('gameTest').hidden=translationQueue(current)!=='test'
  $('approveTest').disabled=saving||pending
  const draft=status.value==='draft'
  status.parentElement.className='status '+status.value
  $('changes').classList.toggle('pending',changed)
  $('changes').textContent=changed?'Не сохранено':current.saved?'Сохранено':''
  $('chars').textContent=fmt([...text].length)+' симв.'
  renderChecks(text,original,flags,valid)
  $('approveRu').hidden=!!current.edit||current.missing||current.status==='unchanged'||!original
  $('approveRu').disabled=saving
  $('save').disabled=saving||!pending||current.missing||(original?!approving:!valid||!!flags.length&&!draft)
  $('undo').disabled=!changed||saving
  $('remove').disabled=saving
  $('save').title=approving?'Утвердить официальный перевод':original?'Выбери «Утверждено без правок»':!valid?'Проверь порядок %k':flags.length&&!draft?'Исправь замечания или выбери черновик':'Сохранить в translations/ru.json'
}
function related() {
  if(!current)return
  const matches=terms.filter(t=>norm(current.en).includes(norm(t.en)))
  $('termsFor').hidden=!matches.length
  $('termsFor').innerHTML=icon('book')+'Термины · '+matches.length+icon('down')
  $('related').innerHTML=matches.map(t=>'<button data-term="'+esc(t.ru)+'">'+esc(t.en)+' → '+esc(t.ru)+'</button>').join('')
}
async function updateRow(action,{keepCard=false,advance=false}={}) {
  if(saving)return
  const editing=document.activeElement===translation
  saving=true
  validate()
  const inputs=['category','status','translation','query']
  inputs.forEach(id=>$(id).disabled=true)
  try{
    const message=await action(current)
    translationMatches=indexTranslationMatches(rows,data.allowedMatches)
    const y=$('list').scrollTop
    const positions=advance?[]:[$('workspace'),$('en'),translation].map(el=>[el,el.scrollTop])
    filter({keep:true,preserveInput:keepCard,advance})
    if(keepCard)viewer.connections(current,current.context)
    for(const [el,top] of positions)el.scrollTop=top
    $('list').scrollTop=y
    $('list').querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'})
    toast(message)
  }catch(error){toast(error.message)}
  finally {
    saving=false
    inputs.forEach(id=>$(id).disabled=false)
    if(current)validate()
    if(editing&&!advance)translation.focus({preventScroll:true})
  }
}
function write({remove=false,advance=remove}={}) {
  if(!remove && $('save').disabled)return
  return updateRow(async r=>{
    const approval=$('status').value==='unchanged'
    const removed=r.edit?'Правка удалена':'Утверждение снято'
    const {row}=await api('edit',{version:data.version,id:r.id,before:r.saved??null,remove,
      argumentOrder:sameOrder(order,ruOrder)?null:order,
      translation:approval?r.ru:$('translation').value,status:$('status').value,category:r.edit?.category??'auto'})
    r.saved=row
    index(r)
    classifyRow(r,data.overrides)
    return remove?removed:approval?'Утверждено без правок':'Перевод сохранён'
  },{advance})
}
function decideMatch(other,allow){
  if(dirty())return
  return updateRow(async r=>{
    const pair=translationPair(r,other)
    const result=await api('match',{version:data.version,pair,allow})
    data.allowedMatches=result.allowedMatches
    return allow?'Совпадение отмечено как допустимое':'Совпадение возвращено в «Проблемы»'
  },{keepCard:true})
}

function insert(tag,word) {
  const field=$('translation')
  if (saving) return
  const {selectionStart:a,selectionEnd:b}=field
  const single=word??({k:'%k',nbsp:'\u00a0',line:'\n'})[tag]
  const open=single??'<'+tag+'>'
  const text=single??open+field.value.slice(a,b)+'</'+tag.split('=')[0]+'>'
  field.setRangeText(text,a,b,'end')
  field.focus()
  if (single===undefined) field.setSelectionRange(a+open.length,b+open.length)
  validate()
}
const taxonomy=new Map()
const describe=pairs=>pairs.map(p=>p.filter(Boolean).join(' / ')).join(' · ')||none
function updateTaxonomy(){
  taxonomy.clear()
  taxonomy.set(none,new Set())
  for(const cat of catalog.baseCategories)taxonomy.set(cat,new Set())
  for(const row of rows)for(const [cat,sub] of [...row.auto,...row.tags]){
    if(!taxonomy.has(cat))taxonomy.set(cat,new Set())
    if(sub)taxonomy.get(cat).add(sub)
  }
  for(const label of Object.values(catalog.inventory))taxonomy.get('Предметы')?.add(label)
  if(!taxonomy.has(filters.category))filters.category=filters.subcategory=''
  if(!taxonomy.get(filters.category)?.has(filters.subcategory))filters.subcategory=''
}
function choices(set,all,selected){
  const sorted=[...(set??[])].sort((a,b)=>a.localeCompare(b,'ru'))
  return options(Object.fromEntries([['',all],...sorted.map(c=>[c,c])]),selected)
}
function facets(){
  $('filterCat').innerHTML=choices(taxonomy.keys(),'Все категории',filters.category)
  const subs=taxonomy.get(filters.category)
  $('filterSub').disabled=!subs?.size
  $('filterSub').innerHTML=choices(subs,'Все подкатегории',filters.subcategory)
}
function changeFilter(key,value){
  if(!key)filters={...defaults}
  else {
    filters[key]=value
    if(key==='category')filters.subcategory=''
  }
  filter()
}
for(const [id,key] of [['filterCat','category'],['filterSub','subcategory']]){
  $(id).onchange=()=>{
    const next=$(id).value
    $(id).value=filters[key]
    guard(()=>changeFilter(key,next))
  }
}
function categoryDialog(){
  const r=current
  modal('Категория строки','<p>Автоматически · '+esc(describe(r.auto))+'</p>'+
    '<label>Категория<select id="manualCat">'+choices(taxonomy.keys(),'Определять автоматически',r.manual?r.tags[0][0]:'')+'</select></label>'+
    '<label>Подкатегория<select id="manualSub"></select></label><p>Назначение сохраняется отдельно от перевода.</p>',
    'Сохранить',async()=>{
      const category=$('manualCat').value,subcategory=$('manualSub').value
      const {value}=await api('category',{id:r.id,version:data.version,before:data.overrides[r.id]??null,category,subcategory})
      data.overrides[r.id]=value
      classifyRow(r,data.overrides)
      updateTaxonomy()
      if(!matchesCategory(r,filters.category,filters.subcategory))filters.category=filters.subcategory=''
      filter({keep:true,preserveInput:true})
      toast(category?'Категория сохранена':'Включено автоматическое назначение')
    },'Отмена')
  const refresh=value=>{
    const subs=taxonomy.get($('manualCat').value)
    $('manualSub').innerHTML=choices(subs,'Автоматически',value)
    $('manualSub').disabled=!subs?.size
  }
  $('manualCat').onchange=()=>refresh('')
  refresh(data.overrides[r.id]?.subcategory)
}
function remember(){
  if(catalogMode)trail.push({resource:viewer.state()})
  else trail.push({row:current,at:navigation.at,filters:{...filters},query:$('query').value,tab,
    scroll:$('workspace').scrollTop,list:$('list').scrollTop,context:current.context})
  if(trail.length>50)trail.shift()
}
function showTrail(){
  const previous=trail.at(-1)
  for(const id of ['returnItem','returnRow']){
    $(id).hidden=!previous
    if(previous)$(id).innerHTML=icon('left')+esc(previous.resource?
      'Назад '+kinds[previous.resource.kind].to.toLowerCase():'Назад к строке '+previous.row.id)
  }
}
function goRow(row){
  if(!row)return
  guard(()=>{
    remember()
    switchMode(false)
    $('translations').classList.add('opened')
    filters={...defaults}
    tab='all'
    $('query').value=String(row.id)
    const source=trail.at(-1)
    row.context=source.resource?.selected??source.context
    current=row
    filter({keep:true})
  })
}
function goResource(item,focusId){
  guard(()=>{
    if(dirty())show()
    if(trail.at(-1)?.resource?.selected===item)return goBack()
    remember()
    switchMode(false,item.kind,{selected:item,focusId})
  })
}
function goBack(){
  const state=trail.pop()
  if(!state)return
  if(state.resource){
    if(dirty())show()
    switchMode(false,state.resource.kind,state.resource)
  }else{
    switchMode(false)
    filters=state.filters
    tab=state.tab
    $('query').value=state.query
    current=state.row
    current.context=state.context
    $('translations').classList.add('opened')
    filter({keep:true,previous:state})
    $('workspace').scrollTop=state.scroll
    $('list').scrollTop=state.list
  }
}
$('returnRow').onclick=$('returnItem').onclick=()=>guard(goBack)

function priorityDialog(){
  if(saving)return
  if(!data.manualPriorities)return toast('Перезапусти сервер редактора и обнови страницу, чтобы назначать приоритеты.')
  const r=current
  const auto=priorities[automaticPriority(r)]
  modal('Приоритет проблемы',
    '<p>'+esc(r.flags.map(f=>messages[f]).join(' · '))+'</p>'+
    '<label>Приоритет строки<select id="manualPriority"><option value="">Авто · '+auto+'</option>'+
    options(priorities,String(r.manualPriority))+'</select></label>'+
    '<p>Ручной выбор заменяет автоматическую оценку для всей строки. Он сохраняется отдельно от перевода.</p>',
    'Сохранить',async()=>{
      const priority=Number($('manualPriority').value)||null
      if(priority===(r.manualPriority??null))return
      await api('priority',{version:data.version,id:r.id,before:r.manualPriority??null,priority})
      r.manualPriority=priority
      filter({keep:true,preserveInput:true})
      toast(priority?'Приоритет сохранён':'Включён автоматический приоритет')
    },'Отмена')
}
$('priority').onclick=priorityDialog

function filterDialog() {
  const opts=(name,label,values,selected=filters[name])=>'<label>'+label+'<select id="opt-'+name+'">'+options(values,selected)+'</select></label>'
  const orders={...sortOrders}
  if(tab==='test')delete orders.priority
  modal('Фильтры и сортировка',
    (tab==='test'?'':opts('status','Статус',{'':'Все статусы',...statuses})+
    opts('issue','Тип проблемы',{})+opts('priority','Приоритет',{}))+
    opts('order','Сортировка',orders,filters.order||defaultOrder()),
    'Применить',()=>{
      for(const k of ['status','issue','priority','order'])if($('opt-'+k))filters[k]=$('opt-'+k).value
      if(filters.order===defaultOrder())filters.order=''
      filter()
    },'Отмена')
  if(tab==='test')return
  const issue=$('opt-issue'), priority=$('opt-priority'), status=$('opt-status')
  function counted(labels,counts,selected){
    const values=Object.entries(labels).map(([key,label])=>[key,label+' · '+fmt(counts[key]??0)])
    return '<option value="">Любой</option>'+options(Object.fromEntries(values),selected)
  }
  function refresh(type,level){
    const q=query(), criteria={...filters,status:status.value,issue:'',priority:''}
    const candidates=rows.filter(r=>r.flags.length && match(r,q,criteria))
    const types=issueCounts(candidates.filter(r=>!level||rowPriority(r)===Number(level)))
    const levels=priorityCounts(candidates.filter(r=>!type||r.flags.includes(type)))
    issue.innerHTML=counted(messages,types,type)
    priority.innerHTML=counted(priorities,levels,level)
  }
  refresh(filters.issue,filters.priority)
  status.onchange=issue.onchange=priority.onchange=()=>refresh(issue.value,priority.value)
}
function reset() {
  filters={...defaults}
  tab='all'
  $('query').value=''
  filter()
}
async function install() {
  if (!data.supportsKiln) return toast('Для установки в Kiln перезапусти сервер редактора и обнови страницу.')
  if (dirty() || saving) return toast('Сначала сохрани или отмени изменения')
  const dialog=$('modal')
  const button=$('install')
  button.disabled=true
  modal('Установка в Kiln','<p>Проверяю профиль, игру и сохранённые правки…</p>')
  $('close').disabled=true
  dialog.oncancel=e=>e.preventDefault()
  try {
    const result=await api('install',{version:data.version})
    $('modalTitle').textContent=result.changed?'Мод установлен в Kiln':'Эта сборка уже установлена'
    $('modalBody').innerHTML='<p>Профиль «'+esc(result.profile)+'»</p>'+
      '<p>Версия '+esc(result.version)+' · SVN '+esc(result.svn)+' · Правок '+fmt(result.count)+'</p>'+
      '<code>'+esc(result.target)+'</code><p>Нажми Play в Kiln и проверь перевод в игре.</p>'
    $('modalBtns').innerHTML='<button type="button" class="gold" id="done">Готово</button>'
    $('done').onclick=()=>dialog.close()
    $('done').focus()
  } catch (error) {
    $('modalTitle').textContent='Не удалось установить мод'
    $('modalBody').textContent=''
    $('dialogError').textContent=error.message
    $('modalBtns').innerHTML='<button type="button" class="secondary" id="cancel">Закрыть</button>'+
      '<button type="button" class="gold" id="retry">Повторить</button>'
    $('cancel').onclick=()=>dialog.close()
    $('retry').onclick=()=>{dialog.close();install()}
    $('retry').focus()
  } finally {
    dialog.oncancel=null
    $('close').disabled=false
    button.disabled=false
  }
}
function build() {
  if (dirty() || saving) return toast('Сначала сохрани или отмени изменения')
  const count=status=>rows.filter(r=>r.edit?.status===status).length
  modal('Собрать мод','<p>В архив войдут сохранённые правки. Черновики и метка [RU TEST] исключены. Установленные файлы игры останутся без изменений.</p>'+
    '<label>Состав ZIP<select id="variant">'+options({test:'Тестовая · '+(count('test')+count('approved'))+' (на тесте и утверждённые)',release:'Релиз · '+count('approved')+' (только утверждённые)'},'test')+'</select></label>',
    'Собрать ZIP',async()=>{
      const variant=$('variant').value
      const result=await api('build',{version:data.version,variant})
      $('modalTitle').textContent='Мод собран'
      $('modalBody').innerHTML='<p>Архив сохранён в папке проекта.</p><code>'+esc(result.archive)+'</code>'
      $('modalBtns').innerHTML='<button class="gold" id="done" type="button">Готово</button>'
      $('done').onclick=()=>$('modal').close()
      $('dialogError').textContent=''
      return true
    },'Отмена')
}
function help() {
  const list=[['Поиск строки','/'],['Предыдущая и следующая','Alt + ↑ / ↓'],['Сохранить','Ctrl + S'],['Жирный шрифт','Ctrl + B'],['Курсив','Ctrl + I'],['Неразрывный пробел','Ctrl + Shift + Пробел'],['Закрыть окно','Esc']]
  modal('Горячие клавиши',list.map(([name,key])=>'<div class="line">'+name+'<kbd>'+key+'</kbd></div>').join('')+
    '<p>Статусы строк</p>'+Object.entries(statuses).map(([v,label])=>'<div class="line '+v+'"><span class="dot"></span><span>'+label+'</span><div class="spacer"></div></div>').join('')+
    '<p>Готовность учитывает оба вида утверждения. Нажми счётчик статуса, чтобы отфильтровать строки. Повторное нажатие снимает фильтр.</p>'+
    '<p>П1–П5 показывают приоритет проверки. Сначала проверь П1. Нажми на приоритет в карточке, чтобы изменить его. Замечание не всегда означает ошибку.</p>')
}
function switchMode(glossary,kind,selection) {
  if(catalogMode)viewer.save()
  termMode=glossary
  catalogMode=kind
  $('glossary').hidden=!glossary
  $('items').hidden=!kind
  $('translations').hidden=glossary||!!kind
  $('progress').hidden=glossary||!!kind||!viewer
  $('tTab').classList.toggle('active',!glossary&&!kind)
  for(const [key,meta] of Object.entries(kinds))$(meta.tab).classList.toggle('active',kind===key)
  $('gTab').classList.toggle('active',glossary)
  showTrail()
  if(glossary) renderTerms()
  else if(kind) viewer.open(kind,selection)
  else related()
  document.title=document.querySelector('nav button.active').textContent+' · Enshrouded RU'
}
function renderTerms() {
  $('termCount').textContent=fmt(terms.length)
  const q=norm($('termQuery').value.trim())
  const btn=(i,op,name,label)=>'<button type="button" class="icon" data-op="'+op+'" data-index="'+i+'" title="'+label+'" aria-label="'+label+'">'+icon(name)+'</button>'
  $('terms').innerHTML=terms.map((t,i)=>({...t,i})).filter(t=>norm(t.en+' '+t.ru).includes(q))
    .sort((a,b)=>a.en.localeCompare(b.en,'en')).map(t=>'<div class="term"><b>'+esc(t.en)+'</b><span>'+esc(t.ru)+'</span>'+
      btn(t.i,'find','search','Найти строки')+btn(t.i,'edit','feather','Изменить термин')+btn(t.i,'remove','trash','Удалить термин')+'</div>').join('')||'<p>Нет терминов</p>'
}
function termDialog(before=null,remove=false) {
  const fields='<label>Английский термин<input id="enTerm" maxlength="250" required value="'+esc(before?.en??'')+'"></label><label>Русский перевод<input id="ruTerm" maxlength="250" required value="'+esc(before?.ru??'')+'"></label>'
  modal(remove?'Удалить термин?':before?'Изменить термин':'Добавить термин',
    remove?'<p>'+esc(before.en)+' → '+esc(before.ru)+'</p>':fields,remove?'Удалить':'Сохранить',async()=>{
      const result=await api('term',{before,remove,en:$('enTerm')?.value,ru:$('ruTerm')?.value})
      terms=result.terms
      renderTerms()
      related()
      toast(remove?'Термин удалён':'Термин сохранён')
    },'Отмена',remove)
}
$('terms').onclick=e=>{
  const b=e.target.closest('[data-op]')
  if(!b)return
  const term=terms[b.dataset.index]
  if (b.dataset.op==='find') guard(()=>{
    switchMode(false)
    filters={...defaults}; tab='all'
    $('query').value=term.en
    $('translations').classList.remove('opened')
    filter()
  })
  else termDialog(term,b.dataset.op==='remove')
}
$('termQuery').oninput=renderTerms
$('addTerm').onclick=()=>termDialog()
$('gTab').onclick=()=>switchMode(true)
for(const [kind,meta] of Object.entries(kinds))$(meta.tab).onclick=()=>guard(()=>{
  if(!viewer)return
  if(catalogMode===kind){$('items').classList.remove('opened');return}
  if(dirty())show()
  if(trail.at(-1)?.resource?.kind===kind)return goBack()
  trail.length=0
  switchMode(false,kind)
})
$('tTab').onclick=()=>{
  if(catalogMode&&trail.at(-1)?.row)return goBack()
  switchMode(false)
}
$('build').onclick=build
$('install').onclick=install
$('help').onclick=help
$('filters').onclick=()=>guard(filterDialog)
$('byCategory').onclick=showCategoryProgress
$('totals').onclick=e=>{
  const button=e.target.closest('[data-status]')
  if(!button)return
  guard(()=>{
    filters.status=filters.status===button.dataset.status?'':button.dataset.status
    tab='all'
    $('translations').classList.remove('opened')
    filter()
  })
}
$('reset').onclick=()=>guard(reset)
$('list').onclick=e=>{
  const b=e.target.closest('[data-id]')
  if(!b)return
  select(navigation.visible.find(r=>r.id===Number(b.dataset.id)))
  $('translations').classList.add('opened')
}
$('back').onclick=()=>$('translations').classList.remove('opened')
$('pagePrev').onclick=()=>select(navigation.results[(navigation.page-1)*size])
$('pageNext').onclick=()=>select(navigation.results[(navigation.page+1)*size])
$('prev').onclick=()=>select(navigation.prev)
$('next').onclick=()=>select(navigation.next)
$('tabs').onclick=e=>{
  const btn=e.target.closest('[data-filter]')
  if(btn) guard(()=>{
    tab=btn.dataset.filter
    if(tab==='test'){
      filters.issue=filters.priority=filters.status=''
      if(filters.order==='priority')filters.order=''
    }
    filter()
  })
}
let lastQuery=''
$('query').oninput=()=>{
  if(dirty()) {
    const next=$('query').value
    $('query').value=lastQuery
    guard(()=>{ $('query').value=next;lastQuery=next;filter();$('query').focus() })
  } else {lastQuery=$('query').value;filter()}
}
$('translation').oninput=validate
$('category').onclick=()=>{if(!saving&&!current.missing)categoryDialog()}
$('status').onchange=validate
$('validation').onclick=()=>{
  $('passed').hidden=!$('passed').hidden
  $('validation').setAttribute('aria-expanded',String(!$('passed').hidden))
}
$('problems').onclick=$('allowedList').onclick=e=>{
  const button=e.target.closest('button')
  if(!button)return
  if(button.dataset.row)goRow(catalog.byId.get(Number(button.dataset.row)))
  else if(button.dataset.match)decideMatch(catalog.byId.get(Number(button.dataset.match)),e.currentTarget===$('problems'))
}
$('termsFor').onclick=()=>$('related').hidden=!$('related').hidden
$('related').onclick=e=>{if(e.target.dataset.term) insert('',e.target.dataset.term)}
$('save').onclick=()=>write()
$('approveTest').onclick=()=>{
  if(saving||dirty()||translationQueue(current)!=='test')return
  $('status').value='approved'
  validate()
  write({advance:true})
}
$('approveRu').onclick=()=>{
  if(!data.supportsUnchanged)return toast('Перезапусти сервер редактора и обнови страницу, чтобы утверждать без правок.')
  $('status').value='unchanged'
  validate()
  write({advance:true})
}
$('undo').onclick=show
$('remove').onclick=()=>current.edit?
  modal('Удалить правку?','<p>Для ID '+current.id+' останется официальный перевод. Изменение попадёт в следующую сборку.</p>','Удалить',()=>write({remove:true}),'Отмена',true):
  modal('Снять утверждение?','<p>Строка '+current.id+' вернётся в список без статуса.</p>','Снять',()=>write({remove:true}),'Отмена',true)
$('useRu').onclick=()=>{if(!saving){$('translation').value=current.ru;$('translation').focus();setOrder(ruOrder)}}
document.querySelectorAll('[data-insert]').forEach(b=>b.onclick=()=>insert(b.dataset.insert))
$('tags').onclick=()=>{
  const tags=[...new Set([...(current.en.match(/<[^/<>][^<>]*>/g)??[]),'<b>','<i>','<location>','<npc>','<keyitem>','<craftingstation>','<lorename>'])]
  modal('Вставить тег',tags.map((s,i)=>'<button type="button" class="tagBtn" data-n="'+i+'">'+esc(s)+'</button>').join(''))
  document.querySelectorAll('.tagBtn').forEach(b=>b.onclick=()=>{
    const tag=tags[b.dataset.n]
    $('modal').close()
    insert(tag.slice(1,-1),/^<(img |u\+)/.test(tag)?tag:undefined)
  })
}
async function copy(value) {
  try{await navigator.clipboard.writeText(value);toast('Скопировано')}
  catch{toast('Буфер обмена недоступен')}
}
$('id').onclick=()=>copy(String(current.id))
$('copyPreview').onclick=()=>copy($('translation').value)
document.querySelectorAll('[data-copy]').forEach(b=>b.onclick=()=>copy(current[b.dataset.copy]))
document.addEventListener('keydown',e=>{
  if ($('modal').open || !data) return
  const key=e.code
  if(e.ctrlKey && key==='KeyS'){e.preventDefault();if(current&&!termMode&&!catalogMode)write();return}
  if(!termMode && !catalogMode && e.altKey && ['ArrowDown','ArrowUp'].includes(key)){
    e.preventDefault(); $(key==='ArrowDown'?'next':'prev').click()
  }
  if(e.ctrlKey && !e.altKey && e.target===$('translation')){
    const tag=key==='Space' && e.shiftKey ? 'nbsp' : ({KeyB:'b',KeyI:'i'})[key]
    if(tag){e.preventDefault();insert(tag)}
  }
  if(e.key==='/' && !e.target.matches('input,textarea,select')){
    e.preventDefault()
    $('translations').classList.remove('opened')
    $('items').classList.remove('opened')
    $(termMode?'termQuery':catalogMode?'itemQuery':'query').focus()
  }
})
async function start() {
  data=await api('data')
  // Servers started before the update cannot save custom argument orders.
  if(data.supportsArgumentOrder) {
    diffParts=(await import('./diff.js')).diffParts
  } else {
    $('diff').parentElement.hidden=true
    toast('Для изменения порядка %k и подсветки отличий перезапусти сервер редактора и обнови страницу.')
  }
  terms=data.terms
  const {stale,...selectable}=statuses
  $('status').innerHTML=options(selectable)
  $('totals').innerHTML=Object.entries(statuses).map(([status,label])=>
    '<button class="'+status+'" data-status="'+status+'"><span class="dot"></span>'+label+' <b></b></button>').join('')
  const saved=new Map(data.rows.map(row=>[row.id,row]))
  const edits=data.rows.filter(r=>r.status!=='unchanged').map(r=>r.id)
  const ids=new Set([...edits,...Object.keys(data.en).map(Number),...Object.keys(data.ru).map(Number),...saved.keys()])
  rows=Array.from(ids,id=>{
    const row={id, en:data.en[id]??'',ru:data.ru[id]??'',saved:saved.get(id),manualPriority:data.manualPriorities?.[id],missing:data.en[id]==null||data.ru[id]==null}
    index(row)
    return row
  })
  translationMatches=indexTranslationMatches(rows,data.allowedMatches)
  $('version').textContent='Сборка '+data.version.split('|')[0]
  catalog=makeCatalog(data,rows)
  viewer=catalogView(catalog,{$,esc,icon,fmt,options,statuses,goRow,goResource,renderFilterBar,priorityBadge})
  updateTaxonomy()
  $('install').disabled=false
  if(!data.catalog?.resourcePaths||!data.keenglish)toast('Для обновления контекста выполни node tools/cli.ts extract.')
  filter()
}
start().catch(error=>{$('list').textContent=error.message;toast(error.message)})
