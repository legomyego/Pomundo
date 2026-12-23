# Pomona

Дневник калорий и БЖУ, который знает, что лежит дома. PWA на Next.js + Supabase.
План и решения: документ «FS v2: MVP и техплан».

## Стек

- TypeScript, Next.js 16 (App Router, Turbopack)
- Tailwind CSS 4 + shadcn/ui (компоненты лежат в `src/components/ui`)
- PWA: манифест `src/app/manifest.ts`, service worker на Serwist (`src/app/sw.ts`)
- Supabase: Postgres, Auth, Row Level Security (`@supabase/ssr`)
- next-intl: все строки интерфейса в `messages/ru.json`

## Запуск

Нужен Node.js 20.9 или новее.

```powershell
npm install
npm run dev
```

Откройте http://localhost:3000. Без Supabase приложение тоже работает: дневник
хранится в браузере (localStorage, ключ `pomona:data:v2`), цели по умолчанию
2190 ккал, Б170/Ж65/У230. После первого входа записи из браузера переезжают в базу.

Что уже умеет дневник: переключение дней, запись приёма итогом (ккал и БЖУ),
удаление записи, итог дня с отклонением от цели, свои приёмы пищи (добавить,
переименовать, удалить, перетащить за ручку вверх-вниз или через меню «Выше» / «Ниже»),
сканирование штрихкода с поиском продукта и расчётом КБЖУ по граммам.

> Если PowerShell пишет, что `npm.ps1` не может быть загружен, запускайте
> команды из `cmd` или используйте `npm.cmd install`, `npm.cmd run dev`.

Другие команды:

| Команда | Что делает |
| --- | --- |
| `npm run build` | Production-сборка (собирает и service worker) |
| `npm start` | Запуск собранной версии, здесь работает PWA |
| `npm run lint` | ESLint |

Service worker в режиме `dev` отключён, чтобы не мешал кеш. Проверять установку
на телефон удобнее через `npm run build && npm start` или после деплоя на Vercel.

## Сканер штрихкодов

Кнопка со штрихкодом в карточке приёма пищи. Код читает ZXing (WebAssembly, `zxing-wasm`)
прямо в браузере, продукт ищется в Open Food Facts через `/api/foods/barcode/[code]`.
Использованные и введённые вручную продукты сохраняются в таблицу `foods` и в копию в браузере,
поэтому повторный скан работает без запроса к Open Food Facts.

Браузер даёт камеру только на `https` или `localhost`. Как проверить на телефоне:

- **Android, живая камера.** Включите отладку по USB, подключите телефон к компьютеру,
  откройте в Chrome на компьютере `chrome://inspect/#devices` → Port forwarding,
  добавьте `3000` → `localhost:3000`. На телефоне откройте http://localhost:3000.
- **iPhone и Android без кабеля.** Запустите `npm run build`, затем `npm start` и откройте
  `http://<IP компьютера>:3000` в той же сети Wi-Fi. Живой камеры не будет, но кнопка
  «Сфотографировать» и ввод цифр работают.
- **После деплоя на Vercel** (https) живая камера работает на обоих телефонах.

## Supabase

1. Создайте проект на https://supabase.com (бесплатный план).
2. Скопируйте `.env.example` в `.env.local` и заполните URL проекта и publishable key
   (Project Settings → API Keys).
3. Примените миграцию `supabase/migrations/20261220120000_initial_schema.sql`:
   либо вставьте её в SQL Editor и выполните, либо через CLI:
   ```powershell
   npx supabase login
   npx supabase link --project-ref <ref>
   npx supabase db push
   ```
   Доступ приложения к таблицам миграция выдаёт сама, от галочек проекта это не зависит.
4. Создайте пользователя: Authentication → Users → Add user → Create new user, с галочкой
   Auto Confirm User. Обязательно после миграции: профиль и приёмы пищи создаёт её триггер.
   Регистрации в приложении нет.
5. Выполните `supabase/seed.sql` в SQL Editor: он проставит цели 2190 ккал, Б170/Ж65/У230.
6. Перезапустите приложение и войдите на экране «Профиль»: там появятся цели из базы.

### Как сохраняются данные

Экран всегда работает с копией в браузере (`src/lib/store`), поэтому дневник открывается и
без интернета. Изменения встают в очередь и уходят в Supabase сразу или когда появится связь.
Записи с других устройств подтягиваются при открытии приложения и при возвращении в него.
Где сейчас данные, написано внизу дневника. Если один приём пищи удалили на одном устройстве,
а на другом в него добавили запись без интернета, удаление побеждает.

### Модель данных

| Таблица | Что хранит |
| --- | --- |
| `profiles` | Профиль и дневные цели (ккал, Б, Ж, У) |
| `households`, `household_members` | Домохозяйство. Сейчас у каждого своё из одного человека, создаётся при регистрации |
| `foods` | Продукты: общие (`owner_id` = null, из Open Food Facts / USDA) и свои. КБЖУ, клетчатка, сахар, соль на 100 г, состояние сырой / сухой / готовый |
| `recipes`, `recipe_items` | Свои рецепты и их состав в граммах |
| `meal_slots` | Свои приёмы пищи пользователя: название и порядок. При регистрации создаются Завтрак, Обед, Ужин, Перекус |
| `diary_entries` | Дневник: продукт или рецепт с граммами либо быстрая запись итогом. КБЖУ записи хранится всегда, исходный текст импорта в `source_text` |
| `pantry_items` | Запасы домохозяйства, остаток в граммах, порог «мало» |
| `pantry_moves` | Движения запасов (покупка, съел, выбросил, правка), кто взял. Остаток меняется только триггером отсюда |
| `pantry_reservations` | Резерв продуктов под запланированное блюдо (на будущее) |
| `shopping_list` | Список покупок домохозяйства |

Доступ закрыт RLS: дневник, профиль и рецепты видит только владелец,
запасы и список покупок видят члены домохозяйства.

## Выкладка на Vercel (доступ только для себя)

1. Импортируйте репозиторий: https://vercel.com/new. До первой сборки добавьте переменные
   `NEXT_PUBLIC_SUPABASE_URL` и `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (как в `.env.local`).
   Они встраиваются при сборке: после изменения нужен новый деплой.
2. Settings → Deployment Protection → Vercel Authentication: включите и выберите
   **All Deployments**. Вариант Standard Protection оставляет основной адрес открытым.
3. Устанавливайте приложение на телефон с главной страницы.

Чтобы установка и service worker работали за этой защитой, `src/app/layout.tsx` запрашивает
манифест с cookie (`crossOrigin="use-credentials"`) и регистрирует service worker с `type: "classic"`.

## Структура

```
messages/ru.json              строки интерфейса
src/app/(app)/page.tsx        дневник
src/components/diary          экран дневника: итог дня, карточки приёмов, диалоги
src/components/scanner        сканер: камера, фото, ввод цифр, граммы, свой продукт
src/components/sync           запуск синхронизации и строка её состояния
src/lib/store                 копия данных в браузере, очередь изменений, обмен с Supabase
src/lib/diary                 действия дневника
src/lib/foods                 продукты: штрихкоды, Open Food Facts, сохранение
src/app/api/foods/barcode     поиск продукта по штрихкоду
src/app/(app)/profile         вход, выход и цели из базы
src/components/profile        форма входа и карточка аккаунта
src/app/(app)/{pantry,shopping}  заглушки разделов
src/app/manifest.ts           манифест PWA
src/app/sw.ts                 service worker
src/app/serwist/[path]/route.ts  отдаёт /serwist/sw.js
src/components/layout         нижнее меню, заглушка страницы
src/components/ui             компоненты shadcn/ui
src/i18n/request.ts           настройка next-intl (сейчас только ru)
src/lib/nutrition.ts          типы КБЖУ, цели по умолчанию
src/lib/supabase              клиенты Supabase для браузера, сервера и proxy
src/proxy.ts                  обновление сессии Supabase
supabase/migrations           SQL-миграции
supabase/seed.sql             цели по умолчанию
```

## Новые компоненты shadcn/ui

```powershell
npx shadcn@latest add dialog input
```

## Языки

Все строки берутся из `messages/ru.json`. Чтобы добавить язык, создайте
`messages/lv.json` или `messages/en.json` с теми же ключами и выберите язык в
`src/i18n/request.ts`. Строки прямо в компонентах не пишем.
