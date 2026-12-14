-- ทดสอบห้อง A-Level (migration 0018)
--   ก) สิทธิ์: เฉพาะ owner/admin · ครูทั่วไป/บัญชี onet ถูกปฏิเสธ · ด่าน app_pre_request กันบัญชี onet
--   ข) ไม่มีเฉลย/ตัวลวงใน catalog / set_detail / report · อ่านตารางชุดตรงไม่ได้ถ้าไม่ใช่ผู้ดูแล
--   ค) ผู้เรียน: เพิ่ม/แก้/เลขที่ซ้ำ/ของคนอื่น  ง) ส่งผล → ตรวจบนเซิร์ฟเวอร์ (ปรนัย + เติมคำตอบเทียบค่า) + รหัสความผิดพลาด
--   จ) ซ้ำ/แทนที่/ลบผล  ฉ) รายงาน  ช) ลบผู้เรียนลบผลตาม
-- ชุดทดสอบ S01 (2 ข้อปรนัย + 2 ข้อเติมคำตอบ) / S02 เป็นข้อมูลสมมติ — ข้อมูลชุดจริงไม่อยู่ใน repo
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
  select set_config('request.jwt.claim.sub', p::text, false),
         set_config('request.path', p_path, false), set_config('request.method', p_method, false);
$$;

set client_min_messages = notice;

insert into auth.users(id, email) values
  ('00000000-0000-0000-0000-00000000e0a1', 'owner@alevel.test'),
  ('00000000-0000-0000-0000-00000000e0a2', 'admin@alevel.test'),
  ('00000000-0000-0000-0000-00000000e0c1', 'teacher@alevel.test'),
  ('00000000-0000-0000-0000-00000000e0d1', 'onet@alevel.test');
update profiles set role = 'owner' where id = '00000000-0000-0000-0000-00000000e0a1';
update profiles set role = 'admin' where id = '00000000-0000-0000-0000-00000000e0a2';
update profiles set role = 'teacher' where id = '00000000-0000-0000-0000-00000000e0c1';
update profiles set role = 'onet' where id = '00000000-0000-0000-0000-00000000e0d1';

-- ข้อมูลสมมติ (superuser แทนการนำเข้าด้วย seed ส่วนตัว)
insert into alevel_groups(code, ord, name, strand, weight) values
  ('X1', 1, 'กลุ่มทดสอบ 1', 'พีชคณิต', 7.5), ('X2', 2, 'กลุ่มทดสอบ 2', 'ฟังก์ชัน', 3);
insert into alevel_errors(error_id, label, group_code) values
  ('E-901', 'ลืมเงื่อนไข', 'X1'), ('E-902', 'ตอบค่าระหว่างทาง', 'X2');
insert into alevel_sets(code, set_no, bubble_code, title) values
  ('S01', 1, '1', 'ชุดทดสอบ 1'), ('S02', 2, '2', 'ชุดทดสอบ 2');
insert into alevel_items(set_code, item_no, kind, answer, points, groups, dist, wrong) values
  ('S01', 1, 'mcq5', '3', 3, '[{"code":"X1","main":true}]', '{"1":"E-901","2":"E-902"}', '[]'),
  ('S01', 2, 'mcq5', '5', 3, '[{"code":"X2","main":true},{"code":"X1","main":false}]', '{"4":"E-902"}', '[]'),
  ('S01', 3, 'numeric', '46.1', 5, '[{"code":"X1","main":true}]', '{}', '[{"v":46.2,"e":"E-901"}]'),
  ('S01', 4, 'numeric', '-12', 5, '[{"code":"X2","main":true}]', '{}', '[{"v":12,"e":"E-902"}]'),
  ('S02', 1, 'mcq5', '1', 3, '[{"code":"X1","main":true}]', '{}', '[]');
select pg_temp.fails($q$insert into alevel_items(set_code, item_no, kind, answer, points) values ('S02', 2, 'mcq5', '6', 3)$q$,
  'check', 'ปรนัยเฉลยนอก 1–5 ถูกปฏิเสธ');
select pg_temp.fails($q$insert into alevel_items(set_code, item_no, kind, answer, points) values ('S02', 2, 'numeric', '4,5', 5)$q$,
  'check', 'เติมคำตอบเฉลยไม่ใช่ตัวเลขถูกปฏิเสธ');
select pg_temp.ok((select value ->> 'passRate' from app_settings where key = 'alevel.card_rules') = '0.7',
  'ค่าเกณฑ์การ์ดเริ่มต้นจาก migration');

-- ---------- ก) สิทธิ์ ----------
select pg_temp.as_user('00000000-0000-0000-0000-00000000e0c1');
select pg_temp.fails('select public.alevel_catalog()', 'เฉพาะผู้ดูแลระบบ', 'ครูทั่วไปเปิดห้อง A-Level ไม่ได้');
select pg_temp.fails($q$select public.alevel_learner_save(null, 'x')$q$, 'เฉพาะผู้ดูแลระบบ', 'ครูทั่วไปเพิ่มผู้เรียนไม่ได้');
select pg_temp.as_user('00000000-0000-0000-0000-00000000e0d1', '/rpc/alevel_catalog');
select pg_temp.fails('select public.app_pre_request()', 'เฉพาะห้อง O-NET', 'ด่านกลางกันบัญชี onet เรียก /rpc/alevel_*');
select pg_temp.fails('select public.alevel_catalog()', 'เฉพาะผู้ดูแลระบบ', 'บัญชี onet เรียกฟังก์ชันตรงก็ถูกปฏิเสธ');
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.fails('select public.alevel_catalog()', 'เฉพาะผู้ดูแลระบบ', 'ไม่ล็อกอินถูกปฏิเสธ');

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000e0c1', '/alevel_items', 'GET');
select pg_temp.ok((select count(*) from alevel_items) = 0, 'ครูทั่วไปอ่านตารางเฉลยตรงไม่เห็นแถวใด (RLS)');
select pg_temp.ok((select count(*) from alevel_errors) = 0, 'ครูทั่วไปอ่านตารางรหัสความผิดพลาดไม่เห็น');
reset role;

-- ---------- ข) ไม่มีเฉลยในข้อมูลชุด ----------
select pg_temp.as_user('00000000-0000-0000-0000-00000000e0a1');
select pg_temp.ok(jsonb_array_length(public.alevel_catalog() -> 'sets') = 2
  and (public.alevel_catalog() -> 'sets' -> 0 ->> 'max_score')::numeric = 16
  and jsonb_array_length(public.alevel_catalog() -> 'groups') = 2, 'catalog: 2 ชุด คะแนนเต็มชุด 1 = 16 · 2 กลุ่ม');
select pg_temp.ok(public.alevel_set_detail('S01')::text not like '%answer%'
  and public.alevel_set_detail('S01')::text not like '%E-90%'
  and public.alevel_set_detail('S01')::text not like '%46.1%', 'set_detail ไม่มีเฉลย/ตัวลวง');
select pg_temp.ok(jsonb_array_length(public.alevel_set_detail('S01') -> 'items') = 4
  and public.alevel_set_detail('S01') -> 'items' -> 1 -> 'groups' -> 1 ->> 'code' = 'X1', 'set_detail มีกลุ่มทักษะรายข้อ');
select pg_temp.fails($q$select public.alevel_set_detail('S99')$q$, 'ไม่พบชุด', 'ชุดที่ไม่มี');

-- ---------- ค) ผู้เรียน ----------
create temp table t(k text primary key, v uuid);
grant all on t to authenticated;
insert into t values ('p1', public.alevel_learner_save(null, '  พี่ตงตง ', 7, 'ม.6 สายเภสัช'));
select pg_temp.ok((select name from alevel_learners where id = (select v from t where k = 'p1')) = 'พี่ตงตง',
  'เพิ่มผู้เรียน (ตัดช่องว่าง)');
select pg_temp.fails($q$select public.alevel_learner_save(null, 'อีกคน', 7)$q$, 'มีผู้เรียนคนอื่นใช้แล้ว', 'เลขที่ซ้ำถูกปฏิเสธ');
select pg_temp.fails($q$select public.alevel_learner_save(null, ' ')$q$, 'กรุณาใส่ชื่อ', 'ชื่อว่างถูกปฏิเสธ');
select pg_temp.fails($q$select public.alevel_learner_save(null, 'x', 100)$q$, '1–99', 'เลขที่เกิน 99 ถูกปฏิเสธ');
select public.alevel_learner_save((select v from t where k = 'p1'), 'พี่ตงตง', 7, null);
select pg_temp.ok((select note from alevel_learners where id = (select v from t where k = 'p1')) is null, 'แก้ไขผู้เรียน (ล้างหมายเหตุ)');
select pg_temp.ok(jsonb_array_length(public.alevel_learner_list()) = 1, 'รายชื่อผู้เรียนของตัวเอง');

select pg_temp.as_user('00000000-0000-0000-0000-00000000e0a2');
select pg_temp.ok(jsonb_array_length(public.alevel_learner_list()) = 0, 'ผู้ดูแลอีกคนไม่เห็นผู้เรียนของเจ้าของ');
select pg_temp.fails(format($q$select public.alevel_report(%L)$q$, (select v from t where k = 'p1')), 'ไม่พบผู้เรียน',
  'เปิดรายงานผู้เรียนของคนอื่นไม่ได้');
select pg_temp.fails(format($q$select public.alevel_submit(%L, 'S02', '["1"]')$q$, (select v from t where k = 'p1')), 'ไม่พบผู้เรียน',
  'ส่งผลให้ผู้เรียนของคนอื่นไม่ได้');
select pg_temp.fails(format($q$select public.alevel_learner_delete(%L)$q$, (select v from t where k = 'p1')), 'ไม่พบผู้เรียน',
  'ลบผู้เรียนของคนอื่นไม่ได้');
set role authenticated;
select pg_temp.ok((select count(*) from alevel_learners) = 0, 'RLS: ผู้ดูแลอีกคนอ่านตารางผู้เรียนของเจ้าของไม่ได้');
reset role;

-- ---------- ง) ส่งผล → ตรวจบนเซิร์ฟเวอร์ ----------
select pg_temp.as_user('00000000-0000-0000-0000-00000000e0a1');
create temp table r(k text primary key, v jsonb);
grant all on r to authenticated;
-- ข้อ 1 ผิดตัวลวง 1 · ข้อ 2 ถูก · ข้อ 3 '46.10' = 46.1 ถูก · ข้อ 4 ตอบ 12 ผิดตัวลวง
insert into r values ('a', public.alevel_submit((select v from t where k = 'p1'), 'S01', '["1","5","46.10","12"]', '1', 7));
select pg_temp.ok((select v ->> 'status' from r where k = 'a') = 'saved', 'บันทึกผลชุด 1');
select pg_temp.ok((select (v ->> 'score')::numeric from r where k = 'a') = 8
  and (select (v ->> 'max_score')::numeric from r where k = 'a') = 16
  and (select v ->> 'correct_count' from r where k = 'a') = '2', 'คะแนนตรวจบนเซิร์ฟเวอร์ 8/16 (ถูก 2 ข้อ)');
select pg_temp.ok((select v -> 'correct' from r where k = 'a') = '[false,true,true,false]'::jsonb, 'ผลรายข้อ (เติมคำตอบเทียบค่า)');
select pg_temp.ok((select v -> 'errors' -> 0 ->> 'error_id' from r where k = 'a') = 'E-901'
  and (select v -> 'errors' -> 0 ->> 'group' from r where k = 'a') = 'X1'
  and (select v -> 'errors' -> 1 from r where k = 'a') = 'null'::jsonb
  and (select v -> 'errors' -> 3 ->> 'error_id' from r where k = 'a') = 'E-902'
  and (select v -> 'errors' -> 3 ->> 'label' from r where k = 'a') = 'ตอบค่าระหว่างทาง', 'รหัสความผิดพลาดรายข้อ + กลุ่ม + คำอธิบาย');
select pg_temp.ok((select v ->> 'set_mismatch' from r where k = 'a') = 'false', 'รหัสชุดที่ระบายตรง');

-- ---------- จ) ซ้ำ/แทนที่/ลบ ----------
insert into r values ('dup', public.alevel_submit((select v from t where k = 'p1'), 'S01', '["3","5","46.1","-12"]'));
select pg_temp.ok((select v ->> 'status' from r where k = 'dup') = 'duplicate'
  and (select (v -> 'existing' ->> 'score')::numeric from r where k = 'dup') = 8, 'สแกนชุดเดิมซ้ำ → ถามก่อนแทนที่');
insert into r values ('rep', public.alevel_submit((select v from t where k = 'p1'), 'S01', '["3","5","46.1","-12.0"]', '2', null, '[]', true));
select pg_temp.ok((select v ->> 'status' from r where k = 'rep') = 'replaced'
  and (select (v ->> 'score')::numeric from r where k = 'rep') = 16
  and (select v ->> 'set_mismatch' from r where k = 'rep') = 'true', 'แทนที่ผล: เต็ม 16 · ระบายรหัสชุดผิดถูกแจ้ง');
insert into r values ('blank', public.alevel_submit((select v from t where k = 'p1'), 'S02', '[null]'));
select pg_temp.ok((select (v ->> 'score')::numeric from r where k = 'blank') = 0
  and (select v -> 'errors' -> 0 from r where k = 'blank') = 'null'::jsonb, 'ไม่ตอบ = 0 คะแนน ไม่มีรหัสความผิดพลาด');
select pg_temp.fails(format($q$select public.alevel_submit(%L, 'S01', '["1"]')$q$, (select v from t where k = 'p1')),
  'จำนวนคำตอบไม่ตรง', 'จำนวนคำตอบไม่ครบถูกปฏิเสธ');
select pg_temp.fails(format($q$select public.alevel_submit(%L, 'S09', '[]')$q$, (select v from t where k = 'p1')),
  'ไม่พบชุด', 'ชุดที่ไม่มีถูกปฏิเสธ');
select public.alevel_result_delete((select v from t where k = 'p1'), 'S02');
select pg_temp.fails(format($q$select public.alevel_result_delete(%L, 'S02')$q$, (select v from t where k = 'p1')),
  'ไม่พบผล', 'ลบผลที่ไม่มี');

-- ---------- ฉ) รายงาน ----------
insert into r values ('rep2', public.alevel_report((select v from t where k = 'p1')));
select pg_temp.ok((select v -> 'learner' ->> 'name' from r where k = 'rep2') = 'พี่ตงตง'
  and jsonb_array_length((select v -> 'items' from r where k = 'rep2')) = 5
  and jsonb_array_length((select v -> 'results' from r where k = 'rep2')) = 1
  and (select v -> 'results' -> 0 ->> 'set_no' from r where k = 'rep2') = '1'
  and (select v -> 'rules' ->> 'minN' from r where k = 'rep2') = '3', 'รายงาน: ผู้เรียน ข้อมูลรายข้อทุกชุด ผลชุด 1 เกณฑ์');
select pg_temp.ok((select v::text from r where k = 'rep2') not like '%"answer"%'
  and (select v::text from r where k = 'rep2') not like '%"dist"%'
  and (select v::text from r where k = 'rep2') not like '%"wrong"%', 'รายงานไม่มีเฉลย/ตารางตัวลวง');
select pg_temp.ok((select jsonb_array_length(v -> 0 -> 'results') from (select public.alevel_learner_list() v) z) = 1,
  'รายชื่อผู้เรียนมีคะแนนรายชุด');

-- ---------- ช) ลบผู้เรียน ----------
select public.alevel_learner_delete((select v from t where k = 'p1'));
select pg_temp.ok(not exists (select 1 from alevel_results), 'ลบผู้เรียนแล้วผลทุกชุดถูกลบตาม');

select set_config('request.jwt.claim.sub', '', false);
-- ล้างข้อมูลทดสอบ (ทดสอบเฟสถัดไปใช้ฐานเดียวกันและนับผู้ใช้จากศูนย์)
delete from alevel_sets where code in ('S01', 'S02');
delete from alevel_errors where error_id like 'E-90_';
delete from alevel_groups where code in ('X1', 'X2');
delete from auth.users where email like '%@alevel.test';
select pg_temp.ok((select count(*) from profiles) = 0 and (select count(*) from alevel_items) = 0, 'ล้างข้อมูลทดสอบ A-Level');
select pg_temp.ok(true, 'PASSED ห้อง A-Level');
