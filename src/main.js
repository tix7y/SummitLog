import './style.css';
import { createStore, allSteps, progress, selectDashboard, formatDuration, streakFor } from './core/store.js';
import { setupTelegram } from './core/telegram.js';
import { mountWave } from './core/wave.js';
import { renderProgressCard, exportPng } from './core/export.js';
import { checkpointFeedback, timerFeedback, tabFeedback, routeCompleteFeedback, startAmbientWind } from './core/feedback.js';
import { mountPeakScene } from './core/peak.js';

const telegram = setupTelegram();
const tg = telegram.tg;
const store = createStore(tg);
const app = document.querySelector('#app');
const uid = () => crypto.randomUUID?.() || Date.now() + '-' + Math.random();
const today = () => {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
};
const templates = [
  ['Учёба', ['Основа', 'Практика', 'Закрепление']],
  ['Физическая форма', ['Подготовка', 'Регулярность', 'Результат']],
  ['Накопления', ['План', 'Накопление', 'Цель']],
  ['Личный проект', ['Идея', 'Первая версия', 'Запуск']]
];
let page = 'home';
let selectedRoute = null;
let modal = '';
let cardState = 'idle';
let cardRouteId = null;
let waveCleanup = null;
let peakCleanup = null;
let peakPreviewCleanup = null;
let windCleanup = null;
let audioUnlocked = false;
let toastTimer;
let notice = '';
let preset = 25;
let timerInterval;
let lastTick = 0;
let selectedHeatDay = null;
let routeFilter = 'active';

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const routeById = id => store.state.routes.find(route => route.id === id);
const route = () => routeById(selectedRoute);
const dashboard = () => selectDashboard(store.state);
const timerData = () => store.state.focusTimer || null;
const timerRemaining = timer => {
  if (!timer) return 0;
  if (!timer.running) return Math.max(0, Number(timer.remainingMs) || 0);
  const endTime = Number(timer.targetEndTime) || (Number(timer.startedAt) + Number(timer.remainingMs));
  return Math.max(0, endTime - Date.now());
};
const fmtClock = ms => {
  const seconds = Math.ceil(ms / 1000);
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
};
const btn = (label, action, id = '', cls = '') => `<button type="button" class="${cls}" data-act="${action}" data-id="${esc(id)}">${label}</button>`;
const mountain = () => `<svg class="contour" viewBox="0 0 600 240" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1"><path d="M-30 220 110 72 175 132 300 18 378 102 435 58 630 232"/><path d="M-30 235 110 88 175 148 300 34 378 118 435 74 630 247"/><path d="M-30 250 110 104 175 164 300 50 378 134 435 90 630 262"/><path d="M-30 265 110 120 175 180 300 66 378 150 435 106 630 277"/><path d="M-30 280 110 136 175 196 300 82 378 166 435 122 630 292"/></g></svg>`;

function notify(message) {
  const node = document.querySelector('#toast');
  if (!node) return;
  node.textContent = message;
  node.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('show'), 2600);
}
function setPage(next, id = null) {
  if (page !== next) tabFeedback();
  if (waveCleanup) { waveCleanup(); waveCleanup = null; }
  page = next;
  selectedRoute = id;
  modal = '';
  notice = '';
  render();
  window.scrollTo({ top: 0, behavior: 'instant' });
  if (page === 'home') telegram.hideBack?.();
  else telegram.back(() => setPage('home'));
  if (page === 'new') {
    telegram.main('Создать маршрут', () => document.querySelector('#create-form')?.requestSubmit());
  } else telegram.hideMain();
}
function render() {
  if (peakCleanup) { peakCleanup(); peakCleanup = null; }
  if (peakPreviewCleanup) { peakPreviewCleanup(); peakPreviewCleanup = null; }
  document.documentElement.classList.toggle('theme-dark', store.state.theme === 'dark');
  const data = dashboard();
  const currentRoute = route();
  let content = '';
  if (page === 'home') content = homeScreen(data);
  else if (page === 'new') content = createScreen();
  else if (page === 'routes') content = routesScreen();
  else if (page === 'route' && currentRoute) content = routeScreen(currentRoute);
  else if (page === 'packs') content = packsScreen();
  else content = homeScreen(data);

  app.innerHTML = `
    <header class="topbar">
      <img class="brand-mark" src="/logo.svg?v=20261227-compass-3" alt="SummitLog — компас и горы"><div class="brand-name">SummitLog</div>
      <button class="sync-state" data-act="sync-info" title="Нажми для статуса синхронизации"><i></i>${store.cloudReady ? 'SYNC' : 'LOCAL'}</button>
    </header>
    <main class="screen" key="${page}">${content}</main>
    <nav class="tabbar">
      ${[['home','⌂','Главная'],['new','＋','Создать'],['routes','↗','Маршруты'],['packs','▦','Паки']].map(([key,icon,label]) => `<button data-act="nav" data-id="${key}" class="${page === key || (page === 'route' && key === 'routes') ? 'active' : ''}"><span>${icon}</span>${label}</button>`).join('')}
    </nav>
    <div id="toast" role="status" aria-live="polite"></div>
    ${modal}
  `;
  const preview = document.querySelector('#peak-preview');
  if (preview) peakPreviewCleanup = mountPeakScene(preview, { progress: 100, checkpoints: [{id:'a',completed:true},{id:'b',completed:true},{id:'c',completed:true}], streak: 7, mode: 'preview', quality: 'lite', routeName: '05 · 3D PEAK' });
  if (page === 'home') {
    const peak = document.querySelector('#peak-scene');
    if (peak) {
      const active = data.activeRoute;
      peakCleanup = mountPeakScene(peak, {
        progress: active ? progress(active) : 0,
        checkpoints: allSteps(active).map(step => ({ id: step.id, completed: !!step.done })),
        streak: data.streak,
        mode: timerData()?.running ? 'focus' : 'ambient',
        quality: 'full',
        routeName: active?.name || 'Мой маршрут'
      });
    }
    const canvas = document.querySelector('#home-wave');
    if (canvas) waveCleanup = mountWave(canvas, data.activeRoute ? progress(data.activeRoute) : 0, !!data.focusedStep);
  }
  if (page === 'route') {
    const canvas = document.querySelector('#route-wave');
    waveCleanup = mountWave(canvas, currentRoute ? progress(currentRoute) : 0, false);
  }
  if (modal && cardState === 'rendering') renderCardPreview();
  updateTimerDisplay();
}

function trendMetric(label, current, previous, suffix = '', higherIsBetter = true) {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || (current === 0 && previous === 0)) {
    return { label, value: current || 0, suffix, direction: 'flat', delta: 'нет базы' };
  }
  const diff = current - previous;
  const direction = diff === 0 ? 'flat' : ((diff > 0) === higherIsBetter ? 'up' : 'down');
  const arrow = diff > 0 ? '↑' : diff < 0 ? '↓' : '→';
  const delta = diff === 0 ? 'без изменений' : `${arrow} ${Math.abs(diff)}${suffix}`;
  return { label, value: current, suffix, direction, delta };
}
function trendCard(data) {
  const recentDays = data.heatmap.slice(-7).filter(day => day.active).length;
  const previousDays = data.heatmap.slice(0, 7).filter(day => day.active).length;
  const now = Date.now();
  const since = now - 7 * 86400000;
  const before = now - 14 * 86400000;
  const recentFocus = (data.focusLogs || []).filter(log => new Date(log.at).getTime() >= since).reduce((sum, log) => sum + (Number(log.seconds) || 0), 0);
  const previousFocus = (data.focusLogs || []).filter(log => { const at = new Date(log.at).getTime(); return at >= before && at < since; }).reduce((sum, log) => sum + (Number(log.seconds) || 0), 0);
  const datedCompletions = (data.completed || []).map(({ step }) => new Date(step.date || '').getTime()).filter(Number.isFinite);
  const recentDone = datedCompletions.filter(at => at >= since).length;
  const previousDone = datedCompletions.filter(at => at >= before && at < since).length;
  const metrics = [
    trendMetric('АКТИВНЫЕ ДНИ', recentDays, previousDays, ' дн.'),
    trendMetric('ФОКУС', Math.round(recentFocus / 60), Math.round(previousFocus / 60), ' мин.'),
    trendMetric('ЧЕКПОИНТЫ', recentDone, previousDone, ' шт.')
  ];
  return `<section class="trend-card section-block">
    <div class="section-heading"><div><div class="eyebrow">СРАВНЕНИЕ ЗА 7 ДНЕЙ</div><h2>Динамика маршрута</h2></div><span class="trend-period">7D / 7D</span></div>
    <div class="trend-rows">${metrics.map(metric => `<div class="trend-row">
      <div class="trend-label">${metric.label}</div>
      <strong>${metric.value}<small>${metric.suffix}</small></strong>
      <span class="trend-indicator ${metric.direction}"><i>${metric.direction === 'up' ? '↗' : metric.direction === 'down' ? '↘' : '→'}</i>${metric.delta}</span>
    </div>`).join('')}</div>
    <div class="trend-foot">Последние 7 дней относительно предыдущих 7</div>
  </section>`;
}
function homeScreen(data) {
  const active = data.activeRoute;
  const focused = data.focusedStep;
  const timer = timerData();
  const total = allSteps(active).length;
  const done = allSteps(active).filter(step => step.done).length;
  const weekNow = data.heatmap.slice(-7).filter(day => day.active).length;
  const weekBefore = data.heatmap.slice(0, 7).filter(day => day.active).length;
  const weekDelta = weekNow - weekBefore;
  const weekClass = weekDelta > 0 ? 'up' : weekDelta < 0 ? 'down' : 'flat';
  const weekLabel = weekDelta > 0 ? '↗ +' + weekDelta + ' дн.' : weekDelta < 0 ? '↘ ' + Math.abs(weekDelta) + ' дн.' : '→ 0';
  const firstCreated = store.state.routes.map(r => r.createdAt || (r.days || []).slice().sort()[0]).filter(Boolean).sort()[0] || today();
  const next = focused || data.pending[0];
  return `
    <section class="intro">
      <div class="eyebrow">ТВОЯ СИСТЕМА ДВИЖЕНИЯ</div>
      <h1>Двигайся.<br><span>Фиксируй высоту.</span></h1>
      <p class="subtle">Маленькие действия. Измеримый прогресс.</p>
    </section>
    <section class="peak-stage">
      <div id="peak-scene" class="peak-scene" aria-label="Ночное восхождение"></div>
      <div class="peak-overlay"><span>05 · 3D PEAK</span><button type="button" data-act="share-peak">Поделиться вершиной ↗</button></div>
    </section>
    <section class="progress-card">
      <div class="card-top"><span>ЧЕКПОИНТЫ · ${String(done).padStart(2,'0')} / ${String(total).padStart(2,'0')}</span><span>НАКОПЛЕНО</span></div>
      <div class="progress-bottom"><strong>${active ? progress(active) : 0}<small>%</small></strong><span>${active ? esc(active.name) : 'Создай первый маршрут'}</span><span class="period-badge ${weekClass}">${weekLabel}<small>за 7 дней</small></span></div>
      <div class="activity-bars">${data.heatmap.slice(-7).map(day => { const beforeStart=day.day<firstCreated, missed=!day.active&&!beforeStart&&day.day<today(); const h=day.active?78:missed?18:24; const tone=day.active?'rise':missed?'fall':'neutral'; return '<div class="activity-day"><i style="--bar-height:'+h+'%" class="'+tone+'" title="'+(day.active?'Была активность':missed?'Пропуск':'До начала маршрута / сегодня')+'"></i><small>'+new Date(day.day+'T12:00:00').toLocaleDateString('ru-RU',{weekday:'short'}).replace('.','')+'</small></div>'; }).join('')}</div>
      <div class="daily-changes">${data.heatmap.slice(-3).map(day => { const beforeStart=day.day<firstCreated, missed=!day.active&&!beforeStart&&day.day<today(); return '<span class="daily-change '+(day.active?'up':missed?'down':'flat')+'">'+(day.active?'↑ активность':missed?'↓ пропуск':'→ нет данных')+' ('+new Date(day.day+'T12:00:00').toLocaleDateString('ru-RU',{weekday:'short'}).replace('.','')+')</span>'; }).join('')}</div>
    </section>
    <div class="metric-grid">
      <div class="metric"><span>ТЕМП</span><strong>${data.pace}</strong><small>в день</small></div>
      <div class="metric"><span>СТРИК</span><strong>${data.streak}<small class="streak-unit">дн.</small></strong><small>подряд</small></div>
      <div class="metric"><span>ДО ВЫСОТЫ</span><strong>${data.remainingToHeight}</strong><small>осталось</small></div>
    </div>

    <section class="section-block">
      <div class="section-heading"><div><div class="eyebrow">14 ДНЕЙ</div><h2>Ритм активности</h2></div><span class="muted-label">ТЕПЛОКАРТА</span></div>
      <div class="heatmap">${data.heatmap.map(day => `<button class="heat-cell ${day.active ? 'on' : ''} ${selectedHeatDay===day.day?'selected':''}" data-act="heat-day" data-id="${day.day}" title="${day.day}"></button>`).join('')}</div>
      <div class="heat-legend"><span>14 дней назад</span><span>Сегодня</span></div>
      ${selectedHeatDay ? (()=>{const day=data.heatmap.find(d=>d.day===selectedHeatDay);return day?'<div class="heat-detail"><strong>'+new Date(day.day+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'long'})+'</strong><span>'+day.checkpointCount+' чекпоинтов · '+day.focusMinutes+' мин фокуса</span></div>':''})() : ''}
    </section>
    <section class="section-block">
      <div class="section-heading"><div><div class="eyebrow">СЛЕДУЮЩИЙ ШАГ</div><h2>Фокус</h2></div>${btn('Выбрать','focus-select','','text-button')}</div>
      <div class="focus-pick">
        ${next ? `<div class="focus-copy min-w-0"><span class="eyebrow">${esc(next.route.name)}</span><strong>${esc(next.step.name)}</strong><small>${next.step.done ? 'Завершено' : 'Готов к выполнению'}</small></div>${btn('Открыть','open-route',next.route.id,'round-button focus-open')}` : `<div class="focus-copy"><strong>Пока нет активных шагов</strong><small>Создай маршрут и выбери чекпоинт.</small></div>${btn('Создать','nav','new','round-button')}`}
      </div>
    </section>
    <section class="section-block hud-block">
      <div class="section-heading"><div><div class="eyebrow">ГЛУБОКИЙ ФОКУС</div><h2>Таймер фокуса</h2></div><span class="hud-status" id="hud-status">${timer?.running ? 'В ФОКУСЕ' : timer && timer.remainingMs < timer.durationMs ? 'ПАУЗА' : 'ГОТОВ'}</span></div>
      <div class="hud">
        <label class="focus-route-chip">МАРШРУТ / ВЫСОТА<select id="focus-route-select" value="${esc(timer?.stepId || store.state.focus || '')}"><option value="">Без привязки</option>${store.state.routes.filter(r=>!r.archived).flatMap(r => r.levels.map(level => level.steps.map(step => '<option value="'+step.id+'" '+((timer?.stepId || store.state.focus) === step.id ? 'selected' : '')+'>'+esc(r.name)+' · '+esc(level.name)+' · '+esc(step.name)+'</option>').join(''))).join('')}</select></label><div class="timer-face" id="timer-face">${fmtClock(timer ? timerRemaining(timer) : preset * 60000)}</div><div class="timer-progress"><i style="width:${timer ? Math.max(0,Math.min(100,(1-timerRemaining(timer)/timer.durationMs)*100)) : 0}%"></i></div>
        <div class="timer-presets">${[15,25,50].map(value => btn(value + ' мин','preset',value,preset === value && !timer?.running ? 'selected' : '')).join('')}</div>
        <div class="hud-actions">${timer?.running ? btn('Пауза','timer-pause','','primary-button') : btn(timer && timerRemaining(timer) < timer.durationMs ? 'Продолжить' : 'Начать фокус','timer-start','','primary-button')}${timer && timer.remainingMs < timer.durationMs || timer?.running ? btn('Сброс','timer-reset','','quiet-button') : ''}${btn('Звук '+(timer?.sound === false ? 'выкл' : 'вкл'),'timer-sound','','quiet-button')}</div>
        <p class="hud-note">${timer?.running ? 'Сессия идёт. Время автоматически попадёт в журнал.' : 'Длительность автоматически сохранится в журнал.'}</p>
      </div>
    </section>
    <section class="section-block">
      <div class="section-heading"><div><div class="eyebrow">ПОСЛЕДНИЕ СОБЫТИЯ</div><h2>Журнал</h2></div><span class="muted-label">${data.journal.length} ${data.journal.length === 1 ? 'СОБЫТИЕ' : data.journal.length >= 2 && data.journal.length <= 4 ? 'СОБЫТИЯ' : 'СОБЫТИЙ'}</span></div>
      <div class="journal-list">${data.journal.length ? data.journal.map(item => `<div class="journal-item"><i class="${item.type === 'focus' ? 'journal-focus' : ''}"></i><div><strong>${esc(item.title)}</strong><small>${esc(item.detail || '')}</small></div><time>${item.at ? new Date(item.at).toLocaleDateString('ru-RU',{day:'2-digit',month:'short'}) : ''}</time></div>`).join('') : '<p class="empty-note">Здесь появятся закрытые чекпоинты и фокус-сессии.</p>'}</div>
    </section>
    <div class="bottom-spacer"></div>
  `;
}
function createScreen() {
  return `
    <div class="eyebrow">НАЧНИ С МАРШРУТА</div><h1 class="page-title">Создать<br><span>свою высоту.</span></h1>
    <p class="subtle">Раздели большую цель на понятные этапы. От 3 до 5 высот.</p>
    <div class="template-grid">${templates.map(([name], index) => btn(esc(name),'template',index,'template-tile')).join('')}</div>
    <form id="create-form" class="form-card">
      <label>Название маршрута<input name="name" maxlength="70" required placeholder="Например, запустить продукт"></label>
      <label>Высоты <span>по одной на строку</span><textarea name="levels" rows="5" required placeholder="Фундамент&#10;Сборка&#10;Запуск"></textarea></label>
      <p class="form-error">${esc(notice)}</p><button class="primary-button full">Создать маршрут <span>↗</span></button>
    </form>
  `;
}
function routesScreen() {
  const routes = store.state.routes || [];
  const activeRoutes = routes.filter(item => !item.archived && !allSteps(item).every(step => step.done));
  const completedRoutes = routes.filter(item => item.archived || (allSteps(item).length && allSteps(item).every(step => step.done)));
  const shown = routeFilter === 'active' ? activeRoutes : completedRoutes;
  return `
    <div class="eyebrow">ТВОИ НАПРАВЛЕНИЯ</div><h1 class="page-title">Маршруты<span class="title-count">${String(shown.length).padStart(2,'0')}</span></h1>
    <div class="route-filters">${btn('Активные','route-filter','active',routeFilter==='active'?'selected':'')}${btn('Завершённые','route-filter','done',routeFilter==='done'?'selected':'')}</div>
    ${shown.length ? shown.map(item => {
      const next = allSteps(item).find(step=>!step.done);
      return `<article class="route-tile">
        <button class="route-open" data-act="open-route" data-id="${item.id}">
          <div class="route-tile-top"><span class="eyebrow">МАРШРУТ / ${String(item.levels.length).padStart(2,'0')} ВЫСОТЫ</span><span>${progress(item)}%</span></div>
          <strong>${esc(item.name)}</strong><div class="route-line"><i style="width:${progress(item)}%"></i></div>
          <div class="route-meta"><span>${allSteps(item).filter(step=>step.done).length} / ${allSteps(item).length} чекпоинтов</span><span>Стрик ${streakFor(item)} дн.</span></div>
        </button>
        <div class="route-quick-actions">${next?btn('✓ Отметить следующий','quick-done',next.id,'quiet-button'):''}${btn(item.archived?'Вернуть':'В архив','archive-route',item.id,'quiet-button')}${btn('Удалить','delete-route',item.id,'danger-button')}</div>
      </article>`;
    }).join('') : `<div class="empty-state"><div class="empty-symbol">↗</div><h2>${routeFilter==='active'?'Нет активных маршрутов':'Пока нет завершённых маршрутов'}</h2><p>Создай маршрут и разбей большую цель на понятные шаги.</p>${routeFilter==='active'?btn('Создать первый маршрут','nav','new','primary-button'):''}</div>`}
  `;
}
function routeScreen(item) {
  const steps = allSteps(item);
  const completed = steps.filter(step => step.done).length;
  const nextLevel = item.levels.find(level => level.steps.some(step => !step.done));
  return `
    <button class="back-link" data-act="nav" data-id="routes">← Все маршруты</button>
    <div class="eyebrow">МАРШРУТ / ${progress(item)}% ГОТОВО</div><h1 class="page-title route-title">${esc(item.name)}</h1>
    <section class="route-hero"><canvas id="route-wave" class="wave"></canvas><div class="route-hero-foot"><strong>${progress(item)}<small>%</small></strong><span>${completed} из ${steps.length} чекпоинтов</span></div></section>
    <div class="metric-grid compact">
      <div class="metric"><span>ТЕМП</span><strong>${dashboard().pace}</strong><small>в день</small></div>
      <div class="metric"><span>СТРИК</span><strong>${streakFor(item)}<small>дн.</small></strong><small>подряд</small></div>
      <div class="metric"><span>ДО ВЫСОТЫ</span><strong>${nextLevel ? nextLevel.steps.filter(step => !step.done).length : 0}</strong><small>осталось</small></div>
    </div>
    <div class="section-heading route-section-heading"><div><div class="eyebrow">ПУТЬ ВВЕРХ</div><h2>Высоты и чекпоинты</h2></div><span class="muted-label">${item.levels.length} УРОВНЯ</span></div>
    ${item.levels.map((level,index) => {
      const count = level.steps.filter(step => step.done).length;
      const ratio = level.steps.length ? count / level.steps.length * 100 : 0;
      return `<section class="height-card"><div class="height-head"><div><span class="eyebrow">ВЫСОТА 0${index+1}</span><h2>${esc(level.name)}</h2></div><span class="height-percent">${Math.round(ratio)}%</span>${btn("Изменить","edit-level",index,"quiet-button")}</div><div class="route-line"><i style="width:${ratio}%"></i></div>
        ${level.steps.map(step => `<div class="checkpoint ${step.done ? 'completed' : ''}"><button class="check-button" data-act="done" data-id="${step.id}" aria-label="${step.done ? 'Отменить выполнение' : 'Завершить чекпоинт'}">${step.done ? '✓' : ''}</button><div class="checkpoint-copy"><strong>${esc(step.name)}</strong><small>${esc(step.difficulty || 'Средняя')}${step.done && step.date ? ' · ' + step.date : ''}</small></div>${!step.done ? btn('Фокус','focus-step',step.id,'checkpoint-focus') : '<span class="done-label">ГОТОВО</span>'}</div>`).join('')}
        ${btn('+ Добавить чекпоинт','add-step',index,'add-checkpoint')}
      </section>`;
    }).join('')}
    <div class="route-footer-actions">${btn('Экспорт карточки','share',item.id,'quiet-button')}${btn('Экспорт CSV','export-csv',item.id,'quiet-button')}${btn('Удалить маршрут','delete-route',item.id,'danger-button')}</div>
  `;
}
function packsScreen() {
  const unlocked=[...new Set([...(store.state.unlockedPacks||['mono']), ...(window.summitEntitlements||[])])];
  const pack=(number,code,title,desc,price,sku,preview,free=false)=>`<article class="pack-card"><div class="pack-visual pack-preview ${code.toLowerCase()}"><span class="pack-number">${number}</span><div class="pack-mini">${preview}</div><b>${code}</b></div><div class="eyebrow">НАБОР / ${code}</div><h2>${title}</h2><p>${desc}</p><div class="pack-bottom"><strong>${unlocked.includes(sku)?'ОТКРЫТ':free?'БЕСПЛАТНО':(price==='info'?'Подробнее':price+' ★')}</strong>${unlocked.includes(sku)?'<span class="pack-active">Активно</span>':btn(free?'Активировать':price==='info'?'Подробнее':'Купить',free?'activate-pack':price==='info'?'pack-info':'buy',sku,'quiet-button')}</div></article>`;
  return `
    <div class="eyebrow">ДОПОЛНИТЕЛЬНЫЕ ВОЗМОЖНОСТИ</div><h1 class="page-title">Паки<span class="title-count">✳</span></h1>
    <p class="subtle">Наборы оформления, шаблонов и аналитики SummitLog.</p>
    ${store.state.theme === "dark" ? btn("Вернуть светлую тему","toggle-theme","","quiet-button") : ""}
    ${pack('01','MONO','Монохромный пак','Чистые карточки прогресса и спокойная аналитика.',50,'mono_pack','<div class="mini-card"></div><div class="mini-chart"><i></i><i></i><i></i><i></i></div>')}
    ${pack('02','GRID','Пак шаблонов маршрутов','Готовые структуры: спорт, учёба, финансы и запуск проекта.','', 'grid_pack','<div class="mini-grid"><i></i><i></i><i></i><i></i></div>',true)}
    ${pack('03','GRAPH','Расширенная аналитика','Графики прогресса и экспорт истории в PNG / CSV.','', 'graph_pack','<div class="mini-chart"><i></i><i></i><i></i><i></i><i></i></div>',true)}
    ${pack('04','DARK','Ночная тема','Тёмное оформление всех экранов SummitLog.','', 'dark_pack','<div class="mini-card dark"></div><div class="mini-chart"><i></i><i></i><i></i></div>',true)}
    <article class="pack-card"><div class="pack-visual peak-pack-visual"><span class="pack-number">05</span><div class="peak-pack-art">▲</div><b>3D PEAK</b></div><div class="eyebrow">ПАК / 3D PEAK</div><h2>Ночное восхождение</h2><p>Процедурная горная сцена, маяк на вершине и атмосферный режим фокуса.</p><div class="pack-bottom"><strong>${unlocked.includes('peak_3d')?'ОТКРЫТ':'50 ★'}</strong>${unlocked.includes('peak_3d')?'<span class="pack-active">Активно</span>':btn('Купить','buy','peak_3d','quiet-button')} ${btn('Посмотреть сцену','preview-peak','','quiet-button')}</div></article>
  `;
}
function showModal(html) {
  modal = `<div class="modal-backdrop" data-act="modal-backdrop"><section class="modal-panel">${html}${btn('Закрыть','close-modal','','modal-close')}</section></div>`;
  render();
}
async function renderCardPreview() {
  const target = cardRouteId;
  const canvas = document.querySelector('#export-canvas');
  const status = document.querySelector('#export-status');
  if (!canvas || !target) return;
  cardState = 'rendering';
  if (status) status.textContent = 'Подготавливаем карточку…';
  try {
    const item = routeById(target);
    if (!item) throw new Error('Маршрут не найден');
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await renderProgressCard(item, canvas, 'triptych');
    cardState = 'ready';
    const currentStatus = document.querySelector('#export-status');
    if (currentStatus) currentStatus.textContent = 'Предпросмотр готов';
    document.querySelector('#export-actions')?.classList.remove('disabled');
  } catch {
    cardState = 'error';
    const currentStatus = document.querySelector('#export-status');
    if (currentStatus) currentStatus.textContent = 'Не удалось собрать карточку';
    document.querySelector('#export-actions')?.classList.add('disabled');
    const retry = document.querySelector('#export-retry');
    if (retry) retry.hidden = false;
  }
}
function openExport(id) {
  cardRouteId = id;
  cardState = 'idle';
  showModal(`
    <div class="eyebrow">EXPORT / LOCAL RENDER</div><h2>Карточка прогресса</h2>
    <div class="export-state"><i></i><span id="export-status">Ожидание рендера</span></div>
    <canvas id="export-canvas" width="1080" height="1350"></canvas>
    <div id="export-actions" class="export-actions disabled">${btn('Сохранить PNG','download-card',id,'primary-button full')}</div>
    <button id="export-retry" class="quiet-button full" data-act="retry-card" hidden>Повторить рендер</button>
  `);
  cardState = 'rendering';
  renderCardPreview();
}
function startFocus() {
  let timer = timerData();
  if (!timer) timer = { durationMs: preset * 60000, remainingMs: preset * 60000, running: false, stepId: store.state.focus };
  if (timer.running) return;
  timer.remainingMs = timerRemaining(timer);
  timer.running = true;
  timer.targetEndTime = Date.now() + timer.remainingMs;
  delete timer.startedAt;
  store.state.focusTimer = timer;
  store.save();
  timerFeedback();
  updateTimerDisplay();
  if (page === 'home') render();
  notify('Фокус-сессия началась');
}
function pauseFocus() {
  const timer = timerData();
  if (!timer?.running) return;
  timer.remainingMs = timerRemaining(timer);
  timer.running = false;
  delete timer.targetEndTime;
  delete timer.startedAt;
  store.state.focusTimer = timer;
  store.save();
  updateTimerDisplay();
}
function playFocusSound() {
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    const context = new Audio();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'sine'; oscillator.frequency.value = 660;
    gain.gain.setValueAtTime(0.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.12, context.currentTime + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.42);
    oscillator.connect(gain); gain.connect(context.destination);
    oscillator.start(); oscillator.stop(context.currentTime + 0.43);
    oscillator.onended = () => context.close();
  } catch {}
}
function finishFocus(completed = false) {
  const timer = timerData();
  if (!timer) return;
  const elapsed = Math.max(0, Math.round((timer.durationMs - timerRemaining(timer)) / 1000));
  if (completed) routeCompleteFeedback(timer.sound !== false);
  else if (timer.sound !== false) playFocusSound();
  pauseFocus();
  store.logFocus(elapsed, timer.stepId);
  store.state.focusTimer = null;
  store.save();
  if (completed) notify('Фокус-сессия завершена. Время записано в журнал.');
  else notify('Сессия сохранена в журнал.');
  render();
}
function updateTimerDisplay() {
  const node = document.querySelector('#timer-face');
  const timer = timerData();
  if (node) node.textContent = fmtClock(timer ? timerRemaining(timer) : preset * 60000);
  const bar=document.querySelector('.timer-progress i'); if(bar && timer) bar.style.width=Math.max(0,Math.min(100,(1-timerRemaining(timer)/timer.durationMs)*100))+'%';
  const status=document.querySelector('#hud-status');
  if(status) status.textContent=timer?.running?'В ФОКУСЕ':timer && timerRemaining(timer)<timer.durationMs?'ПАУЗА':'ГОТОВ';
  const actions=document.querySelector('.hud-actions');
  if(actions) actions.innerHTML=(timer?.running?btn('Пауза','timer-pause','','primary-button'):btn(timer && timerRemaining(timer)<timer.durationMs?'Продолжить':'Начать фокус','timer-start','','primary-button'))+(timer && (timer.running || timerRemaining(timer)<timer.durationMs)?btn('Сброс','timer-reset','','quiet-button'):'')+btn('Звук '+(timer?.sound===false?'выкл':'вкл'),'timer-sound','','quiet-button');
  const select=document.querySelector('#focus-route-select'); if(select && timer?.stepId && select.value!==timer.stepId) select.value=timer.stepId;
}
function timerTick() {
  const timer = timerData();
  if (!timer?.running) return;
  const remaining = timerRemaining(timer);
  updateTimerDisplay();
  if (remaining <= 0) finishFocus(true);
  // Remaining time is derived from targetEndTime; interval throttling cannot make the timer drift.
}
timerInterval = setInterval(timerTick, 500);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { timerTick(); if (audioUnlocked && !windCleanup) windCleanup = startAmbientWind(dashboard().streak); }
  else if (windCleanup) { windCleanup(); windCleanup = null; }
});
window.addEventListener('pageshow', timerTick);

function toggleStep(id) {
  for (const item of store.state.routes) {
    const step = allSteps(item).find(candidate => candidate.id === id);
    if (!step) continue;
    step.done = !step.done;
    if (step.done) {
      step.date = today();
      item.days = [...new Set([...(item.days || []), today()])];
      store.addJournal({ type: 'done', title: step.name, detail: item.name });
      if (store.state.focus === id) store.state.focus = null;
      checkpointFeedback();
      notify('Чекпоинт закрыт');
    } else {
      const date = step.date;
      delete step.date;
      if (!allSteps(item).some(candidate => candidate.done && candidate.date === date)) item.days = (item.days || []).filter(day => day !== date);
      notify('Чекпоинт возвращён в маршрут');
    }
    store.save();
    render();
    return;
  }
}
function findStep(id) {
  for (const item of store.state.routes) {
    const step = allSteps(item).find(candidate => candidate.id === id);
    if (step) return { route: item, step };
  }
}
function createRoute(name, levels) {
  const item = { id: uid(), name, createdAt: today(), archived: false, levels: levels.map(label => ({ name: label, steps: [{ id: uid(), name: label, done: false, difficulty: 'Средняя' }] })), days: [] };
  store.state.routes.push(item);
  store.save();
  setPage('route', item.id);
}
function focusSelect() {
  const pending = dashboard().pending;
  showModal(`<div class="eyebrow">FOCUS TARGET</div><h2>Выбери чекпоинт</h2>${pending.length ? pending.map(({ route: item, step }) => btn(`<span>${esc(item.name)}</span><strong>${esc(step.name)}</strong>`,'set-focus',step.id,'focus-option')).join('') : '<p class="empty-note">Нет открытых чекпоинтов. Создай маршрут.</p>'}`);
}

app.addEventListener('change', event => {
  if (event.target.id === 'focus-route-select') {
    const stepId = event.target.value || null;
    store.state.focus = stepId;
    const timer = timerData();
    if (timer) timer.stepId = stepId;
    store.save();
    updateTimerDisplay();
  }
});

app.addEventListener('change', async event => {
  if (event.target.id !== 'backup-file') return;
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    if (file.size > 2_000_000) throw new Error('Файл больше 2 МБ');
    const parsed = JSON.parse(await file.text());
    const incoming = parsed?.state || parsed;
    if (!incoming || !Array.isArray(incoming.routes)) throw new Error('В файле нет списка маршрутов');
    if (!window.confirm('Заменить текущие данные SummitLog содержимым резервной копии? Сначала экспортируй текущую версию, если хочешь её сохранить.')) return;
    for (const key of Object.keys(store.state)) delete store.state[key];
    Object.assign(store.state, incoming);
    store.save();
    modal = '';
    render();
    notify('Резервная копия импортирована');
  } catch (error) {
    notify(error.message || 'Не удалось прочитать резервную копию');
  } finally {
    event.target.value = '';
  }
});

app.addEventListener('submit', event => {
  event.preventDefault();
  if (event.target.id === 'create-form') {
    const form = new FormData(event.target);
    const levels = String(form.get('levels')).split('\n').map(line => line.trim()).filter(Boolean);
    const name = String(form.get('name')).trim();
    if (levels.length < 3 || levels.length > 5) {
      notice = 'Добавь от 3 до 5 высот.';
      const error = document.querySelector('.form-error');
      if (error) error.textContent = notice;
      return;
    }
    createRoute(name, levels);
  }
  if (event.target.id === 'level-form') { const form=new FormData(event.target); const item=route(); const index=Number(form.get('level')); if(item?.levels[index]){item.levels[index].name=String(form.get('name')).trim();store.save();modal='';render();notify('Название высоты обновлено');} return; }
  if (event.target.id === 'step-form') {
    const form = new FormData(event.target);
    const item = route();
    const index = Number(form.get('level'));
    item.levels[index].steps.push({ id: uid(), name: String(form.get('name')).trim(), difficulty: String(form.get('difficulty')), done: false });
    store.save();
    modal = '';
    render();
    notify('Чекпоинт добавлен');
  }
});

app.addEventListener('click', async event => {
  if (!audioUnlocked) { audioUnlocked = true; windCleanup = startAmbientWind(dashboard().streak); }
  const button = event.target.closest('[data-act]');
  if (!button) return;
  const action = button.dataset.act;
  const id = button.dataset.id;
  if (action === 'preview-peak') { showModal('<div class="eyebrow">05 / 3D PEAK</div><h2>Ночное восхождение</h2><div id="peak-preview" class="peak-preview-stage"></div><p class="subtle">Облёт вершины · процедурный рельеф · маяк</p>'); return; }
  if (action === 'share-peak') { const peak=document.querySelector('#peak-scene'); if(!peak?.__summitPeakShare)return notify('Сцена ещё загружается'); try { await peak.__summitPeakShare(); } catch { notify('Не удалось подготовить постер'); } return; }
  if (action === 'sync-info') return showModal(`
    <div class="eyebrow">ХРАНЕНИЕ ДАННЫХ</div><h2>${store.cloudReady ? 'Облачная синхронизация' : 'Локальная копия'}</h2>
    <p class="subtle">${store.cloudReady ? 'Маршруты синхронизируются с защищённым профилем Telegram.' : 'Данные пока хранятся на этом устройстве. Сохрани резервную копию перед очисткой кэша или переносом на другое устройство.'}</p>
    <div class="backup-actions">
      ${btn('Экспортировать JSON','export-json','','primary-button full')}
      <label class="backup-import"><span>Импортировать JSON</span><input id="backup-file" type="file" accept="application/json,.json"></label>
    </div>
  `);
  if (action === 'export-json') {
    const backup = { app: 'SummitLog', version: 1, exportedAt: new Date().toISOString(), state: store.state };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a'); link.href = url; link.download = 'summitlog-backup-' + today() + '.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    notify('Резервная копия JSON сохранена');
    return;
  }
  if (action === 'nav') return setPage(id);
  if (action === 'open-route') return setPage('route', id);
  if (action === 'route-filter') { routeFilter=id; render(); return; }
  if (action === 'quick-done') return toggleStep(id);
  if (action === 'archive-route') { const item=routeById(id); if(item){item.archived=!item.archived; if(item.archived && store.state.focus && allSteps(item).some(step=>step.id===store.state.focus)) store.state.focus=null; if(item.archived && timerData()?.stepId && allSteps(item).some(step=>step.id===timerData().stepId)){const t=timerData();t.stepId=null;} store.save();render();notify(item.archived?'Маршрут перемещён в архив':'Маршрут восстановлен');} return; }
  if (action === 'template') {
    const [name, levels] = templates[Number(id)];
    document.querySelector('[name="name"]').value = name;
    document.querySelector('[name="levels"]').value = levels.join('\n');
    document.querySelectorAll('.template-tile').forEach((tile,index)=>tile.classList.toggle('selected',index===Number(id)));
    return;
  }
  if (action === 'done') return toggleStep(id);
  if (action === 'focus-select') return focusSelect();
  if (action === 'set-focus') {
    store.state.focus = id;
    store.save();
    modal = '';
    render();
    return notify('Фокус обновлён');
  }
  if (action === 'focus-step') {
    store.state.focus = id;
    store.save();
    setPage('home');
    return notify('Чекпоинт добавлен в фокус');
  }
  if (action === 'preset') {
    if (timerData()?.running) return;
    preset = Number(id);
    store.state.focusTimer = { durationMs: preset * 60000, remainingMs: preset * 60000, running: false, stepId: store.state.focus };
    store.save();
    return updateTimerDisplay();
  }
  if (action === 'timer-start') return startFocus();
  if (action === 'timer-pause') return pauseFocus();
  if (action === 'timer-finish') return finishFocus(false);
  if (action === 'timer-reset') { const t=timerData(); if(t){t.running=false;t.remainingMs=t.durationMs;delete t.targetEndTime;delete t.startedAt;store.save();updateTimerDisplay();} return; }
  if (action === 'timer-sound') { const t=timerData()||{durationMs:preset*60000,remainingMs:preset*60000,running:false,stepId:store.state.focus};t.sound=t.sound===false?true:false;store.state.focusTimer=t;store.save();updateTimerDisplay();return; }
  if (action === 'heat-day') { selectedHeatDay=id; render(); return; }
  if (action === 'edit-level') { const level=route()?.levels[Number(id)]; if(level) showModal(`<div class="eyebrow">ИЗМЕНИТЬ ВЫСОТУ</div><h2>Название высоты</h2><form id="level-form"><input type="hidden" name="level" value="${Number(id)}"><label>Название<input name="name" maxlength="60" required value="${esc(level.name)}"></label><button class="primary-button full">Сохранить</button></form>`); return; }
  if (action === 'add-step') {
    showModal(`<div class="eyebrow">NEW CHECKPOINT</div><h2>Добавить чекпоинт</h2><form id="step-form"><input type="hidden" name="level" value="${Number(id)}"><label>Название<input name="name" maxlength="70" required placeholder="Следующий шаг"></label><label>Сложность<select name="difficulty"><option>Лёгкая</option><option selected>Средняя</option><option>Сложная</option></select></label><button class="primary-button full">Добавить</button></form>`);
    return;
  }
  if (action === 'share') return openExport(id);
  if (action === 'export-csv') { const item=routeById(id); if(!item)return; const rows=[['Маршрут','Высота','Чекпоинт','Статус','Дата']]; item.levels.forEach(level=>level.steps.forEach(step=>rows.push([item.name,level.name,step.name,step.done?'Готово':'В процессе',step.date||'']))); const csv='\\ufeff'+rows.map(row=>row.map(value=>'"'+String(value).replace(/"/g,'""')+'"').join(';')).join('\\n'); const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})); const link=document.createElement('a');link.href=url;link.download='summitlog-'+item.id+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1200);return; }
  if (action === 'retry-card') { cardState = 'rendering'; const status = document.querySelector('#export-status'); if (status) status.textContent = 'Повторная сборка…'; return renderCardPreview(); }
  if (action === 'download-card') {
    if (cardState !== 'ready') return;
    try { await exportPng(document.querySelector('#export-canvas'), 'summitlog-' + Date.now() + '.png'); notify('PNG подготовлен'); }
    catch { notify('Не удалось сохранить PNG'); }
    return;
  }
  if (action === 'close-modal' || action === 'modal-backdrop' && event.target === button) { modal = ''; render(); return; }
  if (action === 'delete-route') {
    showModal(`<div class="eyebrow">CONFIRM ACTION</div><h2>Удалить маршрут?</h2><p class="subtle">Все его чекпоинты и история будут удалены.</p>${btn('Да, удалить','confirm-delete',id,'danger-button full')}`);
    return;
  }
  if (action === 'confirm-delete') {
    store.state.routes = store.state.routes.filter(item => item.id !== id);
    if (!findStep(store.state.focus)) store.state.focus = null;
    store.save();
    setPage('routes');
    return notify('Маршрут удалён');
  }
  if (action === 'pack-info') { showModal('<div class="eyebrow">ПАК</div><h2>Дополнительные возможности</h2><p class="subtle">Этот набор пока доступен для ознакомления.</p>'); return; }
  if (action === 'toggle-theme') { store.state.theme='light'; store.save(); render(); return; }
  if (action === 'activate-pack') { store.state.unlockedPacks ||= ['mono']; if(!store.state.unlockedPacks.includes(id)) store.state.unlockedPacks.push(id); if(id==='dark_pack') store.state.theme='dark'; store.save(); render(); notify(id==='dark_pack'?'Ночная тема включена':'Пак активирован'); return; }
  if (action === 'buy') {
    if (!store.cloudReady || !tg?.openInvoice) return notify('Открой приложение через Telegram для покупки');
    try {
      const { link } = await store.request('invoice', { sku: id });
      tg.openInvoice(link, async status => {
        if (status === 'paid') {
          await store.initCloud();
          store.state.unlockedPacks = [...new Set([...(store.state.unlockedPacks || ['mono']), ...(window.summitEntitlements || [])])];
          store.save();
          render();
          notify('Покупка подтверждена');
        }
      });
    } catch { notify('Не удалось открыть счёт'); }
  }
});

function onDataChange() {
  if (page === 'route' && !route()) setPage('routes');
  else render();
}
window.addEventListener('summit:data-changed', onDataChange);
window.addEventListener('summit:cloud-ready', () => { render(); notify('Облачная синхронизация подключена'); });
window.addEventListener('summit:sync-conflict', () => notify('Конфликт синхронизации. Локальная копия сохранена.'));
window.addEventListener('summit:sync-error', () => { const s=document.querySelector('.sync-state'); if(s) s.title='Ошибка синхронизации. Данные сохранены локально.'; });
window.addEventListener('summit:offline', () => { const status=document.querySelector('.sync-state'); if(status) status.title='Офлайн: данные сохраняются локально'; });
window.addEventListener('beforeunload', () => { if (waveCleanup) waveCleanup(); if (peakCleanup) peakCleanup(); if (peakPreviewCleanup) peakPreviewCleanup(); if (windCleanup) windCleanup(); clearInterval(timerInterval); });

render();
store.initCloud();
