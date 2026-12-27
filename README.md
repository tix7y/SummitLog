# SummitLog

Русскоязычный Telegram Mini App — локальный MVP трекера целей.

## Запуск
```sh
npm install
npm run dev
```
Сборка: `npm run build`. Для Vercel импортируйте репозиторий, выберите Vite, output `dist`. В BotFather укажите HTTPS URL приложения как URL Mini App.

## Реализовано
- Главная, фокус дня, маршруты с 3–5 высотами, шаблоны.
- Чекпоинты, сложность, прогресс, стрик и базовый лагерь.
- Монохромная PNG-карточка с триптихом.
- Локальное сохранение и копирование шаблонов.
- Логотип компас + горы в SVG.

## Следующие этапы
Серверное хранение и проверка Telegram initData, публичные маршруты и рейтинги, настоящие ветвления, синхронизация между устройствами, Telegram Stars и подписки, сезонные челленджи. Сейчас данные хранятся в localStorage текущего браузера, а не в Telegram или облаке. Базовый лагерь отмечает текущий день отдыха. Платежи не принимаются.

## Дополнительные возможности

- Процедурная сцена **Ночное восхождение** на Three.js без внешних 3D-моделей и HDR-файлов. Она подключена как независимый слой на Главной; React-миграции нет.
- Сцена строит рельеф, тропу, маяк, маркеры чекпоинтов, снег и SVG-фоллбек при недоступном WebGL. Кнопка «Поделиться вершиной» формирует PNG-постер для системного меню «Поделиться» или сохранения.
- Процедурные звуки и Telegram HapticFeedback не требуют медиафайлов. Звук создаётся только после пользовательского действия, согласно ограничениям autoplay мобильных браузеров.
- Облачная синхронизация уже работает через `summit_profiles` и Supabase. Данные маршрутов остаются в JSON-состоянии для обратной совместимости.
- Добавлены настройки напоминаний, команды `/remind 21:00`, `/mute`, `/stats` и обработка кнопки закрытия чекпоинта из Telegram-чата.

## Переменные окружения Vercel

Обязательные:

- `BOT_TOKEN` — токен существующего Telegram-бота. В новых вспомогательных обработчиках также поддерживается имя `TELEGRAM_BOT_TOKEN`, но текущий основной API использует `BOT_TOKEN`.
- `TELEGRAM_WEBHOOK_SECRET` — секрет заголовка Telegram `X-Telegram-Bot-Api-Secret-Token`.
- `SUPABASE_URL` — URL проекта Supabase.
- `SUPABASE_SERVICE_ROLE_KEY` — service-role ключ Supabase; хранить только в Vercel, никогда не помещать в клиентский код.
- `WEBAPP_URL` — `https://summitlog-one.vercel.app`.

Для напоминаний:

- `CRON_SECRET` — длинный случайный секрет для защиты `/api/cron/reminders`.

Применить SQL из `supabase/schema.sql` в Supabase SQL Editor. Новая таблица `summit_reminders` добавляется отдельно и не удаляет существующие данные.

## Telegram webhook

Текущий endpoint проекта остаётся `https://summitlog-one.vercel.app/api`. Если потребуется повторно зарегистрировать тот же webhook вручную, команда выглядит так:

```bash
curl -X POST "https://api.telegram.org/bot$BOT_TOKEN/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://summitlog-one.vercel.app/api","secret_token":"'$TELEGRAM_WEBHOOK_SECRET'","allowed_updates":["message","callback_query","pre_checkout_query"]}'
```

Не меняй URL webhook на `/api/bot`: текущий рабочий обработчик бота, синхронизации и Stars находится в `/api`.

## Расписание напоминаний

Vercel Hobby ограничивает частоту Cron-задач одним запуском в день. В `vercel.json` оставлен ежедневный резервный запуск в 18:00 UTC. Для точного времени по часовым поясам вызывай endpoint каждый час через cron-job.org или GitHub Actions:

- URL: `https://summitlog-one.vercel.app/api/cron/reminders`
- Метод: `GET`
- Заголовок: `Authorization: Bearer <CRON_SECRET>`

Endpoint сам сравнивает локальное время пользователя с его `reminder_time`, не отправляет повторное напоминание за день и пропускает пользователей, у которых уже была активность.

## Проверка

```bash
npm install
npm run build
```
