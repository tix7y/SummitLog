import './style.css';
const tg=window.Telegram?.WebApp; tg?.ready(); tg?.expand(); if(tg){const syncTheme=()=>{document.documentElement.dataset.tgTheme=tg.colorScheme||'light';};syncTheme();tg.onEvent('themeChanged',syncTheme);} if(tg){document.documentElement.style.setProperty('--tg-height', (tg.viewportStableHeight || window.innerHeight)+'px');tg.onEvent('viewportChanged',()=>document.documentElement.style.setProperty('--tg-height',(tg.viewportStableHeight || window.innerHeight)+'px'));}
const app=document.querySelector('#app');
const key='summitlog-v1'+(tg?.initDataUnsafe?.user?.id ? '-'+tg.initDataUnsafe.user.id : ''); let db;
try{db=JSON.parse(localStorage.getItem(key))||{routes:[],focus:null}}catch{db={routes:[],focus:null}}
let page='home', selected=null, modal='', draft=null, notice='';
const uid=()=>crypto.randomUUID?.()||Date.now()+'-'+Math.random();
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let revision=0, cloudReady=false, dirty=false, timer, busy=false, blocked=false;
const save=()=>{localStorage.setItem(key,JSON.stringify(db));dirty=true;localStorage.setItem(key+'-dirty','1');scheduleSync()};
async function request(action,extra={}){const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,initData:tg?.initData,...extra})});if(!r.ok)throw Error(String(r.status));return r.json()}
function scheduleSync(){if(cloudReady&&!blocked){clearTimeout(timer);timer=setTimeout(sync,500)}}
async function sync(){if(!cloudReady||!dirty||busy||blocked)return;busy=true;const snapshot=JSON.stringify(db);try{const result=await request('save',{state:JSON.parse(snapshot),revision});revision=result.revision;if(JSON.stringify(db)===snapshot){dirty=false;localStorage.removeItem(key+'-dirty');localStorage.setItem(key+'-rev',String(revision))}else{localStorage.setItem(key+'-rev',String(revision));scheduleSync()}}catch(e){if(e.message==='409'){blocked=true;alert('Конфликт версий. Локальные данные сохранены; синхронизация остановлена.')} }finally{busy=false;if(dirty&&!blocked&&navigator.onLine)scheduleSync()}}
async function initCloud(){if(!tg?.initData)return;try{const data=await request('load');dirty=localStorage.getItem(key+'-dirty')==='1';const oldRev=Number(localStorage.getItem(key+'-rev')||0);if(dirty&&data.revision!==oldRev){blocked=true;alert('Есть несинхронизированные изменения и новая облачная версия. Локальная копия сохранена.');return}revision=data.revision;if(!dirty&&data.state){db=data.state;localStorage.setItem(key,JSON.stringify(db));render()}else if(!data.state&&db.routes.length){dirty=true;localStorage.setItem(key+'-dirty','1')}localStorage.setItem(key+'-rev',String(revision));cloudReady=true;window.summitEntitlements=data.entitlements;scheduleSync()}catch{}}
window.addEventListener('online',scheduleSync);
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const templates=[['Учёба',['Основа','Практика','Закрепление']],['Физформа',['Подготовка','Регулярность','Результат']],['Накопления',['План','Накопление','Цель']],['Личный проект',['Идея','Первая версия','Запуск']]];
const mountain=(cls='')=>`<svg class="${cls}" viewBox="0 0 400 160" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.2"><path d="M-20 155L76 64 115 98 202 15 258 78 294 49 430 160"/><path d="M-20 166L76 76 115 110 202 29 258 90 294 62 430 172"/><path d="M-20 177L76 89 115 122 202 43 258 102 294 75 430 184"/><path d="M-20 188L76 102 115 134 202 57 258 114 294 88 430 196"/><path d="M-20 199L76 115 115 146 202 71 258 126 294 101 430 208"/><path d="M-20 210L76 128 115 158 202 85 258 138 294 114 430 220"/></g></svg>`;
const all=r=>r.levels.flatMap(l=>l.steps);
const pct=r=>Math.round(all(r).filter(s=>s.done).length/Math.max(1,all(r).length)*100);
function route(){return db.routes.find(r=>r.id===selected)}
function streak(r){let days=[...new Set(r.days||[])].sort();let d=new Date();d.setHours(12,0,0,0);const fmt=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');if(!days.includes(fmt(d)))d.setDate(d.getDate()-1);let n=0;while(days.includes(fmt(d))){n++;d.setDate(d.getDate()-1)}return n}
function go(p,id=null){page=p;selected=id;modal='';notice='';render();window.scrollTo(0,0)}
function btn(label,action,id='',cls=''){return `<button class="${cls}" data-act="${action}" data-id="${esc(id)}">${label}</button>`}
function card(r){return `<button class="route" data-act="open" data-id="${r.id}"><span class="eyebrow">МАРШРУТ · ${r.levels.length} ВЫСОТ</span><strong>${esc(r.name)}</strong><div class="bar"><i style="width:${pct(r)}%"></i></div><small>${pct(r)}% · ${all(r).filter(s=>s.done).length}/${all(r).length} чекпоинтов</small></button>`}
function render(){
let body=''; const r=route();
if(page==='home'){
let f=db.routes.flatMap(r=>all(r).map(s=>({r,s}))).find(x=>x.s.id===db.focus&&!x.s.done);
body=`<div class="eyebrow">ЛИЧНЫЙ НАВИГАТОР</div><h1>Главная</h1><section class="hero">${mountain()}<div class="hero-content"><span class="eyebrow">ФОКУС ДНЯ</span><h2>${f?esc(f.s.name):'Выбери следующий шаг'}</h2>${f? `<p>${esc(f.r.name)}</p>`+btn('Отметить выполненным','done',f.s.id,'light'):btn('Выбрать фокус','focus','','light')}</div></section><div class="heading"><h2>Маршруты</h2>${btn('+ Создать','new','','small')}</div>${db.routes.length?db.routes.map(card).join(''):'<p class="muted">Создай первый маршрут и начни восхождение.</p>'}`;
}else if(page==='new'){
body=`<h1>Новый маршрут</h1><p class="muted">Выбери шаблон или создай свой путь.</p><div class="templates">${templates.map(([n],i)=>btn(esc(n),'template',i)).join('')}</div><form id="create"><label>Название цели<input name="name" required maxlength="70" placeholder="Например, выучить английский"></label><label>Высоты (3–5, по одной на строку)<textarea name="levels" required rows="4" placeholder="Основа&#10;Практика&#10;Результат"></textarea></label><button>Создать маршрут</button><p class="error">${esc(notice)}</p></form>`;
}else if(page==='route'&&r){
body=`<div class="eyebrow">АЗИМУТ · ${pct(r)}% ДО ВЕРШИНЫ</div><h1>${esc(r.name)}</h1><section class="panel"><div class="bar"><i style="width:${pct(r)}%"></i></div><p>Стрик: ${streak(r)} дн. · ${all(r).filter(s=>!s.done).length} шагов осталось</p>${btn('Базовый лагерь','camp',r.id,'small')} ${btn('Карточка','share',r.id,'small')}</section>${r.levels.map((l,i)=>`<section class="level"><div class="eyebrow">ВЫСОТА 0${i+1}</div><h2>${esc(l.name)}</h2>${l.steps.map(s=>`<div class="step"><span>${s.done?'✓':'○'} ${esc(s.name)} <small>· ${esc(s.difficulty)}</small></span><div>${btn(s.done?'Отменить':'Готово','done',s.id,'tiny')} ${!s.done?btn('Фокус','setfocus',s.id,'tiny'):''}</div></div>`).join('')}${btn('+ Чекпоинт / ветка','add',i,'small')}</section>`).join('')}${btn('Удалить маршрут','delete',r.id,'outline')}`;
}else if(page==='focus'){
body=`<h1>Фокус дня</h1><p class="muted">Выбери один чекпоинт.</p>${db.routes.map(r=>`<section class="panel"><h2>${esc(r.name)}</h2>${all(r).filter(s=>!s.done).map(s=>btn(esc(s.name),'setfocus',s.id,'outline')).join('')}</section>`).join('')||btn('Создать маршрут','new')}`;
}else if(page==='shop'){
body=`<h1>Цифровые паки</h1><p class="muted">Покупки доступны внутри Telegram после подключения облака.</p><section class="panel"><h2>Монохромный пак</h2><p>50 Stars</p>${btn('Купить','buy','mono_pack')}</section><section class="panel"><h2>Сезонный маршрут</h2><p>100 Stars</p>${btn('Купить','buy','season_route')}</section><p>${window.summitEntitlements?.length?'Куплено: '+esc(window.summitEntitlements.join(', ')):''}</p>`;
}else if(page==='community'){
body=`<h1>Маршруты сообщества</h1><p class="muted">Готовые маршруты для копирования. Общая лента и рейтинги потребуют подключения сервера.</p>${templates.map(([n],i)=>btn('Копировать: '+esc(n),'copy',i,'outline')).join('')}`;
}else body=btn('На главную','home');
app.innerHTML=`<header><img src="/logo.svg" alt=""><b>SummitLog</b></header><main>${body}</main><nav>${[['home','⌂','Главная'],['new','＋','Создать'],['community','◇','Маршруты'],['shop','☆','Паки']].map(([p,ic,t])=>`<button data-act="${p}" class="${page===p?'active':''}"><span>${ic}</span>${t}</button>`).join('')}</nav>${modal?modal:''}`;
}
function addRoute(name,names){let r={id:uid(),name,levels:names.map(n=>({name:n,steps:[{id:uid(),name:n,done:false,difficulty:'Средняя'}]})),days:[]};db.routes.push(r);save();go('route',r.id)}
function findStep(id){for(const r of db.routes){const s=all(r).find(s=>s.id===id);if(s)return {r,s}}}
function dialog(html){modal=`<div class="overlay"><div class="dialog">${html}${btn('Закрыть','close','','outline')}</div></div>`;render()}
app.addEventListener('submit',e=>{e.preventDefault();let f=new FormData(e.target);if(e.target.id==='create'){let levels=String(f.get('levels')).split('\n').map(x=>x.trim()).filter(Boolean);if(levels.length<3||levels.length>5){notice='Укажи от 3 до 5 высот.';app.querySelector('.error').textContent=notice;return}addRoute(String(f.get('name')).trim(),levels)}else if(e.target.id==='stepform'){let r=route();r.levels[Number(f.get('level'))].steps.push({id:uid(),name:String(f.get('name')).trim(),difficulty:f.get('difficulty'),done:false});save();modal='';render()}});
app.addEventListener('click',async e=>{let b=e.target.closest('[data-act]');if(!b)return;let a=b.dataset.act,id=b.dataset.id;
if(['home','new','community','focus','shop'].includes(a))return go(a);
if(a==='buy'){if(!cloudReady||!tg?.openInvoice)return alert('Нужен подключённый Telegram и облако.');try{const {link}=await request('invoice',{sku:id});tg.openInvoice(link,async status=>{if(status==='paid'){await initCloud();alert('Платёж обрабатывается сервером. Обнови приложение для проверки доступа.')}})}catch{alert('Не удалось открыть счёт или пак уже куплен.')}return}
if(a==='open')return go('route',id);
if(a==='close'){modal='';return render()}
if(a==='template'){let [n,ls]=templates[Number(id)];app.querySelector('[name=name]').value=n;app.querySelector('[name=levels]').value=ls.join('\n');return}
if(a==='copy'){let [n,ls]=templates[Number(id)];return addRoute(n,ls)}
if(a==='setfocus'){db.focus=id;save();return go('home')}
if(a==='done'){let x=findStep(id);if(!x)return;x.s.done=!x.s.done;if(x.s.done){x.s.date=today();x.r.days=[...new Set([...(x.r.days||[]),today()])];if(db.focus===id)db.focus=null}else{let day=x.s.date;delete x.s.date;if(!all(x.r).some(s=>s.done&&s.date===day))x.r.days=(x.r.days||[]).filter(d=>d!==day)}save();return render()}
if(a==='add')return dialog(`<h2>Новый чекпоинт</h2><form id="stepform"><input type="hidden" name="level" value="${Number(id)}"><label>Название<input required name="name" maxlength="70"></label><label>Сложность<select name="difficulty"><option>Лёгкая</option><option selected>Средняя</option><option>Сложная</option></select></label><button>Добавить</button></form>`);
if(a==='camp'){let r=route();if(r.camp===today())return dialog('<p>Базовый лагерь уже отмечен сегодня.</p>');r.camp=today();r.days=[...new Set([...(r.days||[]),today()])];save();return dialog('<h2>Базовый лагерь</h2><p>Сегодня отмечен день отдыха. Стрик сохранён.</p>')}
if(a==='delete')return dialog(`<h2>Удалить маршрут?</h2><p>Это действие необратимо.</p>${btn('Да, удалить','confirmdelete',id)}`);
if(a==='confirmdelete'){let r=route();if(all(r).some(s=>s.id===db.focus))db.focus=null;db.routes=db.routes.filter(r=>r.id!==id);save();return go('home')}
if(a==='share'){let r=route();dialog(`<h2>Карточка прогресса</h2><canvas id="preview" width="1080" height="1350"></canvas>${btn('Сохранить PNG','download',r.id)}`);drawCard(r,document.querySelector('#preview'));return}
if(a==='download'){let c=document.querySelector('#preview');let link=document.createElement('a');link.download='summitlog.png';link.href=c.toDataURL();link.click();return}
});
function drawCard(r,c){
const ctx=c.getContext('2d');ctx.fillStyle='#f3f3f1';ctx.fillRect(0,0,1080,1350);ctx.fillStyle='#111';ctx.font='bold 62px sans-serif';ctx.fillText('SummitLog',70,100);ctx.font='bold 48px sans-serif';ctx.fillText(r.name.slice(0,32),70,210);
for(let i=0;i<3;i++){ctx.fillStyle=i===1?'#333':'#111';ctx.fillRect(70+i*320,300,300,620);ctx.strokeStyle='#f3f3f1';ctx.lineWidth=5;for(let j=0;j<5;j++){ctx.beginPath();ctx.moveTo(85+i*320,820+j*15);ctx.lineTo(210+i*320,480+j*20);ctx.lineTo(355+i*320,820+j*15);ctx.stroke()}}
ctx.fillStyle='#111';ctx.font='bold 80px sans-serif';ctx.fillText(pct(r)+'%',70,1080);ctx.font='36px sans-serif';ctx.fillText('Высота · '+r.levels.filter(l=>l.steps.every(s=>s.done)).length+'/'+r.levels.length,70,1160);
}
render();
initCloud();
