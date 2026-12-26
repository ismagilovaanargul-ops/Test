'use strict';
const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const CURRENCIES = ['₸', '₽', 'сом', 'сум', '$', '€'];

function blank() {
  return { currency: '₸', clients: [], deals: [], stages: [
    ['Новая заявка','open'], ['Переговоры','open'], ['Предложение отправлено','open'],
    ['Ждём оплату','open'], ['Успешно','won'], ['Отказ','lost']
  ].map(([name, kind]) => ({ id: uid(), name, kind })) };
}

// Приводит данные из файла или хранилища к ожидаемому виду; null — это не данные CRM.
function normalize(d) {
  if (!d || !Array.isArray(d.clients) || !Array.isArray(d.deals) || !Array.isArray(d.stages)) return null;
  const str = v => v == null ? '' : String(v), time = v => Number(v) > 0 ? Number(v) : Date.now();
  const objs = a => a.filter(x => x && typeof x === 'object');
  const stages = objs(d.stages).map(s => ({ id: str(s.id) || uid(), name: str(s.name) || 'Этап', kind: ['open','won','lost'].includes(s.kind) ? s.kind : 'open' }));
  for (const [kind, name] of [['won','Успешно'],['lost','Отказ']]) if (!stages.some(s => s.kind === kind)) stages.push({ id: uid(), name, kind });
  if (!stages.some(s => s.kind === 'open')) stages.unshift({ id: uid(), name: 'Новая заявка', kind: 'open' });
  const clients = objs(d.clients).map(c => ({ id: str(c.id) || uid(), name: str(c.name) || 'Без имени', company: str(c.company), phone: str(c.phone), email: str(c.email), source: str(c.source), created: time(c.created),
    log: Array.isArray(c.log) ? objs(c.log).map(n => ({ id: str(n.id) || uid(), text: str(n.text), at: time(n.at) })) : [] }));
  const cid = new Set(clients.map(c => c.id)), sid = new Set(stages.map(s => s.id));
  const deals = objs(d.deals).map(x => ({ id: str(x.id) || uid(), title: str(x.title) || 'Сделка', clientId: cid.has(str(x.clientId)) ? str(x.clientId) : '', amount: Math.max(0, Number(x.amount) || 0),
    stageId: sid.has(str(x.stageId)) ? str(x.stageId) : stages[0].id, note: str(x.note), created: time(x.created), moved: time(x.moved) }));
  return { currency: CURRENCIES.includes(d.currency) ? d.currency : '₸', stages, clients, deals };
}

let locked = false, view = 'board', query = '', dirty = false, toastTimer;
let db = blank();

function warn(text) { $('#warn').textContent = text; $('#warn').hidden = false; }
// push() из cloud.js отправляет данные в Supabase
function save() { push(); render(); }

const stageOf = d => db.stages.find(s => s.id === d.stageId) || db.stages[0];
const clientOf = d => db.clients.find(c => c.id === d.clientId);
const money = n => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(n) + ' ' + db.currency;
const total = a => a.reduce((s, d) => s + d.amount, 0);
const date = t => new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });
const has = (...f) => f.join(' ').toLowerCase().includes(query.trim().toLowerCase());
function age(t) {
  const start = x => new Date(x).setHours(0, 0, 0, 0);
  const n = Math.max(0, Math.round((start(Date.now()) - start(t)) / 864e5));
  return n ? n + ' дн. на этапе' : 'сегодня';
}
const searchBox = label => `<input class="search" id="q" type="search" placeholder="${label}" aria-label="${label}" value="${esc(query)}">`;

function render() {
  document.querySelectorAll('nav button').forEach(b => b.dataset.id === view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  const q = $('#q'), focus = q && document.activeElement === q ? q.selectionStart : null;
  const left = $('.board')?.scrollLeft;
  $('#main').innerHTML = { board: boardView, clients: clientsView, assistant: assistantView, settings: settingsView }[view]();
  if (left && $('.board')) $('.board').scrollLeft = left;
  if (focus !== null && $('#q')) { $('#q').focus(); $('#q').setSelectionRange(focus, focus); }
}

function boardView() {
  const m = new Date(), first = new Date(m.getFullYear(), m.getMonth(), 1).getTime();
  const open = db.deals.filter(d => stageOf(d).kind === 'open');
  const won = db.deals.filter(d => stageOf(d).kind === 'won' && d.moved >= first);
  const shown = db.deals.filter(d => { const c = clientOf(d); return has(d.title, c?.name, c?.company, c?.phone); });
  return `<div class="bar"><span class="stat">В работе <b>${money(total(open))}</b></span><span class="stat">Успешно в этом месяце <b>${money(total(won))}</b></span>${searchBox('Найти сделку')}</div>
  <div class="board">${db.stages.map(s => {
    const list = shown.filter(d => d.stageId === s.id).sort((a, b) => b.moved - a.moved);
    return `<section class="lane ${s.kind}" data-stage="${esc(s.id)}"><header><h2>${esc(s.name)} <span>${list.length}</span></h2><div class="sum">${money(total(list))}</div></header>
    <div class="cards">${list.map(d => { const c = clientOf(d); return `<article class="card" draggable="true" tabindex="0" role="button" data-act="deal" data-id="${esc(d.id)}"><h3>${esc(d.title)}</h3>${c ? `<p>${esc(c.name)}${c.company ? ', ' + esc(c.company) : ''}</p>` : ''}<div class="row"><b>${money(d.amount)}</b><span>${s.kind === 'open' ? age(d.moved) : date(d.moved)}</span></div></article>`; }).join('')}
    ${s.kind === 'open' ? `<button class="add" data-act="deal" data-stage="${esc(s.id)}">+ Добавить сделку</button>` : ''}</div></section>`; }).join('')}</div>`;
}

function clientsView() {
  const list = db.clients.filter(c => has(c.name, c.company, c.phone, c.email, c.source)).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  return `<div class="bar"><span class="stat">Клиентов <b>${db.clients.length}</b></span>${searchBox('Найти клиента')}</div>
  <div class="tablewrap">${list.length ? `<table><thead><tr><th>Имя</th><th>Компания</th><th>Телефон</th><th>Почта</th><th>Источник</th><th class="num">Сделки в работе</th><th class="num">Успешно, всего</th></tr></thead><tbody>${list.map(c => {
    const ds = db.deals.filter(d => d.clientId === c.id);
    return `<tr><td><button class="link" data-act="client" data-id="${esc(c.id)}">${esc(c.name)}</button></td><td>${esc(c.company)}</td><td>${esc(c.phone)}</td><td>${esc(c.email)}</td><td>${esc(c.source)}</td><td class="num">${ds.filter(d => stageOf(d).kind === 'open').length}</td><td class="num">${money(total(ds.filter(d => stageOf(d).kind === 'won')))}</td></tr>`; }).join('')}</tbody></table>`
  : db.clients.length ? '<div class="empty">Никого не нашли. Измените запрос.</div>'
  : '<div class="empty"><p>Здесь появятся ваши клиенты с контактами, заметками и сделками.</p><button class="btn main" data-act="client">Добавить первого клиента</button></div>'}</div>`;
}

function settingsView() {
  const opens = db.stages.filter(s => s.kind === 'open');
  return `<div class="settings">
  <section><h2>Этапы воронки</h2><p>Измените названия и порядок под свою работу.</p>
  ${db.stages.map(s => { const i = opens.indexOf(s), n = esc(s.name), id = esc(s.id); return `<div class="stage"><input data-rename="${id}" value="${n}" maxlength="60" aria-label="Название этапа">${s.kind === 'open' ? `<button class="btn" data-act="up" data-id="${id}" aria-label="Поднять: ${n}" ${i ? '' : 'disabled'}>↑</button><button class="btn" data-act="down" data-id="${id}" aria-label="Опустить: ${n}" ${i < opens.length - 1 ? '' : 'disabled'}>↓</button><button class="btn danger" data-act="delStage" data-id="${id}">Удалить</button>` : ''}</div>`; }).join('')}
  <button class="btn" data-act="addStage">Добавить этап</button></section>
  <section><h2>Валюта</h2><p>Меняется только знак, суммы не пересчитываются.</p><select id="currency" aria-label="Валюта" style="width:140px">${CURRENCIES.map(c => `<option ${c === db.currency ? 'selected' : ''}>${c}</option>`).join('')}</select></section>
  <section><h2>Резервная копия</h2><p>Данные хранятся в облаке. Копия пригодится, если что-то удалили по ошибке или переносите данные из старой версии CRM.</p>
  <div class="btns"><button class="btn main" data-act="backup">Скачать копию</button><button class="btn" data-act="restore">Загрузить копию</button></div></section>
  <section><h2>Выгрузка в Excel</h2><p>Таблицы в формате CSV.</p><div class="btns"><button class="btn" data-act="csvClients">Клиенты</button><button class="btn" data-act="csvDeals">Сделки</button></div></section>
  <section><h2>Аккаунт</h2><p>${esc(user?.email)}</p><button class="btn" data-act="logout">Выйти</button></section></div>`;
}

const dlg = $('#dlg');
function openDialog(html) { dlg.innerHTML = html; dirty = false; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }
const mayLeave = () => !dirty || confirm('Закрыть без сохранения?');
function closeDialog() { if (mayLeave()) { dirty = false; dlg.close(); } }
const field = (label, name, value, attrs = '', cls = '') => `<label class="${cls}">${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
const foot = (id, del) => `<div class="foot wide">${id ? `<button type="button" class="btn danger" data-act="${del}" data-id="${esc(id)}">Удалить</button>` : ''}<span class="gap"></span><button type="button" class="btn" data-act="close">Отмена</button><button class="btn main">Сохранить</button></div>`;

function dealDialog(id, stageId, clientId) {
  const d = db.deals.find(x => x.id === id) || { title: '', amount: '', note: '', stageId: stageId || db.stages[0].id, clientId: clientId || '' };
  const clients = [...db.clients].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  openDialog(`<form data-kind="deal" data-id="${esc(d.id)}"><h2 class="wide" id="dlgTitle">${d.id ? 'Сделка' : 'Новая сделка'}</h2>
  ${field('Название', 'title', d.title, 'required maxlength="200" autofocus placeholder="Что продаёте или делаете"', 'wide')}
  <label>Клиент<select name="clientId"><option value="">Не выбран</option><option value="+">+ Новый клиент</option>${clients.map(c => `<option value="${esc(c.id)}" ${c.id === d.clientId ? 'selected' : ''}>${esc(c.name)}${c.company ? ', ' + esc(c.company) : ''}</option>`).join('')}</select></label>
  ${field('Сумма, ' + db.currency, 'amount', d.amount, 'type="number" min="0" step="0.01" inputmode="decimal"')}
  <div class="wide" id="newClient" hidden><div style="display:grid;grid-template-columns:1fr 1fr;gap:14px">${field('Имя клиента', 'newName', '', 'maxlength="200"')}${field('Телефон', 'newPhone', '', 'type="tel" maxlength="50"')}</div></div>
  <label class="wide">Этап<select name="stageId">${db.stages.map(s => `<option value="${esc(s.id)}" ${s.id === d.stageId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
  <label class="wide">Заметка<textarea name="note">${esc(d.note)}</textarea></label>${foot(d.id, 'delDeal')}</form>`);
}

function clientDialog(id) {
  const c = db.clients.find(x => x.id === id) || { name: '', company: '', phone: '', email: '', source: '' };
  const deals = db.deals.filter(d => c.id && d.clientId === c.id).sort((a, b) => b.moved - a.moved);
  openDialog(`<form data-kind="client" data-id="${esc(c.id)}"><h2 class="wide" id="dlgTitle">${c.id ? 'Клиент' : 'Новый клиент'}</h2>
  ${field('Имя', 'name', c.name, 'required maxlength="200" autofocus')}${field('Компания', 'company', c.company, 'maxlength="200"')}
  ${field('Телефон', 'phone', c.phone, 'type="tel" maxlength="50"')}${field('Почта', 'email', c.email, 'type="email" maxlength="200"')}
  ${field('Откуда пришёл', 'source', c.source, 'maxlength="200" placeholder="Например: Instagram, рекомендация"', 'wide')}
  ${c.id ? `<section class="wide"><h3>Сделки</h3><ul class="list">${deals.map(d => `<li><button type="button" class="link" data-act="deal" data-id="${esc(d.id)}">${esc(d.title)}</button><span>${esc(stageOf(d).name)}, ${money(d.amount)}</span></li>`).join('')}</ul><button type="button" class="btn small" data-act="deal" data-client="${esc(c.id)}">Добавить сделку</button></section>
  <section class="wide"><h3>История общения</h3><div class="addnote"><input id="noteText" aria-label="Новая запись" placeholder="О чём договорились"><button type="button" class="btn" data-act="addNote" data-id="${esc(c.id)}">Записать</button></div><ul class="list" id="log">${logHtml(c)}</ul></section>` : ''}
  ${foot(c.id, 'delClient')}</form>`);
}
const logHtml = c => [...c.log].sort((a, b) => b.at - a.at).map(n => `<li><span class="pre">${esc(n.text)}</span><time>${date(n.at)}</time></li>`).join('');

function addNote(id) {
  const c = db.clients.find(x => x.id === id), input = $('#noteText'), text = input.value.trim();
  if (!c || !text) return input.focus();
  c.log.push({ id: uid(), text, at: Date.now() });
  save(); $('#log').innerHTML = logHtml(c); input.value = ''; input.focus();
}

function toast(text, undo) {
  clearTimeout(toastTimer);
  const t = $('#toast'); t.textContent = text; t.hidden = false;
  if (undo) { const b = document.createElement('button'); b.textContent = 'Отменить'; b.onclick = () => { undo(); t.hidden = true; }; t.append(b); }
  toastTimer = setTimeout(() => t.hidden = true, undo ? 10000 : 4000);
}

function moveDeal(d, stageId) { if (d.stageId !== stageId) { d.stageId = stageId; d.moved = Date.now(); } }

function download(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-'); };
function csv(name, rows) {
  const cell = v => { let s = typeof v === 'number' ? String(v).replace('.', ',') : String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^\+[\d\s()-]+$/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  download(`${name}-${today()}.csv`, '\ufeff' + rows.map(r => r.map(cell).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
}

const actions = {
  view(el) { view = el.dataset.id; query = ''; render(); },
  deal(el) { if (mayLeave()) dealDialog(el.dataset.id, el.dataset.stage, el.dataset.client); },
  client(el) { clientDialog(el.dataset.id); },
  close: closeDialog,
  addNote(el) { addNote(el.dataset.id); },
  delDeal(el) {
    const d = db.deals.find(x => x.id === el.dataset.id); dirty = false; dlg.close(); if (!d) return;
    db.deals = db.deals.filter(x => x !== d); save();
    toast('Сделка удалена', () => { db.deals.push(d); db = normalize(db); save(); });
  },
  delClient(el) {
    const c = db.clients.find(x => x.id === el.dataset.id); dirty = false; dlg.close(); if (!c) return;
    const ids = db.deals.filter(d => d.clientId === c.id).map(d => d.id);
    db.deals.forEach(d => { if (d.clientId === c.id) d.clientId = ''; });
    db.clients = db.clients.filter(x => x !== c); save();
    toast(ids.length ? 'Клиент удалён, его сделки остались в воронке' : 'Клиент удалён', () => { db.clients.push(c); db.deals.forEach(d => { if (ids.includes(d.id) && !d.clientId) d.clientId = c.id; }); save(); });
  },
  addStage() {
    const at = db.stages.reduce((n, s, i) => s.kind === 'open' ? i + 1 : n, 0), s = { id: uid(), name: 'Новый этап', kind: 'open' };
    db.stages.splice(at, 0, s); save();
    const i = document.querySelector(`[data-rename="${s.id}"]`); i.focus(); i.select();
  },
  up(el) { shift(el.dataset.id, -1); }, down(el) { shift(el.dataset.id, 1); },
  delStage(el) {
    const id = el.dataset.id;
    if (db.stages.filter(s => s.kind === 'open').length < 2) return toast('Нужен хотя бы один рабочий этап');
    if (db.deals.some(d => d.stageId === id)) return toast('На этом этапе есть сделки. Сначала перенесите их.');
    const i = db.stages.findIndex(s => s.id === id), [s] = db.stages.splice(i, 1); save();
    toast('Этап удалён', () => { db.stages.splice(i, 0, s); save(); });
  },
  backup() { download(`crm-копия-${today()}.json`, JSON.stringify(db, null, 1), 'application/json'); },
  restore() { $('#file').click(); },
  csvClients() { csv('клиенты', [['Имя','Компания','Телефон','Почта','Источник','Добавлен'], ...db.clients.map(c => [c.name, c.company, c.phone, c.email, c.source, date(c.created)])]); },
  csvDeals() { csv('сделки', [['Название','Клиент','Компания','Сумма','Этап','Создана','Заметка'], ...db.deals.map(d => { const c = clientOf(d); return [d.title, c?.name, c?.company, d.amount, stageOf(d).name, date(d.created), d.note]; })]); }
};
function shift(id, step) {
  const open = db.stages.filter(s => s.kind === 'open'), i = open.findIndex(s => s.id === id), other = open[i + step];
  if (!other) return;
  const a = db.stages.indexOf(open[i]), b = db.stages.indexOf(other);
  [db.stages[a], db.stages[b]] = [db.stages[b], db.stages[a]]; save();
}

document.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (el) actions[el.dataset.act](el); });
document.addEventListener('keydown', e => {
  if (e.target.matches('.card') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); actions.deal(e.target); }
  if (e.target.id === 'noteText' && e.key === 'Enter') { e.preventDefault(); $('[data-act=addNote]').click(); }
});
document.addEventListener('input', e => {
  if (e.target.id === 'q') { query = e.target.value; render(); }
  if (dlg.contains(e.target)) dirty = true;
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.rename) { const s = db.stages.find(x => x.id === t.dataset.rename); if (s && t.value.trim()) { s.name = t.value.trim(); push(); } else if (s) t.value = s.name; }
  if (t.id === 'currency') { db.currency = t.value; save(); }
  if (t.name === 'clientId') { const on = t.value === '+'; $('#newClient').hidden = !on; t.form.newName.required = on; if (on) t.form.newName.focus(); }
});
dlg.addEventListener('cancel', e => { e.preventDefault(); closeDialog(); });
dlg.addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target, v = Object.fromEntries([...new FormData(f)].map(([k, x]) => [k, x.trim()])), id = f.dataset.id, now = Date.now();
  const bad = [...f.elements].find(x => x.required && !x.value.trim()); // одни пробелы
  if (bad) { bad.value = ''; bad.reportValidity(); return; }
  if (f.dataset.kind === 'client') {
    let c = db.clients.find(x => x.id === id);
    if (!c) db.clients.push(c = { id: uid(), created: now, log: [] });
    Object.assign(c, { name: v.name, company: v.company, phone: v.phone, email: v.email, source: v.source });
    const pending = $('#noteText')?.value.trim();
    if (pending) c.log.push({ id: uid(), text: pending, at: now });
  } else {
    if (v.clientId === '+') { const c = { id: uid(), name: v.newName, company: '', phone: v.newPhone, email: '', source: '', created: now, log: [] }; db.clients.push(c); v.clientId = c.id; }
    let d = db.deals.find(x => x.id === id);
    if (!d) db.deals.push(d = { id: uid(), created: now, moved: now, stageId: v.stageId });
    moveDeal(d, v.stageId);
    Object.assign(d, { title: v.title, clientId: v.clientId, amount: Number(v.amount) || 0, note: v.note });
  }
  dirty = false; dlg.close(); save(); toast('Сохранено');
});

let dragged = null;
const clearOver = () => document.querySelectorAll('.over').forEach(x => x.classList.remove('over'));
document.addEventListener('dragstart', e => { const c = e.target.closest?.('.card'); if (!c) return; dragged = c.dataset.id; e.dataTransfer.setData('text/plain', dragged); e.dataTransfer.effectAllowed = 'move'; c.classList.add('drag'); });
document.addEventListener('dragover', e => { const l = e.target.closest?.('.lane'); if (!dragged) return; clearOver(); if (l) { e.preventDefault(); l.classList.add('over'); } });
document.addEventListener('drop', e => { const l = e.target.closest?.('.lane'), d = db.deals.find(x => x.id === dragged); dragged = null; if (l && d) { e.preventDefault(); moveDeal(d, l.dataset.stage); save(); } });
document.addEventListener('dragend', () => { dragged = null; clearOver(); document.querySelectorAll('.drag').forEach(x => x.classList.remove('drag')); });

$('#file').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  let d = null; try { d = normalize(JSON.parse(await f.text())); } catch {}
  if (!d) return toast('Это не резервная копия CRM');
  if (!confirm(`Заменить текущие данные копией? В копии клиентов: ${d.clients.length}, сделок: ${d.deals.length}.`)) return;
  const old = db, wasLocked = locked; db = d; locked = false; $('#warn').hidden = true; save();
  toast('Копия загружена', wasLocked ? null : () => { db = old; save(); });
});
window.addEventListener('beforeunload', e => { if ((dlg.open && dirty) || unsaved()) e.preventDefault(); });
