-- 대운산업 LINE 상담 주소 추가 (기존 contact-setup.sql 실행 완료한 경우)
-- 기존 카카오톡, 밴드, 온라인 문의 설정 및 접수 내역을 변경하지 않습니다.
-- 기존 contact_settings 관리자 정책은 그대로 적용됩니다.
begin;
alter table public.contact_settings add column if not exists line_url text not null default ''
 check (char_length(line_url) <= 500 and (line_url = '' or line_url ~ '^https://(lin[.]ee|line[.]me|page[.]line[.]me)/[^[:space:]]+$'));
grant update (line_url) on public.contact_settings to authenticated;
notify pgrst, 'reload schema';
commit;
