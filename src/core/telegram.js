export function setupTelegram() {
  const tg = window.Telegram?.WebApp;
  if (!tg) return { tg: null, back: () => {}, main: () => {}, hideMain: () => {} };
  tg.ready();
  tg.expand();
  const root = document.documentElement;
  const applyTheme = () => {
    root.dataset.tgTheme = tg.colorScheme || 'dark';
    const p = tg.themeParams || {};
    root.style.setProperty('--tg-bg', p.bg_color || '#0b0b0c');
    root.style.setProperty('--tg-text', p.text_color || '#f5f5f5');
    root.style.setProperty('--tg-hint', p.hint_color || '#85858b');
    root.style.setProperty('--tg-button', p.button_color || '#f5f5f5');
  };
  const applyViewport = () => {
    root.style.setProperty('--tg-viewport-height', (tg.viewportStableHeight || tg.viewportHeight || window.innerHeight) + 'px');
    root.style.setProperty('--tg-viewport-top', (tg.viewportOffset || 0) + 'px');
  };
  applyTheme();
  applyViewport();
  tg.onEvent('themeChanged', applyTheme);
  tg.onEvent('viewportChanged', applyViewport);
  window.addEventListener('resize', applyViewport);
  tg.disableVerticalSwipes?.();
  const back = callback => {
    tg.BackButton?.show();
    tg.BackButton?.onClick(callback);
  };
  const hideBack = () => tg.BackButton?.hide();
  const main = (text, callback) => {
    tg.MainButton?.setText(text);
    tg.MainButton?.show();
    tg.MainButton?.enable();
    tg.MainButton?.onClick(callback);
  };
  const hideMain = () => tg.MainButton?.hide();
  return { tg, back, hideBack, main, hideMain };
}
