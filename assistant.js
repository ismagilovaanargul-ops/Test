'use strict';
// Чат с помощником. История живёт до обновления страницы, данные CRM читает сервер.
let chat = [], asking = false, draft = '';
const EXAMPLES = ['Какие сделки давно не двигаются?', 'С кем давно нет записей об общении?', 'Сколько успешных сделок в этом месяце?', 'Откуда приходят лучшие клиенты?'];

function assistantView() {
  return `<div class="chat"><div class="msgs" id="msgs" aria-live="polite">
  ${chat.length ? chat.map(m => `<div class="msg ${m.role}${m.failed ? ' failed' : ''}">${esc(m.content)}</div>`).join('')
    : `<div class="hello"><h1>Спросите о клиентах и сделках</h1><p>Помощник читает вашу CRM, но ничего в ней не меняет. Имена, сделки и заметки передаются в OpenRouter, телефоны и почта нет.</p><div class="btns">${EXAMPLES.map(q => `<button class="btn" data-act="example">${q}</button>`).join('')}</div></div>`}
  ${asking ? '<div class="msg assistant wait">Смотрю данные…</div>' : ''}</div>
  <form id="ask"><input id="question" aria-label="Вопрос помощнику" placeholder="Ваш вопрос" maxlength="2000" autocomplete="off" value="${esc(draft)}"><button class="btn main" ${asking ? 'disabled' : ''}>Спросить</button></form></div>`;
}

function showChat(focus) {
  if (view !== 'assistant' || !user) return;
  render(); $('#msgs').scrollTop = $('#msgs').scrollHeight;
  if (focus) { const q = $('#question'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
}

async function ask(text) {
  text = text.trim();
  if (!text || asking) return;
  const mine = chat; // после выхода из аккаунта chat заменяется, и поздний ответ отбрасывается
  mine.push({ role: 'user', content: text }); asking = true; draft = ''; showChat(true);
  let answer, code;
  for (let i = 0; i < 20 && unsaved(); i++) await new Promise(r => setTimeout(r, 250));
  if (mine !== chat) return;
  if (demo) answer = 'Это демо, ИИ здесь не подключён. После входа ответ выглядит примерно так:\n\nДольше всех без движения:\n- «Ремонт офиса», Борис Пример, 850 000 ₸: 16 дней на этапе «Переговоры»';
  else if (unsaved()) code = 'unsaved';
  else {
    const messages = mine.filter(m => !m.failed).slice(-11).map(m => ({ role: m.role, content: m.content.slice(0, 8000) }));
    const { data, error } = await sb.functions.invoke('assistant', { body: { messages, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone } });
    answer = data?.answer; code = data?.error ?? (error?.context?.status === 401 ? 'auth' : error?.context?.status ? 'ai' : 'net');
  }
  if (mine !== chat) return;
  asking = false;
  if (answer) mine.push({ role: 'assistant', content: answer });
  else {
    mine.at(-1).failed = true; // неотвеченный вопрос не уходит в следующий запрос
    mine.push({ role: 'assistant', failed: true, content: {
      no_key: 'Помощник ещё не подключён: добавьте ключ OpenRouter в секреты Supabase под именем OPENROUTER_API_KEY.',
      bad_key: 'OpenRouter не принял ключ. Проверьте его в секретах Supabase.', no_credit: 'На балансе OpenRouter закончились деньги или достигнут лимит ключа.',
      model: 'Модель сейчас недоступна с вашими настройками OpenRouter.', busy: 'Сервис перегружен. Попробуйте через минуту.',
      limit: 'На сегодня вопросы закончились: дневной лимит 150.', empty: 'В CRM пока нет данных. Добавьте клиента или сделку.',
      auth: 'Вход устарел. Выйдите и войдите снова.', unsaved: 'Последние изменения ещё не сохранились. Повторите вопрос, когда вверху появится «Сохранено».',
      net: 'Нет связи с сервером. Проверьте интернет.'
    }[code] ?? 'Не получилось получить ответ. Попробуйте ещё раз.' });
    draft = draft || text;
  }
  showChat(document.activeElement === document.body || document.activeElement?.id === 'question');
}

function resetChat() { chat = []; asking = false; draft = ''; }
actions.example = el => ask(el.textContent);
document.addEventListener('input', e => { if (e.target.id === 'question') draft = e.target.value; });
document.addEventListener('submit', e => { if (e.target.id === 'ask') { e.preventDefault(); ask(draft); } });
