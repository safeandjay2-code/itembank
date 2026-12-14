-- =====================================================================
-- 0019_alevel_parent.sql — รายงานผู้ปกครอง A-Level (เฟส 4): ลิงก์เฉพาะนักเรียนแต่ละคน
--   * alevel_parent_links: ลิงก์ 1 ลิงก์ต่อผู้เรียน (รหัสสุ่ม 64 ตัวอักษร) — ครูสร้าง/สร้างใหม่/ยกเลิกได้ (owner/admin เท่านั้น)
--   * alevel_parent_report(token): เปิดได้โดยไม่ต้องล็อกอิน (anon) ด้วยรหัสในลิงก์เท่านั้น
--       ส่งเฉพาะสิ่งที่หน้าผู้ปกครองใช้: ชื่อผู้เรียน กลุ่มทักษะ แผนผังข้อ→ทักษะ ผลถูก/ผิดรายข้อ กลุ่มของรหัสความผิดพลาด คะแนน
--       ไม่มีเฉลย ไม่มีตัวลวง ไม่มีคำตอบที่ระบาย และไม่มีชุดที่ 6 (ชุดสำรอง ไม่แสดงผู้ปกครอง) เลย
--   * การส่งลิงก์ให้นักเรียน/ผู้ปกครอง (ครูกดยืนยันทุกครั้ง) อยู่ในเฟส 5 — ไฟล์นี้ไม่ส่งอะไรออกไปเอง
--   * เบอร์ติดต่อครูบนหน้าผู้ปกครองอ่านจาก app_settings 'alevel.parent_contact' (ค่าเริ่มต้นว่าง = ไม่แสดงปุ่มโทร)
--     ตั้งค่าจริงผ่าน SQL Editor/seed ส่วนตัว — ไม่ใส่เบอร์ใน repo สาธารณะ
-- =====================================================================
begin;
select public.app_begin_migration('0019', 'alevel: per-learner parent report link (anon read by token, no set 6, no keys)');

insert into public.app_settings(key, value, description_th) values
  ('alevel.parent_contact', '{"phone":null}'::jsonb,
   'A-Level: เบอร์โทรครูบนหน้ารายงานผู้ปกครอง (null = ไม่แสดงปุ่มโทร)')
on conflict (key) do nothing;

create table public.alevel_parent_links (
  learner_id uuid primary key references public.alevel_learners(id) on delete cascade,
  token      text not null unique check (token ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
alter table public.alevel_parent_links enable row level security;
-- ไม่มี policy: อ่าน/เขียนได้ผ่านฟังก์ชันด้านล่างเท่านั้น
revoke all on public.alevel_parent_links from anon, authenticated;

create or replace function public.alevel_new_token()
returns text language sql volatile as $$
  select replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
$$;

-- ---------- ฝั่งครู (owner/admin เจ้าของผู้เรียน) ----------
create or replace function public.alevel_link_get(p_learner uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare k alevel_parent_links;
begin
  perform public.alevel_require_learner(p_learner);
  select * into k from alevel_parent_links where learner_id = p_learner;
  if not found then return null; end if;
  return jsonb_build_object('token', k.token, 'created_at', k.created_at);
end $$;

-- สร้างลิงก์ (มีอยู่แล้ว = สร้างรหัสใหม่ ลิงก์เดิมเปิดไม่ได้อีก)
create or replace function public.alevel_link_create(p_learner uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k alevel_parent_links;
begin
  perform public.alevel_require_learner(p_learner);
  insert into alevel_parent_links(learner_id, token) values (p_learner, public.alevel_new_token())
  on conflict (learner_id) do update set token = excluded.token, created_at = now()
  returning * into k;
  return jsonb_build_object('token', k.token, 'created_at', k.created_at);
end $$;

create or replace function public.alevel_link_revoke(p_learner uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.alevel_require_learner(p_learner);
  delete from alevel_parent_links where learner_id = p_learner;
end $$;

-- ---------- ฝั่งผู้ปกครอง (ไม่ต้องล็อกอิน) ----------
create or replace function public.alevel_parent_report(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare l alevel_learners;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then raise exception 'ลิงก์รายงานไม่ถูกต้อง' using errcode = '22023'; end if;
  select x.* into l from alevel_parent_links k join alevel_learners x on x.id = k.learner_id where k.token = p_token;
  if not found then raise exception 'ลิงก์รายงานนี้ใช้ไม่ได้แล้ว' using errcode = '22023'; end if;
  return jsonb_build_object(
    'learner', jsonb_build_object('name', l.name),
    'contact', public.app_setting_json('alevel.parent_contact', '{}'::jsonb),
    'rules', public.app_setting_json('alevel.card_rules', '{}'::jsonb),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('code', g.code, 'name', g.name, 'strand', g.strand,
                'weight', g.weight) order by g.ord) from alevel_groups g), '[]'::jsonb),
    'sets', coalesce((select jsonb_agg(jsonb_build_object('code', s.code, 'set_no', s.set_no,
                'item_count', (select count(*) from alevel_items i where i.set_code = s.code),
                'max_score', (select coalesce(sum(points), 0) from alevel_items i where i.set_code = s.code))
                order by s.set_no) from alevel_sets s where s.published and s.set_no <= 5), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object('set_no', s.set_no, 'item_no', i.item_no, 'points', i.points,
                'groups', i.groups) order by s.set_no, i.item_no)
              from alevel_items i join alevel_sets s on s.code = i.set_code where s.published and s.set_no <= 5), '[]'::jsonb),
    'results', coalesce((select jsonb_agg(jsonb_build_object(
        'set_no', s.set_no, 'score', r.score,
        'answered', (select jsonb_agg((a <> 'null'::jsonb) order by o) from jsonb_array_elements(r.answers) with ordinality x(a, o)),
        'correct', r.correct,
        'error_groups', (select jsonb_agg((select to_jsonb(e.group_code) from alevel_errors e where e.error_id = x.e #>> '{}')
                           order by o) from jsonb_array_elements(r.error_ids) with ordinality x(e, o)),
        'scanned_at', r.scanned_at) order by s.set_no)
      from alevel_results r join alevel_sets s on s.code = r.set_code
      where r.learner_id = l.id and s.set_no <= 5), '[]'::jsonb));
end $$;

-- ด่านกลาง (จาก 0015): บัญชี onet ที่ล็อกอินค้างในเครื่องเปิดลิงก์ผู้ปกครองได้ด้วย (อ่านด้วยรหัสลิงก์เท่านั้น)
create or replace function public.app_pre_request()
returns void language plpgsql stable security definer set search_path = public as $$
declare
  v_path text := coalesce(current_setting('request.path', true), '');
  v_method text := upper(coalesce(current_setting('request.method', true), 'GET'));
begin
  if not public.app_is_onet_user() then return; end if;
  if v_path like '/rpc/onet\_%' then return; end if;
  if v_path = '/rpc/alevel_parent_report' then return; end if;
  if v_path = '/profiles' and v_method in ('GET','HEAD','PATCH') then return; end if;
  if v_method in ('GET','HEAD') and v_path in ('/subjects','/grades','/strands','/standards','/indicators',
       '/difficulty_levels','/cognitive_levels','/item_types','/app_migrations') then return; end if;
  raise exception 'บัญชีนี้ใช้ได้เฉพาะห้อง O-NET' using errcode = '42501';
end $$;
grant execute on function public.app_pre_request() to anon, authenticated;

-- ---------- สิทธิ์เรียกฟังก์ชัน ----------
revoke execute on function public.alevel_new_token() from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array['alevel_link_get(uuid)', 'alevel_link_create(uuid)', 'alevel_link_revoke(uuid)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke execute on function public.alevel_parent_report(text) from public;
grant execute on function public.alevel_parent_report(text) to anon, authenticated;

commit;
