'use strict';
// Публичный ключ: доступ к данным ограничивают правила RLS в базе.
const linkError = /[#&?]error(_code|_description)?=/.test(location.hash + location.search);
const sb = supabase.createClient('https://htpzgftwuhomhwjwhkca.supabase.co', 'sb_publishable_dm7RSwu4rxCT895GaCppVQ_7eHLKYlo');

let user = null, version = 0, sending = false, queued = false, failed = false, retry, recovery = false, demo = false;
const revs = new Set(); // метки наших записей: отличают потерянный ответ от чужого изменения
const unsaved = () => sending || queued || failed;
const status = t => { $('#sync').textContent = t; };
const fetchRow = () => sb.from('crm_data').select('data,version').maybeSingle();

async function push() {
  if (locked || !user || demo) return;
  clearTimeout(retry);
  if (sending) { queued = true; return; }
  sending = true;
  const owner = user.id;
  do {
    queued = false; failed = false; status('Сохраняю…');
    const rev = uid(); revs.add(rev);
    const row = { data: { ...db, rev }, version: version + 1, updated_at: new Date().toISOString() };
    const res = version
      ? await sb.from('crm_data').update(row).eq('user_id', owner).eq('version', version).select('version')
      : await sb.from('crm_data').insert({ ...row, user_id: owner }).select('version');
    if (user?.id !== owner) break;
    if (!res.error && res.data.length) { version++; status('Сохранено'); continue; }
    if (!res.error || res.error.code === '23505') {
      const cur = await fetchRow();
      if (user?.id !== owner) break;
      if (cur.data && revs.has(cur.data.data.rev)) { version = cur.data.version; queued = true; continue; }
      if (!cur.error) {
        locked = true; queued = false; status('Не сохранено');
        warn('Данные изменены на другом устройстве, последняя правка здесь не сохранена. Обновите страницу и внесите её ещё раз.');
        break;
      }
    }
    failed = true; queued = false; status('Нет связи, повторяю…');
    retry = setTimeout(push, 5000);
  } while (queued);
  sending = false;
}

function reset() {
  clearTimeout(retry); clearTimeout(toastTimer); $('#toast').hidden = true; // «Отменить» относится к прежним данным
  user = null; demo = false; version = 0; queued = failed = locked = false; db = blank(); view = 'board'; query = ''; status('');
  resetChat(); dirty = false; if (dlg.open) dlg.close(); dlg.innerHTML = '';
  $('#warn').hidden = true; $('#top').hidden = true;
}

async function enter(u) {
  reset(); user = u;
  $('#main').innerHTML = '<div class="empty">Загружаю…</div>';
  const { data, error } = await fetchRow();
  if (user !== u || recovery) return;
  if (error) { $('#main').innerHTML = '<div class="empty"><p>Не удалось загрузить данные. Проверьте интернет.</p><button class="btn main" data-act="reload">Повторить</button></div>'; return; }
  if (data) {
    const d = normalize(data.data);
    if (d) { db = d; version = data.version; }
    else { locked = true; warn('Данные в облаке не читаются. Они не тронуты, изменения не сохраняются.'); }
  }
  $('#top').hidden = false; render();
}

// Демо без входа: выдуманные данные только в памяти страницы, запросов к базе и ИИ нет
function startDemo() {
  reset(); demo = true; user = { id: 'demo', email: 'Демо-режим без аккаунта' };
  const ago = n => Date.now() - n * 864e5;
  const [s1, s2, s3, s4, won, lost] = db.stages.map(s => s.id);
  const client = (id, name, company, source, days, text) => ({ id, name, company, phone: '+7 700 000 00 00', email: id + '@example.com', source, created: ago(days + 5), log: [{ id: id + 'n', text, at: ago(days) }] });
  const deal = (id, title, clientId, amount, stageId, days) => ({ id, title, clientId, amount, stageId, note: '', created: ago(days + 3), moved: ago(days) });
  db.clients = [
    client('c1', 'Анна Пример', 'Кафе «Образец»', 'Instagram', 2, 'Обсудили меню и сроки'),
    client('c2', 'Борис Пример', 'ТОО «Макет»', 'Рекомендация', 16, 'Просил перезвонить после праздников'),
    client('c3', 'Вера Пример', '', 'Сайт', 5, 'Отправила список пожеланий'),
    client('c4', 'Глеб Пример', 'ИП «Проба»', 'Instagram', 1, 'Ждёт счёт')
  ];
  db.deals = [
    deal('d1', 'Дизайн меню', 'c1', 120000, s1, 0), deal('d2', 'Ремонт офиса', 'c2', 850000, s2, 16), deal('d3', 'Фотосъёмка', 'c3', 90000, s3, 5),
    deal('d4', 'Обслуживание сайта', 'c4', 240000, s4, 1), deal('d5', 'Вывеска', 'c1', 310000, won, 0), deal('d6', 'Реклама', 'c2', 150000, lost, 8)
  ];
  status('Демо: не сохраняется'); $('#top').hidden = false; render();
}

// Подтягивает правки с другого устройства, когда вкладка снова на экране
async function refresh() {
  const busy = () => !user || demo || unsaved() || locked || dlg.open || $('#top').hidden || document.activeElement?.matches('input,select');
  if (document.hidden || busy()) return;
  const v = version, u = user, { data } = await fetchRow();
  if (!data || busy() || u !== user || v !== version || data.version <= v) return;
  const d = normalize(data.data);
  if (d) { db = d; version = data.version; $('#toast').hidden = true; render(); }
}
document.addEventListener('visibilitychange', refresh);

function authView(mode = 'in', message = '') {
  const m = {
    in: ['Вход в CRM', 'Войти'], up: ['Регистрация', 'Зарегистрироваться'],
    forgot: ['Восстановление пароля', 'Отправить письмо'], recover: ['Новый пароль', 'Сохранить пароль']
  }[mode];
  const link = (to, text) => `<button type="button" class="link" data-act="auth" data-id="${to}">${text}</button>`;
  $('#top').hidden = true;
  $('#main').innerHTML = `<form id="auth" data-mode="${mode}"><h1>${m[0]}</h1>
  ${mode === 'recover' ? '' : field('Почта', 'email', '', 'type="email" required autocomplete="email"')}
  ${mode === 'forgot' ? '' : field(mode === 'in' ? 'Пароль' : 'Пароль, не короче 8 символов', 'password', '', `type="password" required ${mode === 'in' ? 'autocomplete="current-password"' : 'minlength="8" autocomplete="new-password"'}`)}
  <p id="authMsg" role="alert">${esc(message)}</p><button class="btn main">${m[1]}</button>
  ${mode === 'in' ? '<button type="button" class="btn" data-act="demo">Посмотреть без входа</button>' + link('up', 'Зарегистрироваться') + link('forgot', 'Забыли пароль?') : mode === 'recover' ? '' : link('in', 'Вернуться ко входу')}</form>`;
}

function authError(e) {
  return {
    invalid_credentials: 'Неверная почта или пароль.', email_not_confirmed: 'Сначала подтвердите почту по ссылке из письма.',
    weak_password: 'Пароль слишком простой. Придумайте другой.', same_password: 'Новый пароль совпадает со старым.',
    user_already_exists: 'Такой аккаунт уже есть. Войдите.', signup_disabled: 'Регистрация закрыта.',
    over_email_send_rate_limit: 'Слишком много писем подряд. Попробуйте через час.', over_request_rate_limit: 'Слишком много попыток. Подождите несколько минут.',
    email_address_not_authorized: 'На эту почту письма не отправляются. Используйте почту вашего аккаунта Supabase.'
  }[e.code] || (e.status ? 'Не получилось: ' + e.message : 'Нет связи с сервером. Проверьте интернет.');
}

document.addEventListener('submit', async e => {
  if (e.target.id !== 'auth') return;
  e.preventDefault();
  const f = e.target, mode = f.dataset.mode, btn = f.querySelector('.main'), email = f.email?.value.trim(), password = f.password?.value;
  btn.disabled = true; $('#authMsg').textContent = '';
  const home = location.origin + '/';
  const { data, error } = mode === 'in' ? await sb.auth.signInWithPassword({ email, password })
    : mode === 'up' ? await sb.auth.signUp({ email, password, options: { emailRedirectTo: home } })
    : mode === 'forgot' ? await sb.auth.resetPasswordForEmail(email, { redirectTo: home })
    : await sb.auth.updateUser({ password });
  if (!f.isConnected) return;
  btn.disabled = false;
  if (error) { $('#authMsg').textContent = authError(error); return; }
  if (mode === 'recover') { recovery = false; return enter(data.user); }
  if (mode === 'forgot' || (mode === 'up' && !data.session)) authView('in', 'Письмо отправлено. Откройте ссылку из него, затем войдите. Если письма нет, проверьте спам.');
});

actions.auth = el => authView(el.dataset.id);
actions.reload = () => location.reload();
actions.demo = startDemo;
actions.logout = async () => {
  if (demo) { reset(); return authView(); }
  if (unsaved() && !confirm('Последние изменения ещё не сохранены. Всё равно выйти?')) return;
  await sb.auth.signOut({ scope: 'local' });
};

// Внутри обработчика нельзя ждать запросы Supabase, поэтому работа откладывается
sb.auth.onAuthStateChange((event, session) => setTimeout(() => {
  if (event === 'PASSWORD_RECOVERY') { recovery = true; reset(); return authView('recover'); }
  if (!session) { recovery = false; reset(); return authView('in', event === 'INITIAL_SESSION' && linkError ? 'Ссылка из письма устарела. Запросите новую.' : ''); }
  if (!recovery && session.user.id !== user?.id) enter(session.user);
}));
