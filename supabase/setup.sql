-- ============================================================
-- رويال فيو: إعداد قاعدة البيانات على Supabase
-- انسخ هذا الملف كله والصقه في SQL Editor ثم اضغط Run (مرة وحدة بس)
-- ============================================================

-- 1) جدول البيانات: كل سجل بالبرنامج سطر واحد
create table if not exists public.rv_docs (
  path text primary key,
  col text not null,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists rv_docs_col_idx on public.rv_docs (col);
alter table public.rv_docs replica identity full;

-- 2) الحسابات المسموح لها تدخل البرنامج
create table if not exists public.rv_members (
  uid uuid primary key references auth.users (id) on delete cascade,
  is_admin boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 3) دوال الصلاحيات
create or replace function public.rv_is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.rv_members where uid = auth.uid() and active);
$$;

create or replace function public.rv_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.rv_members where uid = auth.uid() and active and is_admin);
$$;

-- هل النظام فارغ؟ (أول واحد يدخل يصير المدير)
create or replace function public.rv_status() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('empty', not exists (select 1 from public.rv_members));
$$;

create or replace function public.rv_claim_admin() returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  lock table public.rv_members in exclusive mode;
  if exists (select 1 from public.rv_members) then return false; end if;
  insert into public.rv_members (uid, is_admin, active) values (auth.uid(), true, true);
  return true;
end $$;

create or replace function public.rv_add_member(p_uid uuid, p_admin boolean, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.rv_is_admin() then raise exception 'not allowed'; end if;
  insert into public.rv_members (uid, is_admin, active) values (p_uid, p_admin, p_active)
  on conflict (uid) do update set is_admin = excluded.is_admin, active = excluded.active;
end $$;

create or replace function public.rv_set_member(p_uid uuid, p_active boolean, p_admin boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.rv_is_admin() then raise exception 'not allowed'; end if;
  if p_uid = auth.uid() and (not p_active or not p_admin) then raise exception 'cannot demote yourself'; end if;
  update public.rv_members set active = p_active, is_admin = p_admin where uid = p_uid;
end $$;

create or replace function public.rv_set_password(p_uid uuid, p_password text) returns void
language plpgsql security definer set search_path = public, auth, extensions as $$
begin
  if not public.rv_is_admin() then raise exception 'not allowed'; end if;
  if length(p_password) < 6 then raise exception 'password too short'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now()
  where id = p_uid and id in (select uid from public.rv_members);
end $$;

create or replace function public.rv_delete_user(p_uid uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.rv_is_admin() then raise exception 'not allowed'; end if;
  if p_uid = auth.uid() then raise exception 'cannot delete yourself'; end if;
  delete from auth.users where id = p_uid and id in (select uid from public.rv_members);
end $$;

revoke all on function public.rv_claim_admin() from anon;
revoke all on function public.rv_add_member(uuid, boolean, boolean) from anon;
revoke all on function public.rv_set_member(uuid, boolean, boolean) from anon;
revoke all on function public.rv_set_password(uuid, text) from anon;
revoke all on function public.rv_delete_user(uuid) from anon;

-- 4) الحماية: محد يقرأ أو يكتب إلا الأعضاء
alter table public.rv_docs enable row level security;
alter table public.rv_members enable row level security;

drop policy if exists rv_docs_rw on public.rv_docs;
create policy rv_docs_rw on public.rv_docs for all to authenticated
  using (public.rv_is_member()) with check (public.rv_is_member());

drop policy if exists rv_members_read on public.rv_members;
create policy rv_members_read on public.rv_members for select to authenticated
  using (uid = auth.uid() or public.rv_is_admin());

-- 5) التحديث المباشر بين الأجهزة
do $$ begin
  alter publication supabase_realtime add table public.rv_docs;
exception when duplicate_object then null; end $$;

-- 6) مخزن الصور والفيديو وملفات PDF (خاص)
insert into storage.buckets (id, name, public) values ('rv-files', 'rv-files', false)
on conflict (id) do nothing;

drop policy if exists rv_files_read on storage.objects;
create policy rv_files_read on storage.objects for select to authenticated
  using (bucket_id = 'rv-files' and public.rv_is_member());
drop policy if exists rv_files_insert on storage.objects;
create policy rv_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'rv-files' and public.rv_is_member());
drop policy if exists rv_files_delete on storage.objects;
create policy rv_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'rv-files' and public.rv_is_member());

-- 7) إنشاء الحسابات من داخل البرنامج (بدون إيميلات تأكيد)
create or replace function public.rv_new_auth_user(p_email text, p_password text) returns uuid
language plpgsql security definer set search_path = public, auth, extensions as $$
declare v_id uuid := gen_random_uuid();
begin
  if length(p_password) < 6 then raise exception 'password too short'; end if;
  if exists (select 1 from auth.users where lower(email) = lower(p_email)) then raise exception 'username taken'; end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', lower(p_email),
    extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
  insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id::text, v_id, json_build_object('sub', v_id::text, 'email', lower(p_email), 'email_verified', true)::jsonb, 'email', now(), now(), now());
  return v_id;
end $$;
revoke all on function public.rv_new_auth_user(text, text) from public, anon, authenticated;

-- أول تشغيل: ينشئ حساب المدير إذا النظام فارغ
create or replace function public.rv_bootstrap_admin(p_email text, p_password text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  lock table public.rv_members in exclusive mode;
  if exists (select 1 from public.rv_members) then return false; end if;
  v_id := public.rv_new_auth_user(p_email, p_password);
  insert into public.rv_members (uid, is_admin, active) values (v_id, true, true);
  return true;
end $$;
grant execute on function public.rv_bootstrap_admin(text, text) to anon, authenticated;

-- المدير يضيف موظف
create or replace function public.rv_create_user(p_email text, p_password text, p_admin boolean, p_active boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.rv_is_admin() then raise exception 'not allowed'; end if;
  v_id := public.rv_new_auth_user(p_email, p_password);
  insert into public.rv_members (uid, is_admin, active) values (v_id, p_admin, p_active);
  return v_id;
end $$;
revoke all on function public.rv_create_user(text, text, boolean, boolean) from anon;

-- 8) تشديد: دوال المدير ما تنفتح إلا للمسجلين، ودوال الفحص الداخلية مسكرة
revoke execute on function public.rv_claim_admin(), public.rv_add_member(uuid, boolean, boolean), public.rv_set_member(uuid, boolean, boolean),
  public.rv_set_password(uuid, text), public.rv_delete_user(uuid), public.rv_create_user(text, text, boolean, boolean),
  public.rv_is_admin(), public.rv_is_member() from public, anon;
grant execute on function public.rv_add_member(uuid, boolean, boolean), public.rv_set_member(uuid, boolean, boolean),
  public.rv_set_password(uuid, text), public.rv_delete_user(uuid), public.rv_create_user(text, text, boolean, boolean),
  public.rv_is_admin(), public.rv_is_member() to authenticated;
