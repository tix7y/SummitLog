import { allSteps, progress } from './store.js';

export async function renderProgressCard(route, canvas, format = 'triptych') {
  const ctx = canvas.getContext('2d');
  const w = canvas.width = 1080;
  const h = canvas.height = 1350;
  ctx.fillStyle = '#101011';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#f5f5f2';
  ctx.font = '700 44px Inter, system-ui, sans-serif';
  ctx.fillText('SUMMITLOG', 72, 112);
  ctx.fillStyle = '#77777b';
  ctx.font = '600 24px system-ui, sans-serif';
  ctx.fillText(format === 'triptych' ? 'PERSONAL PROGRESS / 01—03' : 'ROUTE PROGRESS', 72, 165);
  ctx.fillStyle = '#f5f5f2';
  ctx.font = '700 62px system-ui, sans-serif';
  const title = String(route.name || 'Мой маршрут').slice(0, 25);
  ctx.fillText(title, 72, 275);
  const levels = route.levels || [];
  if (format === 'triptych') {
    levels.slice(0, 3).forEach((level, index) => {
      const x = 72 + index * 320;
      const steps = level.steps || [];
      const done = steps.filter(step => step.done).length;
      const ratio = steps.length ? done / steps.length : 0;
      ctx.fillStyle = index === 1 ? '#28282a' : '#1b1b1d';
      ctx.fillRect(x, 370, 280, 540);
      ctx.strokeStyle = '#747478';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x + 28, 820);
      ctx.lineTo(x + 140, 535 - ratio * 70);
      ctx.lineTo(x + 252, 820);
      ctx.stroke();
      ctx.fillStyle = '#f5f5f2';
      ctx.font = '600 25px system-ui, sans-serif';
      ctx.fillText(String(level.name || 'Высота').slice(0, 14), x + 24, 860);
      ctx.font = '700 34px system-ui, sans-serif';
      ctx.fillText(done + '/' + steps.length, x + 24, 955);
    });
  } else {
    const steps = allSteps(route);
    const done = steps.filter(step => step.done).length;
    ctx.fillStyle = '#222225';
    ctx.fillRect(72, 390, 936, 18);
    ctx.fillStyle = '#f5f5f2';
    ctx.fillRect(72, 390, 936 * progress(route) / 100, 18);
    ctx.font = '700 180px system-ui, sans-serif';
    ctx.fillText(progress(route) + '%', 72, 690);
    ctx.font = '500 38px system-ui, sans-serif';
    ctx.fillText(done + ' / ' + steps.length + ' CHECKPOINTS', 78, 770);
  }
  ctx.fillStyle = '#f5f5f2';
  ctx.font = '700 112px system-ui, sans-serif';
  ctx.fillText(progress(route) + '%', 72, 1115);
  ctx.fillStyle = '#85858a';
  ctx.font = '500 28px system-ui, sans-serif';
  ctx.fillText('ПРОГРЕСС МАРШРУТА', 76, 1170);
  ctx.fillText(new Date().toLocaleDateString('ru-RU'), 72, 1270);
  return canvas;
}

export async function exportPng(canvas, filename = 'summitlog-progress.png') {
  const blob = await new Promise((resolve, reject) => canvas.toBlob(result => result ? resolve(result) : reject(new Error('Не удалось подготовить PNG')), 'image/png'));
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
