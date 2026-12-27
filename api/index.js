import crypto from 'node:crypto';
const catalog={mono_pack:50,season_route:100};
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
 const m=b.message;const cmd=m.text.trim().split(/\\s+/)[0].split('@')[0].toLowerCase();
 const url=process.env.WEBAPP_URL||'https://summitlog-one.vercel.app/';
 const texts={
 '/start':'<b>Добро пожаловать в SummitLog!</b>\\n\\nПревращай цели в маршруты, разбивай их на высоты и отслеживай прогресс. Фокус дня, стрики и виджеты помогут держать курс.',
 '/help':'<b>Как пользоваться SummitLog</b>\\n\\n1. <b>Выбери цель.</b> Создай маршрут к своему результату.\\n\\n2. <b>Разбей маршрут на высоты:</b> Основа → Практика → Результат.\\n\\n3. <b>Отмечай чекпоинты и фокус дня.</b> Следи за стриками и прогрессом в виджетах.',
 '/widgets':'<b>Виджеты SummitLog</b>\\n\\nМонохромные виджеты-триптихи объединяют три карточки в одну композицию и визуально отражают прогресс.\\n\\nОблачная синхронизация и оплата через Telegram Stars пока в разработке.'
 };
 if(Object.hasOwn(texts,cmd)){
 const body={chat_id:m.chat.id,text:texts[cmd],parse_mode:'HTML'};
 if(cmd==='/start'&&m.chat.type==='private')body.reply_markup={inline_keyboard:[[{text:'Открыть SummitLog',web_app:{url}}]]};
 await bot('sendMessage',body);
 }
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
 const link=await bot('createInvoiceLink',{title:b.sku==='mono_pack'?'Монохромный пак':'Сезонный маршрут',description:'Цифровой контент SummitLog',payload:'sl:'+o.id,currency:'XTR',prices:[{label:b.sku,amount:o.amount}]});
 return res.json({link});
 }
 return res.status(400).end();
 }catch{return res.status(503).json({error:'service unavailable'});}
}