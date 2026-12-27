const api = (path, method = 'GET', body) => fetch(process.env.SUPABASE_URL + '/rest/v1/' + path, {
  method,
  headers: {
    apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: 'Bearer ' + process.env.SUPABASE_SERVICE_ROLE_KEY,
    'Content-Type': 'application/json',
    Prefer: 'return=representation'
  },
  body: body === undefined ? undefined : JSON.stringify(body)
});
const telegram = async (method, body) => {
  const token = process.env.BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN;
  const response = await fetch('https://api.telegram.org/bot' + token + '/' + method, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const result = await response.json();
  if (!result.ok) throw new Error(result.description || 'Telegram API error');
  return result.result;
};
const localParts = (date, offset) => {
  const local = new Date(date.getTime() + offset * 60000);
  return {
    date: local.toISOString().slice(0, 10),
    time: local.toISOString().slice(11, 16)
  };
};
function nextStep(state) {
  for (const route of (state?.routes || []).filter(item => !item.archived)) {
    for (const level of route.levels || []) {
      const step = (level.steps || []).find(item => !item.done);
      if (step) return { route, level, step };
    }
  }
  return null;
}
function activeToday(state, day, offset) {
  const done = (state?.routes || []).some(route =>
    (route.levels || []).some(level => (level.steps || []).some(step => step.done && step.date === day))
  );
  const focus = (state?.focusLogs || []).some(log => { const at = new Date(log.at || '').getTime(); return Number.isFinite(at) && new Date(at + offset * 60000).toISOString().slice(0, 10) === day; });
  return done || focus;
}
export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).end();
  const auth = String(req.headers.authorization || '');
  if (!process.env.CRON_SECRET || auth !== 'Bearer ' + process.env.CRON_SECRET) return res.status(401).json({ error: 'unauthorized' });
  try {
    const settingsResponse = await api('summit_reminders?reminders_enabled=eq.true&select=*');
    if (!settingsResponse.ok) throw new Error('Could not load reminder settings');
    const settings = await settingsResponse.json();
    const now = new Date();
    let sent = 0, skipped = 0;
    for (const setting of settings) {
      const local = localParts(now, Number(setting.timezone_offset) || 0);
      if (local.time.slice(0, 2) !== String(setting.reminder_time).slice(0, 2) || setting.last_sent_date === local.date) { skipped++; continue; }
      const profileResponse = await api('summit_profiles?telegram_id=eq.' + encodeURIComponent(setting.telegram_id) + '&select=state');
      if (!profileResponse.ok) throw new Error('Could not load user profile');
      const profiles = await profileResponse.json();
      const state = profiles[0]?.state;
      if (!state || activeToday(state, local.date, Number(setting.timezone_offset) || 0)) { skipped++; continue; }
      const target = nextStep(state);
      if (!target) { skipped++; continue; }
      const streak = (state.routes || []).reduce((best, route) => Math.max(best, (route.days || []).length), 0);
      const webapp = process.env.WEBAPP_URL || 'https://summitlog-one.vercel.app';
      const text = `Стрик ещё жив. До следующей высоты остался 1 шаг: «${String(target.step.name).slice(0, 70)}» (${String(target.route.name).slice(0, 50)}).`;
      await telegram('sendMessage', {
        chat_id: setting.telegram_id,
        text,
        reply_markup: { inline_keyboard: [
          [{ text: '✓ Отметить шаг', callback_data: 'r:' + target.step.id }],
          [{ text: 'Открыть SummitLog', web_app: { url: webapp } }]
        ] }
      });
      await api('summit_reminders?telegram_id=eq.' + encodeURIComponent(setting.telegram_id), 'PATCH', { last_sent_date: local.date, updated_at: new Date().toISOString() });
      sent++;
    }
    return res.status(200).json({ ok: true, sent, skipped });
  } catch (error) {
    return res.status(503).json({ error: 'reminder job failed' });
  }
}
