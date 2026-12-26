create table public.crm_data (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  version bigint not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.crm_data enable row level security;
revoke all on public.crm_data from anon, authenticated;
grant select, insert, update on public.crm_data to authenticated;
create policy "read own" on public.crm_data for select to authenticated using ((select auth.uid()) = user_id);
create policy "insert own" on public.crm_data for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "update own" on public.crm_data for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
