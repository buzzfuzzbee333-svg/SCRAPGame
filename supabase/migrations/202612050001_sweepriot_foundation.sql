-- SweepRiot initial foundation.
-- Apply to the existing SweepRiot Supabase project only.
create extension if not exists pgcrypto;
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  role text not null default 'member' check (role in ('member', 'admin')),
  created_at timestamptz not null default now()
);

create or replace function private.handle_new_user()
returns trigger language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(coalesce(new.email, ''), '@', 1)))
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;
drop trigger if exists on_auth_user_created_sweepriot on auth.users;
create trigger on_auth_user_created_sweepriot
after insert on auth.users for each row execute procedure private.handle_new_user();

create or replace function private.is_admin()
returns boolean language sql stable security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;
revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

create table if not exists public.platform_catalog (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  website_url text not null,
  description text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  schedule_timezone text,
  reset_rule jsonb,
  schedule_confidence text not null default 'unverified' check (schedule_confidence in ('unverified', 'estimated', 'verified')),
  schedule_source_url text,
  last_verified_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint platform_catalog_name_nonempty check (length(trim(name)) > 0),
  constraint platform_catalog_url_nonempty check (length(trim(website_url)) > 0)
);
create unique index if not exists platform_catalog_name_url_unique
on public.platform_catalog (lower(name), lower(website_url));

create table if not exists public.platform_submissions (
  id uuid primary key default gen_random_uuid(),
  submitted_by uuid not null references auth.users(id) on delete cascade,
  name text not null,
  website_url text not null,
  details text,
  review_status text not null default 'pending' check (review_status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint platform_submissions_name_nonempty check (length(trim(name)) > 0),
  constraint platform_submissions_url_nonempty check (length(trim(website_url)) > 0)
);

create table if not exists public.user_platforms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  platform_id uuid references public.platform_catalog(id) on delete restrict,
  custom_name text,
  custom_website_url text,
  created_at timestamptz not null default now(),
  constraint user_platforms_one_source check (
    (platform_id is not null and custom_name is null and custom_website_url is null)
    or (platform_id is null and length(trim(custom_name)) > 0 and length(trim(custom_website_url)) > 0)
  )
);
create unique index if not exists user_platforms_catalog_unique
on public.user_platforms (user_id, platform_id) where platform_id is not null;

create table if not exists public.claim_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  user_platform_id uuid not null references public.user_platforms(id) on delete cascade,
  claimed_at timestamptz not null default now(),
  notes text
);
create index if not exists claim_records_user_time_idx on public.claim_records (user_id, claimed_at desc);

create table if not exists public.balance_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  user_platform_id uuid not null references public.user_platforms(id) on delete cascade,
  currency_kind text not null check (currency_kind in ('promotional', 'nonredeemable', 'cash')),
  amount numeric(14, 2) not null check (amount >= 0),
  captured_at timestamptz not null default now(),
  notes text
);

-- Privileged database work stays in the non-exposed private schema.
create or replace function private.review_platform_submission(p_submission_id uuid, p_decision text)
returns void language plpgsql security definer
set search_path = ''
as $$
declare submission public.platform_submissions%rowtype;
begin
  if auth.uid() is null or not private.is_admin() then
    raise exception 'Administrator permission required';
  end if;
  if p_decision not in ('approve', 'reject') then
    raise exception 'Decision must be approve or reject';
  end if;
  select * into submission
  from public.platform_submissions
  where id = p_submission_id
  for update;
  if not found or submission.review_status <> 'pending' then
    raise exception 'Pending submission not found';
  end if;

  if p_decision = 'approve' then
    insert into public.platform_catalog (name, website_url, description, status, created_by)
    values (submission.name, submission.website_url, submission.details, 'approved', submission.submitted_by)
    on conflict do nothing;
  end if;

  update public.platform_submissions
  set review_status = case when p_decision = 'approve' then 'approved' else 'rejected' end,
      reviewed_by = auth.uid(), reviewed_at = now()
  where id = p_submission_id;
end;
$$;
revoke all on function private.review_platform_submission(uuid, text) from public, anon;
grant execute on function private.review_platform_submission(uuid, text) to authenticated;

-- Public RPC is SECURITY INVOKER; authorization and privileged writes occur privately.
create or replace function public.review_platform_submission(p_submission_id uuid, p_decision text)
returns void language sql security invoker
set search_path = ''
as $$
  select private.review_platform_submission(p_submission_id, p_decision);
$$;

alter table public.profiles enable row level security;
alter table public.platform_catalog enable row level security;
alter table public.platform_submissions enable row level security;
alter table public.user_platforms enable row level security;
alter table public.claim_records enable row level security;
alter table public.balance_snapshots enable row level security;

drop policy if exists "profiles_read_self_or_admin" on public.profiles;
create policy "profiles_read_self_or_admin" on public.profiles for select to authenticated
using (id = (select auth.uid()) or private.is_admin());

drop policy if exists "catalog_read_approved_or_admin" on public.platform_catalog;
create policy "catalog_read_approved_or_admin" on public.platform_catalog for select to authenticated
using (status = 'approved' or private.is_admin());
drop policy if exists "catalog_admin_insert" on public.platform_catalog;
create policy "catalog_admin_insert" on public.platform_catalog for insert to authenticated
with check (private.is_admin());
drop policy if exists "catalog_admin_update" on public.platform_catalog;
create policy "catalog_admin_update" on public.platform_catalog for update to authenticated
using (private.is_admin()) with check (private.is_admin());
drop policy if exists "catalog_admin_delete" on public.platform_catalog;
create policy "catalog_admin_delete" on public.platform_catalog for delete to authenticated
using (private.is_admin());

drop policy if exists "submissions_insert_own" on public.platform_submissions;
create policy "submissions_insert_own" on public.platform_submissions for insert to authenticated
with check (submitted_by = (select auth.uid()) and review_status = 'pending');
drop policy if exists "submissions_read_own_or_admin" on public.platform_submissions;
create policy "submissions_read_own_or_admin" on public.platform_submissions for select to authenticated
using (submitted_by = (select auth.uid()) or private.is_admin());
drop policy if exists "submissions_admin_update" on public.platform_submissions;
create policy "submissions_admin_update" on public.platform_submissions for update to authenticated
using (private.is_admin()) with check (private.is_admin());

drop policy if exists "user_platforms_owner_all" on public.user_platforms;
create policy "user_platforms_owner_all" on public.user_platforms for all to authenticated
using (user_id = (select auth.uid()))
with check (
  user_id = (select auth.uid())
  and (platform_id is null or exists (
    select 1 from public.platform_catalog pc
    where pc.id = platform_id and pc.status = 'approved'
  ))
);

drop policy if exists "claim_records_owner_all" on public.claim_records;
create policy "claim_records_owner_all" on public.claim_records for all to authenticated
using (user_id = (select auth.uid()) and exists (
  select 1 from public.user_platforms up where up.id = user_platform_id and up.user_id = (select auth.uid())
))
with check (user_id = (select auth.uid()) and exists (
  select 1 from public.user_platforms up where up.id = user_platform_id and up.user_id = (select auth.uid())
));

drop policy if exists "balance_snapshots_owner_all" on public.balance_snapshots;
create policy "balance_snapshots_owner_all" on public.balance_snapshots for all to authenticated
using (user_id = (select auth.uid()) and exists (
  select 1 from public.user_platforms up where up.id = user_platform_id and up.user_id = (select auth.uid())
))
with check (user_id = (select auth.uid()) and exists (
  select 1 from public.user_platforms up where up.id = user_platform_id and up.user_id = (select auth.uid())
));

grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.platform_catalog to authenticated;
grant select, insert, update on public.platform_submissions to authenticated;
grant select, insert, update, delete on public.user_platforms to authenticated;
grant select, insert, update, delete on public.claim_records to authenticated;
grant select, insert, update, delete on public.balance_snapshots to authenticated;
grant execute on function public.review_platform_submission(uuid, text) to authenticated;
revoke all on function public.review_platform_submission(uuid, text) from public, anon;

-- This pre-existing event-trigger helper is internal, not an application RPC.
revoke all on function public.rls_auto_enable() from public, anon, authenticated;
