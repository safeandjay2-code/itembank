-- ทดสอบลิงก์การ์ดทักษะ A-Level (migration 0022) — ข้อมูลสมมติทั้งหมด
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

insert into auth.users(id, email) values ('00000000-0000-0000-0000-00000000f7a1', 'owner@cards.test'), ('00000000-0000-0000-0000-00000000f7c1', 'teacher@cards.test');
update profiles set role = 'owner' where id = '00000000-0000-0000-0000-00000000f7a1';
update profiles set role = 'teacher' where id = '00000000-0000-0000-0000-00000000f7c1';
insert into alevel_groups(code, ord, name, strand, weight) values ('X1', 901, 'การ์ดหนึ่ง', 'หัวข้อการ์ด', 3), ('X2', 902, 'การ์ดสอง', 'หัวข้อการ์ด', 3)
  on conflict (code) do update set ord = excluded.ord, name = excluded.name, strand = excluded.strand;
insert into alevel_cards(code, group_code, title, student_url, key_url) values
  ('X1', 'X1', null, 'https://drive.google.com/file/d/s1/view', 'https://drive.google.com/file/d/k1/view'),
  ('X1-0', 'X1', 'ปูพื้นการ์ดหนึ่ง', 'https://drive.google.com/file/d/s0/view', null);
select pg_temp.fails($q$insert into alevel_cards(code, group_code, student_url) values ('X2', 'X2', 'https://evil.example/x')$q$, 'student_url', 'ลิงก์นอก Drive ถูกปฏิเสธ');
select pg_temp.fails($q$insert into alevel_cards(code, group_code) values ('X2-0', 'X2')$q$, 'check', 'การ์ดปูพื้นต้องมีชื่อ');

select pg_temp.as_user('00000000-0000-0000-0000-00000000f7a1');
set role authenticated;
select pg_temp.ok((select string_agg(c ->> 'code', ',' order by n) = 'X1-0,X1,X2' from jsonb_array_elements(public.alevel_card_list()) with ordinality a(c, n)
  where c ->> 'strand' = 'หัวข้อการ์ด'), 'เรียงการ์ดปูพื้นก่อนการ์ดทักษะ และมีทักษะที่ยังไม่มีการ์ด');
select pg_temp.ok((select c ->> 'name' = 'การ์ดหนึ่ง' and c ->> 'key_url' like '%/k1/%' from jsonb_array_elements(public.alevel_card_list()) c where c ->> 'code' = 'X1'), 'ชื่อการ์ดตรงกับชื่อทักษะ');
select pg_temp.ok((select c -> 'student_url' = 'null'::jsonb from jsonb_array_elements(public.alevel_card_list()) c where c ->> 'code' = 'X2'), 'ทักษะที่ไม่มีการ์ด ลิงก์ว่าง');
select pg_temp.fails($q$select * from public.alevel_cards$q$, 'permission denied', 'อ่านตารางตรงไม่ได้');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000f7c1');
set role authenticated;
select pg_temp.fails($q$select public.alevel_card_list()$q$, 'เฉพาะผู้ดูแล', 'ครูทั่วไปดูการ์ดไม่ได้');
reset role;
select pg_temp.as_user(null);
set role anon;
select pg_temp.fails($q$select public.alevel_card_list()$q$, 'permission denied', 'คนไม่ล็อกอินดูการ์ดไม่ได้');
reset role;
delete from alevel_cards; delete from alevel_groups where code in ('X1', 'X2');
delete from auth.users where email like '%@cards.test';
\echo 'test_alevel_cards: ALL PASSED'
