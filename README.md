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
хранится в браузере (localStorage, ключ `pomona:diary:v1`), цели по умолчанию
2190 ккал, Б170/Ж65/У230. Когда подключим Supabase, данные переедут в базу.

Что уже умеет дневник: переключение дней, запись приёма итогом (ккал и БЖУ),
удаление записи, итог дня с отклонением от цели, свои приёмы пищи (добавить,
переименовать, удалить, перетащить за ручку вверх-вниз или через меню «Выше» / «Ниже»).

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
4. Войдите в приложение один раз (вход появится на следующем шаге), затем выполните
   `supabase/seed.sql` в SQL Editor: он проставит цели 2190 ккал, Б170/Ж65/У230.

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

## Структура

```
messages/ru.json              строки интерфейса
src/app/(app)/page.tsx        дневник
src/components/diary          экран дневника: итог дня, карточки приёмов, диалоги
src/lib/diary                 хранилище дневника (пока localStorage)
src/app/(app)/{pantry,shopping,profile}  заглушки разделов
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
