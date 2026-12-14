-- ทดสอบขั้นส่งรายงาน A-Level (migration 0020)
--   นักเรียนเห็นรอบล่าสุดที่สอบครบก่อน → กดรับทราบ (หรือครูบันทึกว่าดูด้วยกันแล้ว) → ครูยืนยันทุกรอบ → ผู้ปกครองเห็นฉบับที่ยืนยัน
--   ผลที่สแกนเพิ่ม/แก้หลังยืนยันไม่ถึงผู้ปกครองจนกว่าครูยืนยันใหม่ · สิทธิ์ · ไม่มีชุดที่ 6 เฉลย หรือตัวลวง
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
  ('00000000-0000-0000-0000-00000000f5a1', 'owner@alevels.test'),
  ('00000000-0000-0000-0000-00000000f5a2', 'admin@alevels.test'),
  ('00000000-0000-0000-0000-00000000f5c1', 'teacher@alevels.test'),
  ('00000000-0000-0000-0000-00000000f5d1', 'onet@alevels.test');
update profiles set role = 'owner' where id = '00000000-0000-0000-0000-00000000f5a1';
update profiles set role = 'admin' where id = '00000000-0000-0000-0000-00000000f5a2';
update profiles set role = 'teacher' where id = '00000000-0000-0000-0000-00000000f5c1';
update profiles set role = 'onet' where id = '00000000-0000-0000-0000-00000000f5d1';

insert into alevel_groups(code, ord, name, strand, weight) values ('Y1', 1, 'ทักษะทดสอบหนึ่ง', 'หัวข้อทดสอบ', 7);
insert into alevel_errors(error_id, label, group_code) values ('E-952', 'คำอธิบายลับ', 'Y1');
insert into alevel_sets(code, set_no, bubble_code, title)
  select 'S0' || n, n, n::text, case when n = 6 then 'ชุดสำรองทดสอบ' else 'ชุดทดสอบ ' || n end from generate_series(1, 6) n;
insert into alevel_items(set_code, item_no, kind, answer, points, groups, dist, wrong)
  select 'S0' || n, 1, 'mcq5', '4', 3, '[{"code":"Y1","main":true}]', '{"2":"E-952"}', '[]' from generate_series(1, 6) n;

create temp table t(k text primary key, v text);
grant all on t to anon, authenticated;
create or replace function pg_temp.v(p text) returns text language sql as $$ select v from t where k = p $$;
grant execute on function pg_temp.v(text) to anon, authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-00000000f5a1');
insert into t values ('p', public.alevel_learner_save(null, 'นักเรียนส่งรายงาน', 4)::text);
insert into t values ('st', public.alevel_student_link_create(pg_temp.v('p')::uuid) ->> 'token');
insert into t values ('pt', public.alevel_link_create(pg_temp.v('p')::uuid) ->> 'token');
select pg_temp.ok(pg_temp.v('st') ~ '^[0-9a-f]{64}$' and pg_temp.v('st') <> pg_temp.v('pt'), 'ลิงก์นักเรียนแยกจากลิงก์ผู้ปกครอง');
insert into t values ('s0', public.alevel_send_state(pg_temp.v('p')::uuid)::text);
select pg_temp.ok((pg_temp.v('s0')::jsonb ->> 'ready_round') is null and jsonb_array_length(pg_temp.v('s0')::jsonb -> 'rounds') = 3
  and not (pg_temp.v('s0')::jsonb -> 'rounds' @> '[{"ready":true}]')
  and pg_temp.v('s0')::jsonb -> 'student_link' ->> 'token' = pg_temp.v('st')
  and pg_temp.v('s0')::jsonb -> 'parent_link' ->> 'token' = pg_temp.v('pt'), 'สถานะเริ่มต้น: 3 รอบ ยังไม่ครบสักรอบ มีลิงก์ทั้งสอง');
select pg_temp.fails(format($q$select public.alevel_release(%L, 1)$q$, pg_temp.v('p')), 'ยังสอบไม่ครบ', 'ยังสอบไม่ครบ: ยืนยันไม่ได้');
select pg_temp.fails(format($q$select public.alevel_mark_seen(%L, 1)$q$, pg_temp.v('p')), 'ยังสอบไม่ครบ', 'ยังสอบไม่ครบ: บันทึกว่าดูแล้วไม่ได้');

-- นักเรียนเปิดก่อนสอบครบ
select pg_temp.as_user(null, '/rpc/alevel_student_report');
set role anon;
insert into t values ('r0', public.alevel_student_report(pg_temp.v('st'))::text);
select pg_temp.ok(pg_temp.v('r0')::jsonb -> 'learner' ->> 'name' = 'นักเรียนส่งรายงาน' and (pg_temp.v('r0')::jsonb ->> 'round') is null
  and jsonb_array_length(pg_temp.v('r0')::jsonb -> 'results') = 0, 'นักเรียน (ไม่ล็อกอิน) เปิดได้ ยังไม่มีผลเมื่อสอบไม่ครบ');
select pg_temp.fails(format($q$select public.alevel_student_ack(%L, 1)$q$, pg_temp.v('st')), 'ยังไม่มีรายงานรอบนี้', 'ยังไม่ครบ: กดรับทราบไม่ได้');
select pg_temp.fails($q$select public.alevel_student_report('xyz')$q$, 'ไม่ถูกต้อง', 'ลิงก์นักเรียนรูปแบบผิดถูกปฏิเสธ');
select pg_temp.fails(format($q$select public.alevel_student_report(%L)$q$, pg_temp.v('pt')), 'ใช้ไม่ได้แล้ว', 'ลิงก์ผู้ปกครองใช้เป็นลิงก์นักเรียนไม่ได้');
select pg_temp.fails(format($q$select public.alevel_parent_report(%L)$q$, pg_temp.v('st')), 'ใช้ไม่ได้แล้ว', 'ลิงก์นักเรียนใช้เป็นลิงก์ผู้ปกครองไม่ได้');
reset role;

-- สอบชุด 1–2 ครบ (รอบ 1)
select pg_temp.as_user('00000000-0000-0000-0000-00000000f5a1');
select public.alevel_submit(pg_temp.v('p')::uuid, 'S01', '["2"]');
select pg_temp.ok((public.alevel_send_state(pg_temp.v('p')::uuid) ->> 'ready_round') is null, 'มีแค่ชุดที่ 1 ยังไม่ครบรอบ');
select public.alevel_submit(pg_temp.v('p')::uuid, 'S02', '["4"]');
select public.alevel_submit(pg_temp.v('p')::uuid, 'S06', '["4"]');
select pg_temp.ok((public.alevel_send_state(pg_temp.v('p')::uuid) ->> 'ready_round')::int = 1, 'ชุด 1–2 ครบ: รอบ 1 พร้อม');
select pg_temp.fails(format($q$select public.alevel_release(%L, 1)$q$, pg_temp.v('p')), 'นักเรียนยังไม่ได้ดู', 'นักเรียนยังไม่ดู: ครูยืนยันไม่ได้');
select pg_temp.fails(format($q$select public.alevel_release(%L, 2)$q$, pg_temp.v('p')), 'ยังสอบไม่ครบ', 'รอบ 2 ยังไม่ครบ: ยืนยันไม่ได้');

select pg_temp.as_user(null, '/rpc/alevel_parent_report');
set role anon;
insert into t values ('q0', public.alevel_parent_report(pg_temp.v('pt'))::text);
select pg_temp.ok(jsonb_array_length(pg_temp.v('q0')::jsonb -> 'results') = 0 and (pg_temp.v('q0')::jsonb ->> 'round') is null
  and pg_temp.v('q0')::jsonb -> 'learner' ->> 'name' = 'นักเรียนส่งรายงาน', 'ผู้ปกครองยังไม่เห็นผลก่อนครูยืนยัน');
insert into t values ('r1', public.alevel_student_report(pg_temp.v('st'))::text);
select pg_temp.ok((pg_temp.v('r1')::jsonb ->> 'round')::int = 1 and jsonb_array_length(pg_temp.v('r1')::jsonb -> 'results') = 2
  and (pg_temp.v('r1')::jsonb ->> 'seen_at') is null, 'นักเรียนเห็นรอบ 1 (ชุด 1–2) ก่อน');
select pg_temp.fails(format($q$select public.alevel_student_ack(%L, 2)$q$, pg_temp.v('st')), 'ยังไม่มีรายงานรอบนี้', 'รับทราบรอบที่ยังไม่มีไม่ได้');
select pg_temp.ok(public.alevel_student_ack(pg_temp.v('st'), 1) is not null, 'นักเรียนกดรับทราบรอบ 1');
select pg_temp.ok((public.alevel_student_report(pg_temp.v('st')) ->> 'seen_at') is not null, 'หน้านักเรียนแสดงว่ารับทราบแล้ว');
select pg_temp.fails('select count(*) from alevel_report_rounds', 'permission denied', 'anon อ่านตารางสถานะรอบตรงไม่ได้');
select pg_temp.fails('select count(*) from alevel_student_links', 'permission denied', 'anon อ่านตารางลิงก์นักเรียนตรงไม่ได้');
select pg_temp.fails(format($q$select public.alevel_release(%L, 1)$q$, pg_temp.v('p')), 'permission denied', 'anon ยืนยันส่งไม่ได้');
select pg_temp.fails(format($q$select public.alevel_send_state(%L)$q$, pg_temp.v('p')), 'permission denied', 'anon ดูสถานะการส่งไม่ได้');
select pg_temp.fails(format($q$select public.alevel_mark_seen(%L, 1)$q$, pg_temp.v('p')), 'permission denied', 'anon บันทึกว่าดูแล้วไม่ได้');
select pg_temp.fails(format($q$select public.alevel_report_payload(%L, 5)$q$, pg_temp.v('p')), 'permission denied', 'anon เรียกตัวสร้างข้อมูลรายงานตรงไม่ได้');
select pg_temp.fails(format($q$select public.alevel_ready_round(%L)$q$, pg_temp.v('p')), 'permission denied', 'anon เรียกตัวตรวจรอบตรงไม่ได้');
reset role;

-- สิทธิ์ฝั่งครู
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000f5c1');
select pg_temp.fails(format($q$select public.alevel_release(%L, 1)$q$, pg_temp.v('p')), 'เฉพาะผู้ดูแลระบบ', 'ครูทั่วไปยืนยันส่งไม่ได้');
select pg_temp.as_user('00000000-0000-0000-0000-00000000f5a2');
select pg_temp.fails(format($q$select public.alevel_release(%L, 1)$q$, pg_temp.v('p')), 'ไม่พบผู้เรียน', 'ผู้ดูแลคนอื่นยืนยันแทนไม่ได้');
select pg_temp.fails(format($q$select public.alevel_send_state(%L)$q$, pg_temp.v('p')), 'ไม่พบผู้เรียน', 'ผู้ดูแลคนอื่นดูสถานะการส่งไม่ได้');
select pg_temp.fails(format($q$select public.alevel_report_payload(%L, 5)$q$, pg_temp.v('p')), 'permission denied', 'ผู้ล็อกอินเรียกตัวสร้างข้อมูลรายงานตรงไม่ได้');
reset role;

-- ครูยืนยันรอบ 1
select pg_temp.as_user('00000000-0000-0000-0000-00000000f5a1');
select pg_temp.ok((public.alevel_release(pg_temp.v('p')::uuid, 1) ->> 'released_at') is not null, 'ครูยืนยันรอบ 1 หลังนักเรียนรับทราบ');
select pg_temp.ok(public.alevel_send_state(pg_temp.v('p')::uuid) -> 'rounds' -> 0 @> '{"ready":true,"seen_via":"link","changed":false}'
  and (public.alevel_send_state(pg_temp.v('p')::uuid) -> 'rounds' -> 0 ->> 'released_at') is not null, 'สถานะรอบ 1: รับทราบผ่านลิงก์ ยืนยันแล้ว');
select pg_temp.as_user(null, '/rpc/alevel_parent_report');
set role anon;
insert into t values ('q1', public.alevel_parent_report(pg_temp.v('pt'))::text);
select pg_temp.ok((pg_temp.v('q1')::jsonb ->> 'round')::int = 1 and jsonb_array_length(pg_temp.v('q1')::jsonb -> 'results') = 2
  and (pg_temp.v('q1')::jsonb ->> 'released_at') is not null, 'ผู้ปกครองเห็นรอบ 1 หลังครูยืนยัน');
reset role;

-- สอบชุด 3–4 + แก้ผลชุด 1: ผู้ปกครองยังเห็นฉบับที่ยืนยัน
select pg_temp.as_user('00000000-0000-0000-0000-00000000f5a1');
select public.alevel_submit(pg_temp.v('p')::uuid, 'S03', '["4"]');
select public.alevel_submit(pg_temp.v('p')::uuid, 'S04', '[null]');
select public.alevel_submit(pg_temp.v('p')::uuid, 'S01', '["4"]', p_replace => true);
insert into t values ('s2', public.alevel_send_state(pg_temp.v('p')::uuid)::text);
select pg_temp.ok((pg_temp.v('s2')::jsonb ->> 'ready_round')::int = 2 and pg_temp.v('s2')::jsonb -> 'rounds' -> 0 @> '{"changed":true}'
  and pg_temp.v('s2')::jsonb -> 'rounds' -> 1 @> '{"ready":true,"student_seen_at":null,"released_at":null}',
  'รอบ 2 พร้อม · รอบ 1 แจ้งว่าผลเปลี่ยนหลังยืนยัน');
select pg_temp.as_user(null, '/rpc/alevel_parent_report');
set role anon;
insert into t values ('q2', public.alevel_parent_report(pg_temp.v('pt'))::text);
select pg_temp.ok((pg_temp.v('q2')::jsonb ->> 'round')::int = 1 and jsonb_array_length(pg_temp.v('q2')::jsonb -> 'results') = 2
  and (pg_temp.v('q2')::jsonb -> 'results' -> 0 ->> 'score')::numeric = 0, 'ผู้ปกครองยังเห็นฉบับเดิม (รอบ 1 ผลก่อนแก้) จนกว่าครูยืนยันใหม่');
insert into t values ('r2', public.alevel_student_report(pg_temp.v('st'))::text);
select pg_temp.ok((pg_temp.v('r2')::jsonb ->> 'round')::int = 2 and jsonb_array_length(pg_temp.v('r2')::jsonb -> 'results') = 4
  and (pg_temp.v('r2')::jsonb ->> 'seen_at') is null, 'นักเรียนเห็นรอบ 2 ก่อน (ชุด 1–4)');
reset role;

select pg_temp.as_user('00000000-0000-0000-0000-00000000f5a1');
select public.alevel_release(pg_temp.v('p')::uuid, 1);
select pg_temp.ok(public.alevel_send_state(pg_temp.v('p')::uuid) -> 'rounds' -> 0 @> '{"changed":false}', 'ยืนยันรอบ 1 ใหม่: ใช้ผลล่าสุด');
select public.alevel_mark_seen(pg_temp.v('p')::uuid, 2);
select pg_temp.ok(public.alevel_send_state(pg_temp.v('p')::uuid) -> 'rounds' -> 1 @> '{"seen_via":"teacher"}', 'ครูบันทึกว่าดูรอบ 2 กับนักเรียนแล้ว');
select public.alevel_release(pg_temp.v('p')::uuid, 2);
select pg_temp.as_user(null, '/rpc/alevel_parent_report');
set role anon;
insert into t values ('q3', public.alevel_parent_report(pg_temp.v('pt'))::text);
select pg_temp.ok((pg_temp.v('q3')::jsonb ->> 'round')::int = 2 and jsonb_array_length(pg_temp.v('q3')::jsonb -> 'results') = 4
  and (pg_temp.v('q3')::jsonb -> 'results' -> 0 ->> 'score')::numeric = 3, 'ผู้ปกครองเห็นรอบ 2 หลังครูยืนยัน');
select pg_temp.ok(not (pg_temp.v('q3')::jsonb -> 'sets' @> '[{"set_no":6}]') and not (pg_temp.v('q3')::jsonb -> 'results' @> '[{"set_no":6}]')
  and not (pg_temp.v('r2')::jsonb -> 'sets' @> '[{"set_no":6}]') and not (pg_temp.v('r2')::jsonb -> 'results' @> '[{"set_no":6}]'),
  'ไม่มีชุดที่ 6 ทั้งหน้านักเรียนและผู้ปกครอง');
select pg_temp.ok(pg_temp.v(x) not like '%"answer"%' and pg_temp.v(x) not like '%"answers"%' and pg_temp.v(x) not like '%"dist"%'
  and pg_temp.v(x) not like '%E-952%' and pg_temp.v(x) not like '%คำอธิบายลับ%' and pg_temp.v(x) not like '%ชุดสำรอง%'
  and pg_temp.v(x) not like '%' || pg_temp.v('p') || '%', 'ไม่มีเฉลย ตัวลวง คำตอบ รหัสความผิดพลาด หรือรหัสผู้เรียน: ' || x)
  from unnest(array['r2', 'q3']) x;
reset role;

select pg_temp.as_user('00000000-0000-0000-0000-00000000f5a1');
select public.alevel_unrelease(pg_temp.v('p')::uuid, 2);
select pg_temp.ok((public.alevel_parent_report(pg_temp.v('pt')) ->> 'round')::int = 1, 'ยกเลิกการยืนยันรอบ 2: ผู้ปกครองกลับไปเห็นรอบ 1');

-- ด่านกลางสำหรับบัญชี onet
select pg_temp.as_user('00000000-0000-0000-0000-00000000f5d1', '/rpc/alevel_student_report');
select public.app_pre_request();
select pg_temp.as_user('00000000-0000-0000-0000-00000000f5d1', '/rpc/alevel_student_ack');
select public.app_pre_request();
select pg_temp.ok(true, 'ด่านกลาง: บัญชี onet เปิดลิงก์นักเรียนและกดรับทราบได้');
select pg_temp.as_user('00000000-0000-0000-0000-00000000f5d1', '/rpc/alevel_release');
select pg_temp.fails('select public.app_pre_request()', 'เฉพาะห้อง O-NET', 'ด่านกลางกันบัญชี onet เรียกการยืนยันส่ง');

-- ยกเลิกลิงก์ / ลบผู้เรียน
select pg_temp.as_user('00000000-0000-0000-0000-00000000f5a1');
select public.alevel_student_link_revoke(pg_temp.v('p')::uuid);
select pg_temp.fails(format($q$select public.alevel_student_report(%L)$q$, pg_temp.v('st')), 'ใช้ไม่ได้แล้ว', 'ยกเลิกลิงก์นักเรียนแล้วเปิดไม่ได้');
select public.alevel_student_link_create(pg_temp.v('p')::uuid);
select public.alevel_learner_delete(pg_temp.v('p')::uuid);
select pg_temp.ok(not exists (select 1 from alevel_student_links) and not exists (select 1 from alevel_report_rounds)
  and not exists (select 1 from alevel_parent_links), 'ลบผู้เรียนแล้วลิงก์และสถานะรอบถูกลบตาม');

-- ล้างข้อมูลทดสอบ
select set_config('request.jwt.claim.sub', '', false);
delete from alevel_sets where code like 'S0_';
delete from alevel_errors where error_id = 'E-952';
delete from alevel_groups where code = 'Y1';
delete from auth.users where email like '%@alevels.test';
select pg_temp.ok((select count(*) from profiles) = 0 and (select count(*) from alevel_items) = 0, 'ล้างข้อมูลทดสอบขั้นส่งรายงาน');
select pg_temp.ok(true, 'PASSED ขั้นส่งรายงาน A-Level');
