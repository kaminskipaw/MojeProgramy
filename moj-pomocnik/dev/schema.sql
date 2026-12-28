create table public.helper_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  profile jsonb not null check (jsonb_typeof(profile) = 'object' and octet_length(profile::text) <= 262144),
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now()
);
alter table public.helper_profiles enable row level security;
revoke all on public.helper_profiles from public, anon, authenticated;
grant select,insert,update,delete on public.helper_profiles to authenticated;
create policy "owner_select" on public.helper_profiles for select to authenticated using ((select auth.uid()) = user_id);
create policy "owner_insert" on public.helper_profiles for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "owner_update" on public.helper_profiles for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "owner_delete" on public.helper_profiles for delete to authenticated using ((select auth.uid()) = user_id);