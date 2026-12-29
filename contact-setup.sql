-- 대운산업 문의 기능 초기 설정 (Supabase SQL Editor에서 1회 실행)
-- 기존 products, hero_slides, admin_users 및 기존 정책은 변경하지 않습니다.
-- 온라인 문의는 기본적으로 비활성화되어 있으며, 관리자에서 안내문 작성 후 활성화합니다.
begin;

create table if not exists public.contact_settings (
 id integer primary key check (id = 1),
 kakao_url text not null default '' check (char_length(kakao_url) <= 500 and (kakao_url = '' or kakao_url ~ '^https://pf[.]kakao[.]com/[^[:space:]]+$')),
 band_url text not null default '' check (char_length(band_url) <= 500 and (band_url = '' or band_url ~ '^https://(www[.])?band[.]us/[^[:space:]]+$')),
 online_enabled boolean not null default false,
 notice_ko text not null default '' check (char_length(notice_ko) <= 3000),
 notice_ja text not null default '' check (char_length(notice_ja) <= 3000),
 check (not online_enabled or (length(trim(notice_ko)) > 0 and length(trim(notice_ja)) > 0))
);
alter table public.contact_settings add column if not exists line_url text not null default ''
 check (char_length(line_url) <= 500 and (line_url = '' or line_url ~ '^https://(lin[.]ee|line[.]me|page[.]line[.]me)/[^[:space:]]+$'));
insert into public.contact_settings(id) values (1) on conflict (id) do nothing;
alter table public.contact_settings enable row level security;
revoke all on public.contact_settings from public, anon, authenticated;
grant select on public.contact_settings to anon, authenticated;
grant update (kakao_url,band_url,line_url,online_enabled,notice_ko,notice_ja) on public.contact_settings to authenticated;
drop policy if exists daeun_contact_public_read on public.contact_settings;
create policy daeun_contact_public_read on public.contact_settings for select to anon, authenticated using (id = 1);
drop policy if exists daeun_contact_admin_update on public.contact_settings;
create policy daeun_contact_admin_update on public.contact_settings for update to authenticated
 using (exists(select 1 from public.admin_users a where a.user_id = (select auth.uid())))
 with check (id = 1 and exists(select 1 from public.admin_users a where a.user_id = (select auth.uid())));

create table if not exists public.contact_inquiries (
 id bigint generated always as identity primary key,
 created_at timestamptz not null default now(),
 customer_name text not null check (length(customer_name) between 1 and 100),
 customer_phone text not null check (length(customer_phone) between 7 and 30),
 phone_digits text not null check (length(phone_digits) between 7 and 20),
 product_name text not null default '' check (length(product_name) <= 250),
 message text not null check (length(message) between 1 and 2000),
 status text not null default 'new' check (status in ('new','done')),
 locale text not null check (locale in ('ko','ja')),
 consent_at timestamptz not null default now(),
 consent_notice text not null check (length(consent_notice) between 1 and 3000)
);
create index if not exists daeun_inquiry_phone_time on public.contact_inquiries(phone_digits, created_at desc);
create index if not exists daeun_inquiry_time on public.contact_inquiries(created_at desc);
alter table public.contact_inquiries enable row level security;
revoke all on public.contact_inquiries from public, anon, authenticated;
grant select, delete on public.contact_inquiries to authenticated;
grant update (status) on public.contact_inquiries to authenticated;
drop policy if exists daeun_inquiry_admin_read on public.contact_inquiries;
create policy daeun_inquiry_admin_read on public.contact_inquiries for select to authenticated
 using (exists(select 1 from public.admin_users a where a.user_id = (select auth.uid())));
drop policy if exists daeun_inquiry_admin_update on public.contact_inquiries;
create policy daeun_inquiry_admin_update on public.contact_inquiries for update to authenticated
 using (exists(select 1 from public.admin_users a where a.user_id = (select auth.uid())))
 with check (exists(select 1 from public.admin_users a where a.user_id = (select auth.uid())));
drop policy if exists daeun_inquiry_admin_delete on public.contact_inquiries;
create policy daeun_inquiry_admin_delete on public.contact_inquiries for delete to authenticated
 using (exists(select 1 from public.admin_users a where a.user_id = (select auth.uid())));

-- Public callers can only submit validated inquiries; they cannot read or edit records.
-- Use the existing administrator role for access, and add basic duplicate/spam limits.
create or replace function public.submit_contact_inquiry(
 p_name text, p_phone text, p_product text, p_message text, p_consent boolean, p_locale text, p_trap text
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
 v_name text := trim(coalesce(p_name,''));
 v_phone text := trim(coalesce(p_phone,''));
 v_digits text := regexp_replace(v_phone,'[^0-9]','','g');
 v_product text := trim(coalesce(p_product,''));
 v_message text := trim(coalesce(p_message,''));
 v_notice text;
begin
 if p_consent is distinct from true or coalesce(p_trap,'') <> '' or
    p_locale is null or p_locale not in ('ko','ja') or
    length(v_name) not between 1 and 100 or length(v_phone) not between 7 and 30 or
    v_phone !~ '^[+]?[0-9() .-]+$' or length(v_digits) not between 7 and 20 or
    length(v_product) > 250 or length(v_message) not between 1 and 2000 then
  raise exception 'Invalid inquiry';
 end if;
 select case when p_locale='ko' then notice_ko else notice_ja end into v_notice
 from public.contact_settings where id=1 and online_enabled=true;
 if v_notice is null or length(trim(v_notice))=0 then raise exception 'Inquiry disabled'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('daeun_contact_inquiry_' || v_digits)::bigint);
 if (select count(*) from public.contact_inquiries where phone_digits=v_digits and created_at > now()-interval '1 hour') >= 3
 then raise exception 'Please try again later'; end if;
 insert into public.contact_inquiries(customer_name,customer_phone,phone_digits,product_name,message,locale,consent_notice)
 values (v_name,v_phone,v_digits,v_product,v_message,p_locale,v_notice);
 return true;
end;
$$;
revoke all on function public.submit_contact_inquiry(text,text,text,text,boolean,text,text) from public, anon, authenticated;
grant execute on function public.submit_contact_inquiry(text,text,text,text,boolean,text,text) to anon, authenticated;

notify pgrst, 'reload schema';
commit;

