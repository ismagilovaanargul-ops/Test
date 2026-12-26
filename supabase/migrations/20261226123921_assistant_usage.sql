-- Общий дневной счётчик вопросов: ограничивает расходы на ИИ. Доступен только серверу.
create table public.assistant_usage (
  day date primary key,
  used integer not null default 0
);
alter table public.assistant_usage enable row level security;
revoke all on public.assistant_usage from anon, authenticated;
grant select, insert, update on public.assistant_usage to service_role;

create function public.take_assistant_slot(p_limit integer) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.assistant_usage as u (day, used) values (current_date, 1)
  on conflict (day) do update set used = u.used + 1 where u.used < p_limit;
  return found;
end $$;
revoke execute on function public.take_assistant_slot(integer) from public, anon, authenticated;
grant execute on function public.take_assistant_slot(integer) to service_role;
