const STORAGE_KEY = 'summitlog-v1';

export function createStore(tg) {
  const userId = tg?.initDataUnsafe?.user?.id;
  const key = STORAGE_KEY + (userId ? '-' + userId : '');
  const empty = () => ({ routes: [], focus: null, focusLogs: [], journal: [], focusTimer: null });
  let state;
  try {
    state = { ...empty(), ...(JSON.parse(localStorage.getItem(key) || 'null') || {}) };
  } catch {
    state = empty();
  }
  let revision = Number(localStorage.getItem(key + '-rev') || 0);
  let cloudReady = false;
  let dirty = false;
  let blocked = false;
  let busy = false;
  let syncTimer;

  const persist = () => {
    localStorage.setItem(key, JSON.stringify(state));
    dirty = true;
    localStorage.setItem(key + '-dirty', '1');
    scheduleSync();
  };
  async function request(action, extra = {}) {
    const response = await fetch('/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, initData: tg?.initData, ...extra })
    });
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  }
  function scheduleSync() {
    if (!cloudReady || blocked) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(sync, 650);
  }
  async function sync() {
    if (!cloudReady || !dirty || busy || blocked || !navigator.onLine) return;
    busy = true;
    const snapshot = JSON.stringify(state);
    try {
      const result = await request('save', { state: JSON.parse(snapshot), revision });
      revision = result.revision;
      localStorage.setItem(key + '-rev', String(revision));
      if (JSON.stringify(state) === snapshot) {
        dirty = false;
        localStorage.removeItem(key + '-dirty');
      } else scheduleSync();
    } catch (error) {
      if (error.message === '409') {
        blocked = true;
        window.dispatchEvent(new CustomEvent('summit:sync-conflict'));
      } else {
        window.dispatchEvent(new CustomEvent('summit:sync-error'));
      }
    } finally {
      busy = false;
      if (dirty && !blocked) scheduleSync();
    }
  }
  async function initCloud() {
    if (!tg?.initData) return;
    try {
      await request('timezone', { timezoneOffset: -new Date().getTimezoneOffset() });
      const data = await request('load');
      dirty = localStorage.getItem(key + '-dirty') === '1';
      const oldRevision = Number(localStorage.getItem(key + '-rev') || 0);
      if (dirty && data.revision !== oldRevision) {
        blocked = true;
        window.dispatchEvent(new CustomEvent('summit:sync-conflict'));
        return;
      }
      revision = data.revision;
      if (!dirty && data.state) {
        state = { ...empty(), ...data.state };
        localStorage.setItem(key, JSON.stringify(state));
        window.dispatchEvent(new CustomEvent('summit:data-changed'));
      } else if (!data.state && state.routes.length) {
        dirty = true;
        localStorage.setItem(key + '-dirty', '1');
      }
      localStorage.setItem(key + '-rev', String(revision));
      cloudReady = true;
      window.summitEntitlements = data.entitlements || [];
      scheduleSync();
      window.dispatchEvent(new CustomEvent('summit:cloud-ready'));
    } catch {
      window.dispatchEvent(new CustomEvent('summit:offline'));
    }
  }
  window.addEventListener('online', scheduleSync);

  return {
    get state() { return state; },
    save: persist,
    initCloud,
    request,
    get cloudReady() { return cloudReady; },
    addJournal(entry) {
      state.journal ||= [];
      state.journal.unshift({ id: crypto.randomUUID(), at: new Date().toISOString(), ...entry });
      state.journal = state.journal.slice(0, 120);
      persist();
    },
    logFocus(seconds, stepId) {
      if (seconds < 10) return;
      state.focusLogs ||= [];
      state.focusLogs.unshift({ id: crypto.randomUUID(), at: new Date().toISOString(), seconds, stepId: stepId || null });
      state.focusLogs = state.focusLogs.slice(0, 120);
      this.addJournal({ type: 'focus', title: 'Фокус-сессия', detail: formatDuration(seconds) });
      persist();
    }
  };
}

export const allSteps = route => (route?.levels || []).flatMap(level => level.steps || []);
export const progress = route => {
  const steps = allSteps(route);
  return steps.length ? Math.round(steps.filter(step => step.done).length / steps.length * 100) : 0;
};
export const formatDuration = seconds => {
  const minutes = Math.max(0, Math.round(seconds / 60));
  return minutes < 60 ? minutes + ' мин' : Math.floor(minutes / 60) + ' ч ' + minutes % 60 + ' мин';
};
export function streakFor(route) {
  const days = new Set(route?.days || []);
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  const key = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  if (!days.has(key(date))) date.setDate(date.getDate() - 1);
  let count = 0;
  while (days.has(key(date))) { count++; date.setDate(date.getDate() - 1); }
  return count;
}
export function selectDashboard(state) {
  const routes = (state.routes || []).filter(route => !route.archived);
  const activeRoute = routes.find(route => allSteps(route).some(step => step.id === state.focus)) || routes[0] || null;
  const steps = routes.flatMap(route => allSteps(route).map(step => ({ route, step })));
  const completed = steps.filter(item => item.step.done);
  const pending = steps.filter(item => !item.step.done);
  const activeDays = new Set(routes.flatMap(route => route.days || []));
  const pace = activeDays.size ? (completed.length / activeDays.size).toFixed(1) : '0';
  const focusLogs = state.focusLogs || [];
  const last14 = Array.from({ length: 14 }, (_, index) => {
    const date = new Date();
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() - (13 - index));
    const day = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
    const activity = routes.some(route => (route.days || []).includes(day));
    const checkpointCount = routes.reduce((sum, route) => sum + allSteps(route).filter(step => step.done && step.date === day).length, 0);
    const focusSeconds = focusLogs.filter(log => String(log.at || '').slice(0, 10) === day).reduce((sum, log) => sum + (Number(log.seconds) || 0), 0);
    return { day, active: activity || checkpointCount > 0 || focusSeconds > 0, checkpointCount, focusMinutes: Math.round(focusSeconds / 60) };
  });
  const focusedStep = steps.find(item => item.step.id === state.focus) || null;
  const nextLevel = activeRoute?.levels?.find(level => (level.steps || []).some(step => !step.done));
  const remainingToHeight = nextLevel ? nextLevel.steps.filter(step => !step.done).length : 0;
  const savedJournal = state.journal || [];
  const legacyCompletions = completed
    .filter(({ route, step }) => !savedJournal.some(entry => entry.type === 'done' && entry.title === step.name && entry.detail === route.name))
    .map(({ route, step }) => ({ id: 'done-' + step.id, type: 'done', at: step.date || '', title: step.name, detail: route.name }));
  const journal = [...savedJournal, ...legacyCompletions]
    .sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 8);
  return { routes, activeRoute, steps, completed, pending, pace, streak: activeRoute ? streakFor(activeRoute) : 0, heatmap: last14, focusedStep, remainingToHeight, journal, focusLogs };
}
