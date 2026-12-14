-- ทดสอบรายงานผู้ปกครอง A-Level (migration 0019)
--   ก) ลิงก์: เฉพาะเจ้าของผู้เรียน (owner/admin) สร้าง/ดู/สร้างใหม่/ยกเลิก · ครูทั่วไป/ผู้ดูแลคนอื่น/ไม่ล็อกอิน ถูกปฏิเสธ
--   ข) เปิดรายงานด้วยรหัสลิงก์ได้โดยไม่ล็อกอิน (anon) · รหัสผิด/ยกเลิกแล้ว/รหัสเก่า เปิดไม่ได้
--   ค) ไม่มีเฉลย ตัวลวง คำตอบที่ระบาย รหัส/คำอธิบายความผิดพลาด และไม่มีชุดที่ 6 เลย
--   ง) anon เรียกฟังก์ชันอื่นของห้อง A-Level ไม่ได้ · อ่านตารางลิงก์ตรงไม่ได้ · ด่านกลางให้บัญชี onet เปิดลิงก์ได้
-- ข้อมูลสมมติทั้งหมด — ข้อมูลชุดจริงไม่อยู่ใน repo
\set ON_ERROR_STOP on
\set QUIET on
set client_min_messages = warning;

create or replace function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAIL: %', msg; end if;
  raise notice 'PASS: %', msg;
end $$;
create or replace function pg_temp.fails(sql text, pattern text, msg text) returns void language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    if sqlerrm not ilike '%' || pattern || '%' then
      raise exception 'FAIL: % (ผิดพลาดแต่ข้อความไม่ตรง: %)', msg, sqlerrm;
    end if;
    raise notice 'PASS: %', msg;
    return;
  end;
  raise exception 'FAIL: % (ไม่เกิดข้อผิดพลาด)', msg;
end $$;
create or replace function pg_temp.as_user(p uuid, p_path text default '/rpc/alevel_x', p_method text default 'POST') returns void language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(p::text, ''), false),
         set_config('request.path', p_path, false), set_config('request.method', p_method, false);
$$;
grant execute on function pg_temp.ok(boolean, text) to anon, authenticated;
grant execute on function pg_temp.fails(text, text, text) to anon, authenticated;

set client_min_messages = notice;

insert into auth.users(id, email) values
  ('00000000-0000-0000-0000-00000000f0a1', 'owner@alevelp.test'),
  ('00000000-0000-0000-0000-00000000f0a2', 'admin@alevelp.test'),
  ('00000000-0000-0000-0000-00000000f0c1', 'teacher@alevelp.test'),
  ('00000000-0000-0000-0000-00000000f0d1', 'onet@alevelp.test');
update profiles set role = 'owner' where id = '00000000-0000-0000-0000-00000000f0a1';
update profiles set role = 'admin' where id = '00000000-0000-0000-0000-00000000f0a2';
update profiles set role = 'teacher' where id = '00000000-0000-0000-0000-00000000f0c1';
update profiles set role = 'onet' where id = '00000000-0000-0000-0000-00000000f0d1';

insert into alevel_groups(code, ord, name, strand, weight) values
  ('Y1', 1, 'ทักษะทดสอบหนึ่ง', 'หัวข้อทดสอบ', 7), ('Y2', 2, 'ทักษะทดสอบสอง', 'หัวข้อทดสอบ', 2);
insert into alevel_errors(error_id, label, group_code) values ('E-951', 'คำอธิบายลับ', 'Y1');
insert into alevel_sets(code, set_no, bubble_code, title) values
  ('S01', 1, '1', 'ชุดทดสอบ 1'), ('S05', 5, '5', 'ชุดทดสอบ 5'), ('S06', 6, '6', 'ชุดสำรองทดสอบ');
insert into alevel_items(set_code, item_no, kind, answer, points, groups, dist, wrong) values
  ('S01', 1, 'mcq5', '4', 3, '[{"code":"Y1","main":true}]', '{"2":"E-951"}', '[]'),
  ('S01', 2, 'numeric', '77.25', 5, '[{"code":"Y2","main":true}]', '{}', '[]'),
  ('S05', 1, 'mcq5', '3', 3, '[{"code":"Y1","main":true}]', '{}', '[]'),
  ('S06', 1, 'mcq5', '5', 3, '[{"code":"Y1","main":true}]', '{}', '[]');

create temp table t(k text primary key, v text);
grant all on t to anon, authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-00000000f0a1');
insert into t values ('p1', public.alevel_learner_save(null, 'นักเรียนทดสอบ', 3)::text);
select public.alevel_submit((select v from t where k = 'p1')::uuid, 'S01', '["2",null]');
select public.alevel_submit((select v from t where k = 'p1')::uuid, 'S05', '["3"]');
select public.alevel_submit((select v from t where k = 'p1')::uuid, 'S06', '["1"]');
select pg_temp.ok(public.alevel_link_get((select v from t where k = 'p1')::uuid) is null, 'ยังไม่มีลิงก์');
insert into t values ('tok1', public.alevel_link_create((select v from t where k = 'p1')::uuid) ->> 'token');
select pg_temp.ok((select v from t where k = 'tok1') ~ '^[0-9a-f]{64}$', 'สร้างลิงก์: รหัสสุ่ม 64 ตัว');
select pg_temp.ok(public.alevel_link_get((select v from t where k = 'p1')::uuid) ->> 'token' = (select v from t where k = 'tok1'),
  'ดูลิงก์ที่สร้างไว้');

-- ---------- ก) สิทธิ์ฝั่งครู ----------
select pg_temp.as_user('00000000-0000-0000-0000-00000000f0c1');
select pg_temp.fails(format($q$select public.alevel_link_create(%L)$q$, (select v from t where k = 'p1')), 'เฉพาะผู้ดูแลระบบ',
  'ครูทั่วไปสร้างลิงก์ไม่ได้');
select pg_temp.as_user('00000000-0000-0000-0000-00000000f0a2');
select pg_temp.fails(format($q$select public.alevel_link_get(%L)$q$, (select v from t where k = 'p1')), 'ไม่พบผู้เรียน',
  'ผู้ดูแลคนอื่นดูลิงก์ของผู้เรียนคนอื่นไม่ได้');
select pg_temp.fails(format($q$select public.alevel_link_revoke(%L)$q$, (select v from t where k = 'p1')), 'ไม่พบผู้เรียน',
  'ผู้ดูแลคนอื่นยกเลิกลิงก์ของผู้เรียนคนอื่นไม่ได้');

-- ---------- ข) เปิดด้วยรหัสโดยไม่ล็อกอิน ----------
select pg_temp.as_user(null, '/rpc/alevel_parent_report');
set role anon;
select pg_temp.ok(public.alevel_parent_report((select v from t where k = 'tok1')) -> 'learner' ->> 'name' = 'นักเรียนทดสอบ',
  'ไม่ล็อกอิน (anon) เปิดรายงานด้วยรหัสลิงก์ได้');
select pg_temp.fails($q$select public.alevel_parent_report('abc')$q$, 'ไม่ถูกต้อง', 'รหัสรูปแบบผิดถูกปฏิเสธ');
select pg_temp.fails($q$select public.alevel_parent_report(repeat('0', 64))$q$, 'ใช้ไม่ได้แล้ว', 'รหัสที่ไม่มีอยู่ถูกปฏิเสธ');
select pg_temp.fails($q$select public.alevel_parent_report(null)$q$, 'ไม่ถูกต้อง', 'ไม่มีรหัสถูกปฏิเสธ');

-- ---------- ค) เนื้อหาที่ส่งออก ----------
-- ตั้งแต่ 0020 ผู้ปกครองเห็นเฉพาะฉบับที่ครูยืนยัน (ทดสอบใน test_alevel_send.sql) — ตรวจเนื้อหาจากตัวสร้างข้อมูลรายงานแทน
reset role;
insert into t values ('json', (public.alevel_report_payload((select v from t where k = 'p1')::uuid, 5)
  || (public.alevel_parent_report((select v from t where k = 'tok1')) - 'sets' - 'items' - 'results'))::text);
set role anon;
select pg_temp.ok((select v::jsonb -> 'sets' from t where k = 'json') @> '[{"set_no":1},{"set_no":5}]'
  and not ((select v::jsonb -> 'sets' from t where k = 'json') @> '[{"set_no":6}]')
  and not ((select v::jsonb -> 'results' from t where k = 'json') @> '[{"set_no":6}]')
  and not ((select v::jsonb -> 'items' from t where k = 'json') @> '[{"set_no":6}]'), 'ไม่มีชุดที่ 6 ทั้งชุด ข้อ และผล');
select pg_temp.ok(jsonb_array_length((select v::jsonb -> 'results' from t where k = 'json')) = 2
  and jsonb_array_length((select v::jsonb -> 'items' from t where k = 'json')) = 3, 'ผลชุด 1 และ 5 · ข้อของชุด 1 และ 5');
select pg_temp.ok((select v::jsonb -> 'results' -> 0 -> 'answered' from t where k = 'json') = '[true,false]'::jsonb
  and (select v::jsonb -> 'results' -> 0 -> 'correct' from t where k = 'json') = '[false,false]'::jsonb
  and (select v::jsonb -> 'results' -> 0 -> 'error_groups' from t where k = 'json') = '["Y1",null]'::jsonb
  and (select (v::jsonb -> 'results' -> 1 ->> 'score')::numeric from t where k = 'json') = 3,
  'ผลรายข้อ: ตอบ/ไม่ตอบ ถูก/ผิด กลุ่มของความผิดพลาด คะแนน');
select pg_temp.ok(jsonb_array_length(public.alevel_parent_report((select v from t where k = 'tok1')) -> 'results') = 0,
  'ครูยังไม่ยืนยัน: ลิงก์ผู้ปกครองยังไม่มีผลใด ๆ');
select pg_temp.ok((select v from t where k = 'json') not like '%"answer"%'
  and (select v from t where k = 'json') not like '%"answers"%'
  and (select v from t where k = 'json') not like '%"dist"%'
  and (select v from t where k = 'json') not like '%"wrong"%'
  and (select v from t where k = 'json') not like '%77.25%'
  and (select v from t where k = 'json') not like '%E-951%'
  and (select v from t where k = 'json') not like '%คำอธิบายลับ%'
  and (select v from t where k = 'json') not like '%ชุดสำรอง%'
  and (select v from t where k = 'json') not like '%seat%'
  and (select v from t where k = 'json') not like '%' || (select v from t where k = 'p1') || '%',
  'ไม่มีเฉลย ตัวลวง คำตอบ รหัส/คำอธิบายความผิดพลาด ชุดสำรอง เลขที่ หรือรหัสผู้เรียน');
select pg_temp.ok((select v::jsonb -> 'contact' from t where k = 'json') = '{"phone":null}'::jsonb,
  'เบอร์ติดต่อเริ่มต้นว่าง (ไม่ใส่เบอร์ใน repo)');

-- ---------- ง) anon ทำอย่างอื่นไม่ได้ ----------
select pg_temp.fails('select count(*) from alevel_parent_links', 'permission denied', 'anon อ่านตารางลิงก์ตรงไม่ได้');
select pg_temp.fails(format($q$select public.alevel_link_create(%L)$q$, (select v from t where k = 'p1')), 'permission denied',
  'anon สร้างลิงก์ไม่ได้');
select pg_temp.fails(format($q$select public.alevel_report(%L)$q$, (select v from t where k = 'p1')), 'permission denied',
  'anon เปิดรายงานครูไม่ได้');
select pg_temp.fails('select public.alevel_new_token()', 'permission denied', 'anon เรียกตัวสร้างรหัสไม่ได้');
reset role;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000f0c1', '/alevel_parent_links', 'GET');
select pg_temp.fails('select count(*) from alevel_parent_links', 'permission denied', 'ครูทั่วไปอ่านตารางลิงก์ตรงไม่ได้');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000f0d1', '/rpc/alevel_parent_report');
select public.app_pre_request();
select pg_temp.ok(true, 'ด่านกลาง: บัญชี onet ที่ล็อกอินค้างอยู่เปิดลิงก์ผู้ปกครองได้');
select pg_temp.as_user('00000000-0000-0000-0000-00000000f0d1', '/rpc/alevel_link_get');
select pg_temp.fails('select public.app_pre_request()', 'เฉพาะห้อง O-NET', 'ด่านกลางยังกันบัญชี onet เรียกฟังก์ชันลิงก์ฝั่งครู');

-- ---------- สร้างใหม่ / ยกเลิก ----------
select pg_temp.as_user('00000000-0000-0000-0000-00000000f0a1');
insert into t values ('tok2', public.alevel_link_create((select v from t where k = 'p1')::uuid) ->> 'token');
select pg_temp.ok((select v from t where k = 'tok2') <> (select v from t where k = 'tok1'), 'สร้างลิงก์ใหม่ได้รหัสใหม่');
select pg_temp.fails(format($q$select public.alevel_parent_report(%L)$q$, (select v from t where k = 'tok1')), 'ใช้ไม่ได้แล้ว',
  'ลิงก์เดิมเปิดไม่ได้หลังสร้างใหม่');
select public.alevel_link_revoke((select v from t where k = 'p1')::uuid);
select pg_temp.fails(format($q$select public.alevel_parent_report(%L)$q$, (select v from t where k = 'tok2')), 'ใช้ไม่ได้แล้ว',
  'ยกเลิกลิงก์แล้วเปิดไม่ได้');
select public.alevel_link_create((select v from t where k = 'p1')::uuid);
select public.alevel_learner_delete((select v from t where k = 'p1')::uuid);
select pg_temp.ok(not exists (select 1 from alevel_parent_links), 'ลบผู้เรียนแล้วลิงก์ถูกลบตาม');

-- ล้างข้อมูลทดสอบ
select set_config('request.jwt.claim.sub', '', false);
delete from alevel_sets where code in ('S01', 'S05', 'S06');
delete from alevel_errors where error_id = 'E-951';
delete from alevel_groups where code in ('Y1', 'Y2');
delete from auth.users where email like '%@alevelp.test';
select pg_temp.ok((select count(*) from profiles) = 0 and (select count(*) from alevel_items) = 0, 'ล้างข้อมูลทดสอบรายงานผู้ปกครอง');
select pg_temp.ok(true, 'PASSED รายงานผู้ปกครอง A-Level');
