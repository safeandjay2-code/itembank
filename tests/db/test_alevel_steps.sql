-- ทดสอบวิเคราะห์รายขั้น A-Level (migration 0021) — ข้อมูลสมมติทั้งหมด
\set ON_ERROR_STOP on
\set QUIET on
set client_min_messages = warning;
create or replace function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FAIL: %', msg; end if; raise notice 'PASS: %', msg; end $$;
create or replace function pg_temp.fails(sql text, pattern text, msg text) returns void language plpgsql as $$
begin
  begin execute sql; exception when others then
    if sqlerrm not ilike '%' || pattern || '%' then raise exception 'FAIL: % (ข้อความไม่ตรง: %)', msg, sqlerrm; end if;
    raise notice 'PASS: %', msg; return;
  end;
  raise exception 'FAIL: % (ไม่เกิดข้อผิดพลาด)', msg;
end $$;
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(p::text, ''), false), set_config('request.path', '/rpc/alevel_x', false), set_config('request.method', 'POST', false);
$$;
grant execute on function pg_temp.ok(boolean, text), pg_temp.fails(text, text, text) to anon, authenticated;
set client_min_messages = notice;

insert into auth.users(id, email) values ('00000000-0000-0000-0000-00000000f6a1', 'owner@steps.test'), ('00000000-0000-0000-0000-00000000f6c1', 'teacher@steps.test'),
  ('00000000-0000-0000-0000-00000000f6a2', 'admin2@steps.test');
update profiles set role = 'owner' where id = '00000000-0000-0000-0000-00000000f6a1';
update profiles set role = 'admin' where id = '00000000-0000-0000-0000-00000000f6a2';
update profiles set role = 'teacher' where id = '00000000-0000-0000-0000-00000000f6c1';
insert into alevel_groups(code, ord, name, strand, weight) values ('W1', 1, 'ทักษะหนึ่ง', 'หัวข้อ', 7), ('W2', 2, 'ทักษะสอง', 'หัวข้อ', 3);
insert into alevel_sets(code, set_no, bubble_code, title) select 'S0' || n, n, n::text, 'ชุด ' || n from generate_series(1, 6) n;
insert into alevel_items(set_code, item_no, kind, answer, points, groups)
  select 'S0' || n, q, 'mcq5', '4', 3, '[{"code":"W1","main":true}]' from generate_series(1, 6) n, generate_series(1, 2) q;
insert into alevel_item_steps(set_code, item_no, step_no, label, group_code)
  select 'S0' || n, q, k, 'ขั้น ' || k, case when k = 2 then 'W2' else 'W1' end from unnest(array[1, 2, 6]) n, generate_series(1, 2) q, generate_series(1, 2 + q - 1) k;

create temp table t(k text primary key, v text);
grant all on t to anon, authenticated;
create or replace function pg_temp.v(p text) returns text language sql as $$ select v from t where k = p $$;
grant execute on function pg_temp.v(text) to anon, authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-00000000f6a1');
set role authenticated;
insert into t values ('p', public.alevel_learner_save(null, 'นักเรียนรายขั้น', 5)::text);
insert into t select 'sl', public.alevel_student_link_create(pg_temp.v('p')::uuid) ->> 'token';
insert into t select 'pl', public.alevel_link_create(pg_temp.v('p')::uuid) ->> 'token';
select pg_temp.fails($q$select public.alevel_steps_save(pg_temp.v('p')::uuid, 'S01', '[[null,null],[null,null,null]]')$q$, 'ต้องสแกน', 'ยังไม่สแกน บันทึกรายขั้นไม่ได้');
select public.alevel_submit(pg_temp.v('p')::uuid, 'S0' || n, '["4","1"]', n::text) from unnest(array[1, 2, 6]) n;
select pg_temp.ok((public.alevel_send_state(pg_temp.v('p')::uuid) ->> 'ready_round') is null, 'สแกนครบแต่ยังไม่วิเคราะห์: รอบ 1 ยังไม่พร้อม');
select pg_temp.fails($q$select public.alevel_steps_save(pg_temp.v('p')::uuid, 'S01', '[["ok","ok"]]')$q$, 'จำนวนข้อ', 'จำนวนข้อผิดถูกปฏิเสธ');
select pg_temp.fails($q$select public.alevel_steps_save(pg_temp.v('p')::uuid, 'S01', '[["ok","ok"],["ok","ok"]]')$q$, 'จำนวนขั้น', 'จำนวนขั้นผิดถูกปฏิเสธ');
select pg_temp.fails($q$select public.alevel_steps_save(pg_temp.v('p')::uuid, 'S01', '[["ok","ok"],null]')$q$, 'จำนวนขั้น', 'ข้อที่ไม่ใช่อาร์เรย์ถูกปฏิเสธ');
select pg_temp.fails($q$select public.alevel_steps_save(pg_temp.v('p')::uuid, 'S01', '[["ok","x"],[null,null,null]]')$q$, 'ไม่รู้จัก', 'ค่าแปลกถูกปฏิเสธ');
select pg_temp.fails($q$select public.alevel_steps_save(pg_temp.v('p')::uuid, 'S01', '[[null,null],[null,null,null]]', true)$q$, 'ยังไม่ได้ติ๊ก', 'ยืนยันครบทั้งที่ว่างหมดไม่ได้');
select pg_temp.fails($q$select public.alevel_steps_save(pg_temp.v('p')::uuid, 'S03', '[[],[]]')$q$, 'ต้องสแกน', 'ชุดที่ไม่มีผลถูกปฏิเสธ');
select public.alevel_steps_save(pg_temp.v('p')::uuid, 'S01', '[["ok","ok"],["ok","fix",null]]');
select pg_temp.ok((select jsonb_array_length(r -> 'marks') = 1 and r -> 'marks' -> 0 ->> 'done_at' is null and jsonb_array_length(r -> 'steps') = 6
  from (select public.alevel_report(pg_temp.v('p')::uuid) r) x), 'ครูเห็นร่างและรายการขั้นทุกชุด');
select public.alevel_steps_save(pg_temp.v('p')::uuid, 'S01', '[["ok","ok"],["ok","fix",null]]', true);
select pg_temp.ok((public.alevel_send_state(pg_temp.v('p')::uuid) ->> 'ready_round') is null, 'วิเคราะห์ชุดเดียว รอบ 1 ยังไม่พร้อม');
select public.alevel_steps_save(pg_temp.v('p')::uuid, 'S02', '[["ok","slip"],["fix",null,null]]', true);
select public.alevel_steps_save(pg_temp.v('p')::uuid, 'S06', '[["ok","ok"],["ok","ok","ok"]]', true);
select pg_temp.ok((public.alevel_send_state(pg_temp.v('p')::uuid) ->> 'ready_round')::int = 1, 'วิเคราะห์ครบสองชุด รอบ 1 พร้อม');
reset role;
select pg_temp.as_user(null);
set role anon;
select pg_temp.ok((select jsonb_array_length(r -> 'marks') = 2 and r -> 'marks' -> 1 -> 'marks' -> 0 ->> 1 = 'slip'
  and not exists (select 1 from jsonb_array_elements(r -> 'steps') s where (s ->> 'set_no')::int > 5)
  from (select public.alevel_student_report(pg_temp.v('sl')) r) x), 'นักเรียนเห็นผลรายขั้นชุด 1–2 ไม่มีชุด 6');
select pg_temp.ok((select jsonb_array_length(r -> 'marks') = 0 from (select public.alevel_parent_report(pg_temp.v('pl')) r) x), 'ผู้ปกครองยังไม่เห็นจนกว่าครูยืนยัน');
select pg_temp.fails($q$select public.alevel_steps_save(pg_temp.v('p')::uuid, 'S01', '[["ok","ok"],["ok","ok","ok"]]')$q$, 'permission denied', 'คนไม่ล็อกอินบันทึกไม่ได้');
select pg_temp.fails($q$select public.alevel_marks_json(pg_temp.v('p')::uuid, 9, false)$q$, 'permission denied', 'เรียกตัวช่วยตรงไม่ได้');
select pg_temp.fails($q$select * from public.alevel_step_marks$q$, 'permission denied', 'อ่านตารางตรงไม่ได้');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000f6a2');
set role authenticated;
select pg_temp.fails($q$select public.alevel_steps_save(pg_temp.v('p')::uuid, 'S01', '[["ok","ok"],["ok","ok","ok"]]')$q$, 'ไม่พบผู้เรียน', 'ผู้ดูแลคนอื่นแก้ไม่ได้');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000f6c1');
set role authenticated;
select pg_temp.fails($q$select public.alevel_steps_save(pg_temp.v('p')::uuid, 'S01', '[["ok","ok"],["ok","ok","ok"]]')$q$, 'เฉพาะผู้ดูแล', 'ครูทั่วไปแก้ไม่ได้');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000f6a1');
set role authenticated;
select public.alevel_mark_seen(pg_temp.v('p')::uuid, 1);
select public.alevel_release(pg_temp.v('p')::uuid, 1);
select pg_temp.ok((public.alevel_send_state(pg_temp.v('p')::uuid) -> 'rounds' -> 0 ->> 'changed')::boolean is false, 'หลังยืนยัน ผลยังตรงกัน');
select pg_sleep(0.01);
select public.alevel_steps_save(pg_temp.v('p')::uuid, 'S01', '[["ok","ok"],["ok","ok","ok"]]', true);
select pg_temp.ok((public.alevel_send_state(pg_temp.v('p')::uuid) -> 'rounds' -> 0 ->> 'changed')::boolean, 'แก้ผลรายขั้นหลังยืนยัน ครูได้รับแจ้งว่าผลเปลี่ยน');
select pg_temp.ok((public.alevel_parent_report(pg_temp.v('pl')) -> 'marks' -> 0 -> 'marks' -> 1 ->> 1) = 'fix', 'ผู้ปกครองยังเห็นฉบับที่ยืนยัน');
select public.alevel_submit(pg_temp.v('p')::uuid, 'S01', '["4","4"]', '1', null, '[]', true);
select pg_temp.ok(jsonb_array_length(public.alevel_report(pg_temp.v('p')::uuid) -> 'marks') = 3, 'สแกนแทนที่ ผลรายขั้นยังอยู่');
select public.alevel_result_delete(pg_temp.v('p')::uuid, 'S01');
select pg_temp.ok(jsonb_array_length(public.alevel_report(pg_temp.v('p')::uuid) -> 'marks') = 2, 'ลบผลชุด ผลรายขั้นของชุดนั้นถูกลบด้วย');
reset role;
delete from alevel_learners; delete from alevel_sets; delete from alevel_errors; delete from alevel_groups;
delete from auth.users where email like '%@steps.test';
