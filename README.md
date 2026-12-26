# CRM

Клиенты и воронка сделок. Статический сайт на Vercel, вход и данные в Supabase.

- `index.html`, `style.css`, `app.js`: интерфейс
- `cloud.js`: вход, загрузка и сохранение данных
- `assistant.js`: чат с помощником
- `supabase/functions/assistant`: сервер помощника (OpenRouter). Публикуется в Supabase отдельно, не через Vercel. Секреты: `OPENROUTER_API_KEY`, по желанию `ASSISTANT_MODEL`
- `supabase/migrations`: таблицы и правила доступа (каждый видит только свои данные)

Сборка не нужна. В `cloud.js` лежит публичный ключ Supabase: он предназначен для браузера. Секретный ключ (`sb_secret_…`, `service_role`) сюда добавлять нельзя.
