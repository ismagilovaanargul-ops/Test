// Готовит сводку CRM для модели. Итоги считает код, а не модель. Телефоны и почта не передаются.
const MAX = 1500;
const cut = (s, n) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n) + '…' : s; };

export function buildFacts(data, timeZone, now = Date.now()) {
  const fmt = new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const day = t => t ? fmt.format(new Date(t)) : null;
  const ago = t => t ? Math.max(0, Math.round((Date.parse(day(now)) - Date.parse(day(t))) / 864e5)) : null;
  const clients = data.clients ?? [], deals = data.deals ?? [], stages = data.stages ?? [];
  const stage = new Map(stages.map(s => [s.id, s])), client = new Map(clients.map(c => [c.id, c]));
  const kind = d => stage.get(d.stageId)?.kind ?? 'open';
  const add = (o, key, d) => { const x = o[key] ??= { сделок: 0, сумма: 0 }; x.сделок++; x.сумма = Math.round((x.сумма + (d.amount || 0)) * 100) / 100; };

  const byStage = Object.fromEntries(stages.map(s => [s.name, { сделок: 0, сумма: 0 }]));
  const open = {}, won = {}, lost = {}, bySource = {}, perClient = new Map();
  for (const d of deals) {
    const k = kind(d), month = day(d.moved)?.slice(0, 7), c = client.get(d.clientId);
    add(byStage, stage.get(d.stageId)?.name ?? '?', d);
    if (k === 'open') add(open, 'итого', d);
    if (k === 'won') { add(won, month, d); add(won, 'за всё время', d); add(bySource, c?.source || 'не указан', d); }
    if (k === 'lost') { add(lost, month, d); add(lost, 'за всё время', d); }
    if (c) { const p = perClient.get(c.id) ?? {}; add(p, k, d); perClient.set(c.id, p); }
  }

  const last = c => Math.max(0, ...(c.log ?? []).map(n => n.at || 0));
  const dealRows = [...deals].sort((a, b) => (kind(b) === 'open') - (kind(a) === 'open') || b.moved - a.moved);
  const activeIds = new Set(deals.filter(d => kind(d) === 'open').map(d => d.clientId));
  const clientRows = [...clients].sort((a, b) => activeIds.has(b.id) - activeIds.has(a.id) || Math.max(last(b), b.created) - Math.max(last(a), a.created));
  const none = { сделок: 0, сумма: 0 };

  return {
    сегодня: day(now), валюта: data.currency,
    итоги: { всего_клиентов: clients.length, всего_сделок: deals.length, в_работе: open.итого ?? none, по_этапам: byStage,
      успешно_по_месяцам: won, отказы_по_месяцам: lost, успешно_по_источникам_клиентов: bySource },
    не_вошло_в_списки: { клиентов: Math.max(0, clients.length - MAX), сделок: Math.max(0, deals.length - MAX) },
    клиенты: clientRows.slice(0, MAX).map(c => {
      const p = perClient.get(c.id) ?? {}, t = last(c);
      return { имя: cut(c.name, 200), компания: cut(c.company, 200) || undefined, источник: cut(c.source, 200) || undefined, добавлен: day(c.created),
        последняя_запись_общения: day(t), дней_без_записей: ago(t), сделки: { в_работе: p.open ?? none, успешно: p.won ?? none, отказ: p.lost ?? none },
        записи: [...(c.log ?? [])].sort((a, b) => b.at - a.at).slice(0, 5).map(n => ({ дата: day(n.at), текст: cut(n.text, 300) })) };
    }),
    сделки: dealRows.slice(0, MAX).map(d => ({ название: cut(d.title, 200), клиент: cut(client.get(d.clientId)?.name, 200) || 'не указан', сумма: d.amount,
      этап: stage.get(d.stageId)?.name, состояние: { open: 'в работе', won: 'успешно', lost: 'отказ' }[kind(d)], создана: day(d.created),
      на_этапе_с: day(d.moved), дней_на_этапе: ago(d.moved), заметка: cut(d.note, 300) || undefined }))
  };
}
