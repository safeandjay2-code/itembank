-- =====================================================================
-- 0022_alevel_cards.sql — ลิงก์การ์ดทักษะ A-Level (ไฟล์อยู่ใน Drive ของครู แอปเก็บเฉพาะลิงก์)
--   * alevel_cards: 1 แถวต่อการ์ด · การ์ดทักษะใช้รหัสและชื่อเดียวกับ alevel_groups (ชื่อในรายงานตรงกับการ์ดเสมอ)
--     การ์ดปูพื้น (เช่น A1-0) มีชื่อของตัวเอง และผูกกับทักษะที่ปูพื้นให้ (group_code)
--   * alevel_card_list(): เฉพาะผู้ดูแล — ไม่อยู่ในรายงานนักเรียน/ผู้ปกครอง
--   * ลิงก์จริงไม่อยู่ใน repo สาธารณะ — นำเข้าผ่าน SQL Editor
-- =====================================================================
begin;
select public.app_begin_migration('0022', 'alevel: skill card links (Drive), admin only');

create table public.alevel_cards (
  code        text primary key check (code ~ '^[A-Z][0-9](-[0-9])?$'),
  group_code  text not null references public.alevel_groups(code),
  title       text check (title is null or length(btrim(title)) between 1 and 120),   -- null = ใช้ชื่อทักษะ
  student_url text check (student_url ~ '^https://drive\.google\.com/'),
  key_url     text check (key_url ~ '^https://drive\.google\.com/'),
  updated_at  timestamptz not null default now(),
  check (code = group_code or title is not null)
);
alter table public.alevel_cards enable row level security;
-- ไม่มี policy: อ่านผ่าน alevel_card_list เท่านั้น
revoke all on public.alevel_cards from anon, authenticated;

-- ทักษะที่ยังไม่มีการ์ดก็ส่งกลับ (ลิงก์ว่าง) ครูจะได้เห็นว่าขาดใบไหน
create or replace function public.alevel_card_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.alevel_require();
  return (select coalesce(jsonb_agg(jsonb_build_object('code', x.code, 'group', x.group_code, 'name', x.name, 'strand', x.strand,
                                     'student_url', x.student_url, 'key_url', x.key_url) order by x.ord, x.base, x.code), '[]'::jsonb)
          from (select g.code, g.code as group_code, g.name, g.strand, g.ord, 1 as base, c.student_url, c.key_url
                  from alevel_groups g left join alevel_cards c on c.code = g.code
                union all
                select c.code, c.group_code, c.title, g.strand, g.ord, 0, c.student_url, c.key_url
                  from alevel_cards c join alevel_groups g on g.code = c.group_code where c.code <> c.group_code) x);
end $$;
revoke execute on function public.alevel_card_list() from public, anon;
grant execute on function public.alevel_card_list() to authenticated;

commit;
