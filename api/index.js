import crypto from 'node:crypto';
const catalog={mono_pack:50,season_route:100,peak_3d:50};
const eq=(a,b)=>{const x=Buffer.from(a||''),y=Buffer.from(b||'');return x.length===y.length&&crypto.timingSafeEqual(x,y)};
function userFrom(raw){
 const p=new URLSearchParams(raw);const hash=p.get('hash');p.delete('hash');
 const data=[...p.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+'='+v).join('\n');
 const secret=crypto.createHmac('sha256','WebAppData').update(process.env.BOT_TOKEN).digest();
 const expected=crypto.createHmac('sha256',secret).update(data).digest('hex');
 const age=Date.now()/1000-Number(p.get('auth_date'));
 if(!hash||!eq(hash,expected)||!Number.isFinite(age)||age< -30||age>86400)throw Error('unauthorized');
 const u=JSON.parse(p.get('user')||'{}');if(!Number.isSafeInteger(u.id))throw Error('unauthorized');return u;
}
async function db(path,method='GET',body,prefer='return=representation'){
 const r=await fetch(process.env.SUPABASE_URL+'/rest/v1/'+path,{method,headers:{apikey:process.env.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+process.env.SUPABASE_SERVICE_ROLE_KEY,'Content-Type':'application/json',Prefer:prefer},body:body===undefined?undefined:JSON.stringify(body)});
 if(!r.ok)throw Error('database');const t=await r.text();return t?JSON.parse(t):null;
}

const widgetCooldown=new Map();
const escXml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
function progressState(state){
 const routes=Array.isArray(state?.routes)?state.routes:[];
 const focused=routes.find(r=>(r.levels||[]).some(l=>(l.steps||[]).some(step=>step.id===state?.focus)));
 const route=focused||routes[routes.length-1]||{name:'Мой маршрут',levels:[{name:'Основа',steps:[]},{name:'Практика',steps:[]},{name:'Результат',steps:[] }],days:[]};
 const levels=(route.levels||[]).slice(0,3);
 while(levels.length<3)levels.push({name:['Основа','Практика','Результат'][levels.length],steps:[]});
 const done=levels.reduce((n,l)=>n+(l.steps||[]).filter(s=>s.done).length,0);
 const total=levels.reduce((n,l)=>n+(l.steps||[]).length,0);
 const complete=levels.filter(l=>(l.steps||[]).length>0&&(l.steps||[]).every(s=>s.done)).length;
 const days=[...new Set(route.days||[])].sort().reverse();
 let streak=0;const d=new Date();d.setHours(12,0,0,0);
 const fmt=x=>[x.getFullYear(),String(x.getMonth()+1).padStart(2,'0'),String(x.getDate()).padStart(2,'0')].join('-');
 if(!days.includes(fmt(d)))d.setDate(d.getDate()-1);
 while(days.includes(fmt(d))){streak++;d.setDate(d.getDate()-1)}
 const current=levels.find(l=>(l.steps||[]).some(s=>!s.done))||levels[2];
 return {route,levels,done,total,pct:total?Math.round(done/total*100):0,complete,streak,days,current};
}
function widgetSvg(state,kind){
 const p=progressState(state),title=escXml(p.route.name||'Мой маршрут');
 const bg='#f4f4f1',ink='#151515',muted='#777';
 let body='';
 if(kind==='streak'){
  const bars=Array.from({length:14},(_,i)=>{const day=new Date();day.setDate(day.getDate()-(13-i));const key=[day.getFullYear(),String(day.getMonth()+1).padStart(2,'0'),String(day.getDate()).padStart(2,'0')].join('-');return p.days.includes(key)?1:0});
  body=`<text x="72" y="420" font-size="34" fill="${muted}">АКТИВНОСТЬ · 14 ДНЕЙ</text><path d="M72 600 ${bars.map((v,i)=>`L${72+i*70} ${v?500:580}`).join(' ')}" fill="none" stroke="${ink}" stroke-width="8" stroke-linecap="round"/><text x="72" y="760" font-size="120" font-weight="700" fill="${ink}">${p.streak}</text><text x="75" y="820" font-size="36" fill="${muted}">дней подряд</text><text x="72" y="1010" font-size="42" fill="${ink}">${p.pct}% маршрута</text>`;
 }else if(kind==='height'){
  const l=p.current,steps=l.steps||[],n=steps.filter(s=>s.done).length;
  body=`<text x="72" y="430" font-size="34" fill="${muted}">ТЕКУЩАЯ ВЫСОТА</text><text x="72" y="550" font-size="64" font-weight="700" fill="${ink}">${escXml(l.name)}</text><text x="72" y="690" font-size="52" fill="${ink}">${n}/${steps.length} чекпоинтов</text><rect x="72" y="760" width="936" height="18" rx="9" fill="#d8d8d4"/><rect x="72" y="760" width="${936*(steps.length?n/steps.length:0)}" height="18" rx="9" fill="${ink}"/><text x="72" y="930" font-size="38" fill="${muted}">${steps.filter(s=>!s.done).length} шагов осталось</text>`;
 }else{
  body=p.levels.map((l,i)=>{const steps=l.steps||[],n=steps.filter(s=>s.done).length,ratio=steps.length?n/steps.length:0,x=72+i*320;return `<rect x="${x}" y="410" width="280" height="420" rx="20" fill="${ratio===1&&steps.length?'#222':'#e2e2de'}"/><path d="M${x+30} 760 L${x+140} ${620-90*ratio} L${x+250} 760" fill="none" stroke="${ratio>0?'#fff':'#888'}" stroke-width="8"/><text x="${x+24}" y="890" font-size="28" fill="${ink}">${escXml(l.name).slice(0,14)}</text><text x="${x+24}" y="940" font-size="30" font-weight="700" fill="${ink}">${n}/${steps.length}</text>`}).join('')+`<text x="72" y="1080" font-size="72" font-weight="700" fill="${ink}">${p.pct}%</text><text x="390" y="1080" font-size="38" fill="${muted}">Высоты ${p.complete}/3</text>`;
 }
 return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350"><rect width="1080" height="1350" fill="${bg}"/><text x="72" y="120" font-family="Arial,sans-serif" font-size="44" font-weight="700" fill="${ink}">SUMMITLOG</text><text x="72" y="250" font-family="Arial,sans-serif" font-size="58" font-weight="700" fill="${ink}">${title.slice(0,25)}</text><text x="72" y="320" font-family="Arial,sans-serif" font-size="30" fill="${muted}">${kind==='streak'?'СТРИК ДНЯ':kind==='height'?'ИТОГ ВЫСОТЫ':'ТРИПТИХ МАРШРУТА'}</text><g font-family="Arial,sans-serif">${body}</g><text x="72" y="1260" font-family="Arial,sans-serif" font-size="26" fill="${muted}">МОЙ МАРШРУТ · SUMMITLOG</text></svg>`;
}
async function sendWidgetPhoto(method,fields,svg){
 const sharp=(await import('sharp')).default;
 const png=await sharp(Buffer.from(svg)).png().toBuffer();
 const form=new FormData();
 for(const [k,v] of Object.entries(fields))form.append(k,typeof v==='string'?v:JSON.stringify(v));
 form.append('photo',new Blob([png],{type:'image/png'}),'summitlog-widget.png');
 const r=await fetch('https://api.telegram.org/bot'+process.env.BOT_TOKEN+'/'+method,{method:'POST',body:form});
 const j=await r.json();if(!j.ok)throw Error(j.description||'telegram photo error');return j.result;
}
async function profileState(telegramId){
 const rows=await db('summit_profiles?telegram_id=eq.'+encodeURIComponent(String(telegramId)));
 return rows[0]?.state||{routes:[],focus:null};
}
function widgetKeyboard(kind,userId){
 const label=(k,t)=>({text:(kind===k?'• ':'')+t,callback_data:'w:'+k+':'+userId});
 return {inline_keyboard:[
  [label('triptych','Триптих'),label('streak','Стрик дня')],
  [label('height','Итог высоты')],
  [{text:'↻ Обновить',callback_data:'w:refresh:'+kind+':'+userId}]
 ]};
}
async function showWidget(chatId,userId,kind,messageId){
 const state=await profileState(userId),svg=widgetSvg(state,kind);
 const p=progressState(state);
 const caption=`<b>SummitLog · ${kind==='streak'?'Стрик дня':kind==='height'?'Итог высоты':'Триптих'}</b>\\n${p.pct}% маршрута · высоты ${p.complete}/3 · стрик ${p.streak} дн.\\n\\nВыбирай формат кнопками — приложение открывать не нужно.`;
 if(messageId)return sendWidgetPhoto('editMessageMedia',{chat_id:chatId,message_id:messageId,media:{type:'photo',media:'attach://photo',caption,parse_mode:'HTML'},reply_markup:widgetKeyboard(kind,userId)},svg);
 return sendWidgetPhoto('sendPhoto',{chat_id:chatId,caption,parse_mode:'HTML',reply_markup:widgetKeyboard(kind)},svg);
}

async function bot(method,body){
 const r=await fetch('https://api.telegram.org/bot'+process.env.BOT_TOKEN+'/'+method,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const j=await r.json();if(!j.ok)throw Error('telegram');return j.result;
}
export default async function handler(req,res){
 if(req.method!=='POST')return res.status(405).end();
 const b=req.body||{};
 try{
 if(b.update_id!==undefined){
 if(!process.env.TELEGRAM_WEBHOOK_SECRET||!eq(req.headers['x-telegram-bot-api-secret-token'],process.env.TELEGRAM_WEBHOOK_SECRET))return res.status(403).end();
 if(b.message?.text){
 const m=b.message;const cmd=m.text.trim().split(/\s+/)[0].split('@')[0].toLowerCase();
 const url=process.env.WEBAPP_URL||'https://summitlog-one.vercel.app/';
 const texts={
 '/start':'<b>Добро пожаловать в SummitLog!</b>\n\nПревращай цели в маршруты, разбивай их на высоты и отслеживай прогресс. Фокус дня, стрики и виджеты помогут держать курс.',
 '/help':'<b>Как пользоваться SummitLog</b>\n\n1. <b>Выбери цель.</b> Создай маршрут к своему результату.\n\n2. <b>Разбей маршрут на высоты:</b> Основа → Практика → Результат.\n\n3. <b>Отмечай чекпоинты и фокус дня.</b> Следи за стриками и прогрессом в виджетах.',
 '/widgets':'<b>Виджеты SummitLog</b>\n\nМонохромные виджеты-триптихи объединяют три карточки в одну композицию и визуально отражают прогресс.\n\nОблачная синхронизация и оплата через Telegram Stars пока в разработке.'
 };
 if(cmd==='/remind'){
  const match=m.text.trim().match(/^\\/remind(?:@\\w+)?\\s+([01]\\d|2[0-3]):([0-5]\\d)$/);
  if(!match){await bot('sendMessage',{chat_id:m.chat.id,text:'Формат: /remind 21:00'});}
  else{
   const time=match[1]+':'+match[2];
   let rows=await db('summit_reminders?telegram_id=eq.'+m.from.id,'PATCH',{reminder_time:time,reminders_enabled:true,last_sent_date:null,updated_at:new Date().toISOString()});
   if(!rows?.length)await db('summit_reminders','POST',{telegram_id:m.from.id,reminder_time:time,reminders_enabled:true});
   await bot('sendMessage',{chat_id:m.chat.id,text:'Напоминание включено на '+time+' по времени устройства. Чтобы отключить: /mute'});
  }
 }else if(cmd==='/mute'){
  let rows=await db('summit_reminders?telegram_id=eq.'+m.from.id,'PATCH',{reminders_enabled:false,updated_at:new Date().toISOString()});
  if(!rows?.length)await db('summit_reminders','POST',{telegram_id:m.from.id,reminders_enabled:false});
  await bot('sendMessage',{chat_id:m.chat.id,text:'Вечерние напоминания поставлены на паузу. Вернуть: /remind 21:00'});
 }else if(cmd==='/stats'){
  const state=await profileState(m.from.id),p=progressState(state);
  const active=(state.routes||[]).filter(r=>!r.archived&&!((r.levels||[]).flatMap(l=>l.steps||[]).length&&(r.levels||[]).flatMap(l=>l.steps||[]).every(x=>x.done))).length;
  const week=Date.now()-7*86400000;
  const focus=Math.round((state.focusLogs||[]).filter(x=>new Date(x.at).getTime()>=week).reduce((n,x)=>n+(Number(x.seconds)||0),0)/60);
  await bot('sendMessage',{chat_id:m.chat.id,text:'<b>SummitLog · Сводка</b>\\nАктивные маршруты: '+active+'\\nПрогресс: '+p.pct+'%\\nСтрик: '+p.streak+' дн.\\nФокус за 7 дней: '+focus+' мин.',parse_mode:'HTML',reply_markup:{inline_keyboard:[[{text:'Открыть SummitLog',web_app:{url}}]]}});
 }else if(cmd==='/widgets'){
  const last=widgetCooldown.get(String(m.from.id))||0;
  if(Date.now()-last<10000){await bot('sendMessage',{chat_id:m.chat.id,text:'Подожди несколько секунд перед обновлением карточки.'});}
  else{widgetCooldown.set(String(m.from.id),Date.now());await showWidget(m.chat.id,m.from.id,'triptych');}
 }else if(Object.hasOwn(texts,cmd)){
 const body={chat_id:m.chat.id,text:texts[cmd],parse_mode:'HTML'};
 if(cmd==='/start'&&m.chat.type==='private')body.reply_markup={inline_keyboard:[[{text:'Открыть SummitLog',web_app:{url}}]]};
 await bot('sendMessage',body);
 }
 }

 if(b.callback_query){
  const q=b.callback_query, data=String(q.data||'');
  if(data.startsWith('w:')){
   const parts=data.split(':'),action=parts[1],kind=action==='refresh'?parts[2]:action,owner=action==='refresh'?parts[3]:parts[2];
   try{
    if(String(owner)!==String(q.from.id)){await bot('answerCallbackQuery',{callback_query_id:q.id,text:'Эта карточка принадлежит другому пользователю.',show_alert:true});}
    else{
     const last=widgetCooldown.get(String(q.from.id))||0;
     if(Date.now()-last<10000)await bot('answerCallbackQuery',{callback_query_id:q.id,text:'Подожди 10 секунд перед следующим обновлением.'});
     else{
      widgetCooldown.set(String(q.from.id),Date.now());
      await bot('answerCallbackQuery',{callback_query_id:q.id});
      await showWidget(q.message.chat.id,q.from.id,['triptych','streak','height'].includes(kind)?kind:'triptych',q.message.message_id);
     }
    }
   }catch{try{await bot('answerCallbackQuery',{callback_query_id:q.id,text:'Не удалось обновить карточку.',show_alert:true})}catch{}}
  }else if(data.startsWith('r:')){
   try{
    const stepId=data.slice(2),rows=await db('summit_profiles?telegram_id=eq.'+q.from.id);
    const profile=rows[0],state=profile?.state;
    let selected=null,ownerRoute=null;
    for(const route of state?.routes||[])for(const level of route.levels||[])for(const step of level.steps||[])if(step.id===stepId){selected=step;ownerRoute=route;}
    if(!selected||selected.done){await bot('answerCallbackQuery',{callback_query_id:q.id,text:selected?'Шаг уже закрыт':'Чекпоинт не найден'});}
    else{
     const day=new Date().toISOString().slice(0,10);
     selected.done=true;selected.date=day;ownerRoute.days=[...new Set([...(ownerRoute.days||[]),day])];
     const updated=await db('summit_profiles?telegram_id=eq.'+q.from.id+'&revision=eq.'+profile.revision,'PATCH',{state,revision:Number(profile.revision)+1,updated_at:new Date().toISOString()});
     if(!updated?.length)await bot('answerCallbackQuery',{callback_query_id:q.id,text:'Данные изменились. Открой приложение и повтори.'});
     else{await bot('answerCallbackQuery',{callback_query_id:q.id,text:'Чекпоинт закрыт'});await bot('sendMessage',{chat_id:q.message.chat.id,text:'✓ Чекпоинт «'+String(selected.name).slice(0,70)+'» закрыт. Высота зафиксирована.'});}
    }
   }catch{await bot('answerCallbackQuery',{callback_query_id:q.id,text:'Не удалось закрыть шаг. Открой приложение.',show_alert:true});}
  }else await bot('answerCallbackQuery',{callback_query_id:q.id});
  return res.status(200).json({ok:true});
 }

 if(b.pre_checkout_query){
 const q=b.pre_checkout_query;let o=null;
 if(/^sl:[0-9a-f-]{36}$/.test(q.invoice_payload))o=(await db('summit_orders?id=eq.'+q.invoice_payload.slice(3)))[0];
 const ok=!!o&&o.status==='pending'&&String(o.telegram_id)===String(q.from.id)&&q.currency==='XTR'&&q.total_amount===o.amount;
 await bot('answerPreCheckoutQuery',{pre_checkout_query_id:q.id,ok,...(!ok?{error_message:'Заказ недоступен'}:{})});
 }else if(b.message?.successful_payment){
 const m=b.message,p=m.successful_payment;
 if(p.currency==='XTR'&&/^sl:[0-9a-f-]{36}$/.test(p.invoice_payload)){
 const ok=await db('rpc/summit_pay','POST',{p_order:p.invoice_payload.slice(3),p_user:m.from.id,p_amount:p.total_amount,p_charge:p.telegram_payment_charge_id});
 if(!ok)throw Error('payment');
 }
 }return res.status(200).json({ok:true});
 }
 let u;try{u=userFrom(b.initData||'')}catch{return res.status(401).json({error:'Telegram session required'})}
 const id=String(u.id);
 if(b.action==='load'){
 const rows=await db('summit_profiles?telegram_id=eq.'+id);
 const ent=await db('summit_entitlements?telegram_id=eq.'+id);
 return res.json({user:{id:u.id,first_name:u.first_name},state:rows[0]?.state??null,revision:rows[0]?.revision??0,entitlements:ent.map(x=>x.sku)});
 }
 if(b.action==='timezone'){
 const offset=Number(b.timezoneOffset);
 if(!Number.isInteger(offset)||offset< -720||offset>840)return res.status(400).json({error:'invalid timezone'});
 let rows=await db('summit_reminders?telegram_id=eq.'+id,'PATCH',{timezone_offset:offset,updated_at:new Date().toISOString()});
 if(!rows?.length)rows=await db('summit_reminders','POST',{telegram_id:id,timezone_offset:offset});
 return res.json({ok:true});
 }
 if(b.action==='save'){
 if(!b.state||!Array.isArray(b.state.routes)||JSON.stringify(b.state).length>500000||!Number.isSafeInteger(b.revision))return res.status(400).json({error:'invalid'});
 let rows;
 if(b.revision===0){rows=await db('summit_profiles?on_conflict=telegram_id','POST',{telegram_id:id,state:b.state,revision:1},'resolution=ignore-duplicates,return=representation');}
 else{rows=await db('summit_profiles?telegram_id=eq.'+id+'&revision=eq.'+b.revision,'PATCH',{state:b.state,revision:b.revision+1,updated_at:new Date().toISOString()});}
 if(!rows?.length)return res.status(409).json({error:'conflict'});
 return res.json({revision:rows[0].revision});
 }
 if(b.action==='invoice'){
 if(!Object.hasOwn(catalog,b.sku))return res.status(400).end();
 const ent=await db('summit_entitlements?telegram_id=eq.'+id+'&sku=eq.'+b.sku);
 if(ent.length)return res.status(409).json({error:'already owned'});
 const [o]=await db('summit_orders','POST',{telegram_id:id,sku:b.sku,amount:catalog[b.sku]});
 const link=await bot('createInvoiceLink',{title:b.sku==='mono_pack'?'Монохромный пак':b.sku==='peak_3d'?'05 · 3D PEAK':'Сезонный маршрут',description:b.sku==='peak_3d'?'Пак «Ночное восхождение» для SummitLog':'Цифровой контент SummitLog',payload:'sl:'+o.id,currency:'XTR',prices:[{label:b.sku,amount:o.amount}]});
 return res.json({link});
 }
 return res.status(400).end();
 }catch{return res.status(503).json({error:'service unavailable'});}
}