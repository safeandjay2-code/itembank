-- =====================================================================
-- 0020_alevel_send.sql — ขั้นส่งรายงาน A-Level (เฟส 5): นักเรียนเห็นก่อน → ครูยืนยันทุกครั้ง → ผู้ปกครองเห็น
--   รอบรายงาน 3 รอบตามแผนคอร์ส: รอบ 1 = หลังชุด 1–2 · รอบ 2 = หลังชุด 3–4 · รอบ 3 = หลังชุด 5 (ชุด 6 ไม่อยู่ในรอบใด)
--   * alevel_student_links: ลิงก์นักเรียน 1 ลิงก์ต่อผู้เรียน (แยกจากลิงก์ผู้ปกครอง) — เห็นรายงานรอบล่าสุดที่สอบครบแล้ว
--     และกด "รับทราบรายงาน" ได้ (alevel_student_ack)
--   * alevel_report_rounds: สถานะรายรอบ — นักเรียนรับทราบเมื่อไร (ผ่านลิงก์ หรือครูบันทึกว่าดูด้วยกันแล้ว)
--     และครูยืนยันส่งผู้ปกครองเมื่อไร พร้อม "ฉบับที่ยืนยัน" (payload) เก็บไว้ ณ ตอนกดยืนยัน
--   * ครูยืนยันได้เมื่อรอบนั้นสอบครบ และนักเรียนเห็นแล้วเท่านั้น · ยืนยันทีละรอบ ทุกครั้ง (ไม่มีการยืนยันอัตโนมัติ)
--   * alevel_parent_report (แทนของ 0019): ผู้ปกครองเห็นเฉพาะฉบับที่ครูยืนยันรอบล่าสุด — สแกนเพิ่ม/แก้ผลหลังยืนยัน
--     ผู้ปกครองยังเห็นฉบับเดิมจนกว่าครูจะยืนยันใหม่ · ยังไม่ยืนยันเลย = หน้ารอ (ไม่มีผลใด ๆ)
--   * ระบบไม่ส่งข้อความหรือลิงก์ให้ใคร ครูเป็นผู้ส่งลิงก์เอง
--   * เนื้อหาที่ออกนอกระบบเหมือน 0019: ไม่มีเฉลย ตัวลวง คำตอบที่ระบาย รหัส/คำอธิบายความผิดพลาด หรือชุดที่ 6
-- =====================================================================
begin;
select public.app_begin_migration('0020', 'alevel: send flow (student link + ack, teacher confirms each round before parents see it)');

create table public.alevel_student_links (
  learner_id uuid primary key references public.alevel_learners(id) on delete cascade,
  token      text not null unique check (token ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);

create table public.alevel_report_rounds (
  learner_id      uuid not null references public.alevel_learners(id) on delete cascade,
  round           smallint not null check (round between 1 and 3),
  student_seen_at timestamptz,
  seen_via        text check (seen_via in ('link', 'teacher')),
  released_at     timestamptz,
  payload         jsonb,          -- ฉบับที่ครูยืนยัน (ผลถึงชุดสุดท้ายของรอบ)
  data_at         timestamptz,    -- เวลาสแกนล่าสุดของผลในฉบับที่ยืนยัน (ใช้บอกครูว่าผลเปลี่ยนหลังยืนยัน)
  primary key (learner_id, round),
  check ((released_at is null) = (payload is null)),
  check (released_at is null or student_seen_at is not null)
);

alter table public.alevel_student_links enable row level security;
alter table public.alevel_report_rounds enable row level security;
-- ไม่มี policy: อ่าน/เขียนได้ผ่านฟังก์ชันด้านล่างเท่านั้น
revoke all on public.alevel_student_links from anon, authenticated;
revoke all on public.alevel_report_rounds from anon, authenticated;

-- ---------- ตัวช่วย (ไม่เปิดให้ใครเรียกตรง) ----------
create or replace function public.alevel_round_max_set(p_round int)
returns int language sql immutable as $$
  select case p_round when 1 then 2 when 2 then 4 when 3 then 5 end
$$;

-- รอบล่าสุดที่สอบครบ (ต้องมีผลครบทุกชุดตั้งแต่ชุดที่ 1 ถึงชุดสุดท้ายของรอบ) · null = ยังไม่ครบรอบแรก
create or replace function public.alevel_ready_round(p_learner uuid)
returns int language sql stable security definer set search_path = public as $$
  select max(r) from generate_series(1, 3) r
  where (select count(distinct s.set_no) from alevel_results x join alevel_sets s on s.code = x.set_code
         where x.learner_id = p_learner and s.set_no between 1 and public.alevel_round_max_set(r))
        = public.alevel_round_max_set(r)
$$;

create or replace function public.alevel_data_at(p_learner uuid, p_max_set int)
returns timestamptz language sql stable security definer set search_path = public as $$
  select max(x.scanned_at) from alevel_results x join alevel_sets s on s.code = x.set_code
  where x.learner_id = p_learner and s.set_no between 1 and p_max_set
$$;

-- ข้อมูลรายงานที่ออกนอกระบบ (รูปแบบเดียวกับ 0019) — ชุด/ข้อ 1–5 · ผลเฉพาะชุด 1..p_max_set (0 = ยังไม่มีผล)
create or replace function public.alevel_report_payload(p_learner uuid, p_max_set int)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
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
      where r.learner_id = p_learner and s.set_no between 1 and least(coalesce(p_max_set, 0), 5)), '[]'::jsonb))
$$;

-- ---------- ฝั่งครู (owner/admin เจ้าของผู้เรียน) ----------
create or replace function public.alevel_send_state(p_learner uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_ready int;
begin
  perform public.alevel_require_learner(p_learner);
  v_ready := public.alevel_ready_round(p_learner);
  return jsonb_build_object(
    'student_link', (select jsonb_build_object('token', k.token, 'created_at', k.created_at) from alevel_student_links k where k.learner_id = p_learner),
    'parent_link', (select jsonb_build_object('token', k.token, 'created_at', k.created_at) from alevel_parent_links k where k.learner_id = p_learner),
    'ready_round', v_ready,
    'rounds', (select jsonb_agg(jsonb_build_object(
        'round', r, 'ready', coalesce(r <= v_ready, false),
        'student_seen_at', x.student_seen_at, 'seen_via', x.seen_via, 'released_at', x.released_at,
        'changed', x.released_at is not null and x.data_at is distinct from public.alevel_data_at(p_learner, public.alevel_round_max_set(r)))
        order by r)
      from generate_series(1, 3) r left join alevel_report_rounds x on x.learner_id = p_learner and x.round = r));
end $$;

create or replace function public.alevel_student_link_create(p_learner uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k alevel_student_links;
begin
  perform public.alevel_require_learner(p_learner);
  insert into alevel_student_links(learner_id, token) values (p_learner, public.alevel_new_token())
  on conflict (learner_id) do update set token = excluded.token, created_at = now()
  returning * into k;
  return jsonb_build_object('token', k.token, 'created_at', k.created_at);
end $$;

create or replace function public.alevel_student_link_revoke(p_learner uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.alevel_require_learner(p_learner);
  delete from alevel_student_links where learner_id = p_learner;
end $$;

-- ครูบันทึกว่านักเรียนดูรายงานรอบนี้กับครูแล้ว (เช่น ดูด้วยกันในคาบ)
create or replace function public.alevel_mark_seen(p_learner uuid, p_round int)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.alevel_require_learner(p_learner);
  if p_round is null or p_round not between 1 and 3 then raise exception 'รอบรายงานไม่ถูกต้อง' using errcode = '22023'; end if;
  if coalesce(public.alevel_ready_round(p_learner), 0) < p_round then
    raise exception 'รอบนี้ยังสอบไม่ครบ' using errcode = '22023';
  end if;
  insert into alevel_report_rounds(learner_id, round, student_seen_at, seen_via) values (p_learner, p_round, now(), 'teacher')
  on conflict (learner_id, round) do update set student_seen_at = coalesce(alevel_report_rounds.student_seen_at, now()),
    seen_via = coalesce(alevel_report_rounds.seen_via, 'teacher');
end $$;

-- ครูยืนยันส่งรายงานรอบนี้ให้ผู้ปกครอง (กดใหม่ = ยืนยันฉบับล่าสุดแทนฉบับเดิม)
create or replace function public.alevel_release(p_learner uuid, p_round int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare x alevel_report_rounds; v_max int := public.alevel_round_max_set(p_round);
begin
  perform public.alevel_require_learner(p_learner);
  if v_max is null then raise exception 'รอบรายงานไม่ถูกต้อง' using errcode = '22023'; end if;
  if coalesce(public.alevel_ready_round(p_learner), 0) < p_round then
    raise exception 'รอบนี้ยังสอบไม่ครบ' using errcode = '22023';
  end if;
  select * into x from alevel_report_rounds where learner_id = p_learner and round = p_round for update;
  if not found or x.student_seen_at is null then
    raise exception 'นักเรียนยังไม่ได้ดูรายงานรอบนี้' using errcode = '22023';
  end if;
  update alevel_report_rounds set released_at = now(), payload = public.alevel_report_payload(p_learner, v_max),
    data_at = public.alevel_data_at(p_learner, v_max)
  where learner_id = p_learner and round = p_round returning * into x;
  return jsonb_build_object('round', x.round, 'released_at', x.released_at);
end $$;

create or replace function public.alevel_unrelease(p_learner uuid, p_round int)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.alevel_require_learner(p_learner);
  update alevel_report_rounds set released_at = null, payload = null, data_at = null
  where learner_id = p_learner and round = p_round;
end $$;

-- ---------- ฝั่งนักเรียน (ไม่ต้องล็อกอิน) ----------
create or replace function public.alevel_student_learner(p_token text)
returns public.alevel_learners language plpgsql stable security definer set search_path = public as $$
declare l alevel_learners;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then raise exception 'ลิงก์รายงานไม่ถูกต้อง' using errcode = '22023'; end if;
  select x.* into l from alevel_student_links k join alevel_learners x on x.id = k.learner_id where k.token = p_token;
  if not found then raise exception 'ลิงก์รายงานนี้ใช้ไม่ได้แล้ว' using errcode = '22023'; end if;
  return l;
end $$;

create or replace function public.alevel_student_report(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare l alevel_learners; v_round int;
begin
  l := public.alevel_student_learner(p_token);
  v_round := public.alevel_ready_round(l.id);
  return public.alevel_report_payload(l.id, coalesce(public.alevel_round_max_set(v_round), 0)) || jsonb_build_object(
    'learner', jsonb_build_object('name', l.name),
    'contact', public.app_setting_json('alevel.parent_contact', '{}'::jsonb),
    'round', v_round,
    'seen_at', (select student_seen_at from alevel_report_rounds where learner_id = l.id and round = v_round));
end $$;

-- นักเรียนกดรับทราบรายงานรอบที่เปิดอยู่ (ต้องเป็นรอบที่สอบครบแล้ว)
create or replace function public.alevel_student_ack(p_token text, p_round int)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare l alevel_learners; v_at timestamptz;
begin
  l := public.alevel_student_learner(p_token);
  if p_round is null or p_round not between 1 and 3 or coalesce(public.alevel_ready_round(l.id), 0) < p_round then
    raise exception 'ยังไม่มีรายงานรอบนี้' using errcode = '22023';
  end if;
  insert into alevel_report_rounds(learner_id, round, student_seen_at, seen_via) values (l.id, p_round, now(), 'link')
  on conflict (learner_id, round) do update set student_seen_at = coalesce(alevel_report_rounds.student_seen_at, now()),
    seen_via = coalesce(alevel_report_rounds.seen_via, 'link')
  returning student_seen_at into v_at;
  return v_at;
end $$;

-- ---------- ฝั่งผู้ปกครอง (แทนของ 0019): เห็นเฉพาะฉบับที่ครูยืนยันรอบล่าสุด ----------
create or replace function public.alevel_parent_report(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare l alevel_learners; x alevel_report_rounds;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then raise exception 'ลิงก์รายงานไม่ถูกต้อง' using errcode = '22023'; end if;
  select y.* into l from alevel_parent_links k join alevel_learners y on y.id = k.learner_id where k.token = p_token;
  if not found then raise exception 'ลิงก์รายงานนี้ใช้ไม่ได้แล้ว' using errcode = '22023'; end if;
  select * into x from alevel_report_rounds where learner_id = l.id and released_at is not null order by round desc limit 1;
  return coalesce(x.payload, public.alevel_report_payload(l.id, 0)) || jsonb_build_object(
    'learner', jsonb_build_object('name', l.name),
    'contact', public.app_setting_json('alevel.parent_contact', '{}'::jsonb),
    'round', x.round, 'released_at', x.released_at);
end $$;

-- ด่านกลาง (จาก 0019): บัญชี onet ที่ล็อกอินค้างในเครื่องเปิดลิงก์นักเรียน/ผู้ปกครองได้ด้วย (ด้วยรหัสลิงก์เท่านั้น)
create or replace function public.app_pre_request()
returns void language plpgsql stable security definer set search_path = public as $$
declare
  v_path text := coalesce(current_setting('request.path', true), '');
  v_method text := upper(coalesce(current_setting('request.method', true), 'GET'));
begin
  if not public.app_is_onet_user() then return; end if;
  if v_path like '/rpc/onet\_%' then return; end if;
  if v_path in ('/rpc/alevel_parent_report', '/rpc/alevel_student_report', '/rpc/alevel_student_ack') then return; end if;
  if v_path = '/profiles' and v_method in ('GET','HEAD','PATCH') then return; end if;
  if v_method in ('GET','HEAD') and v_path in ('/subjects','/grades','/strands','/standards','/indicators',
       '/difficulty_levels','/cognitive_levels','/item_types','/app_migrations') then return; end if;
  raise exception 'บัญชีนี้ใช้ได้เฉพาะห้อง O-NET' using errcode = '42501';
end $$;
grant execute on function public.app_pre_request() to anon, authenticated;

-- ---------- สิทธิ์เรียกฟังก์ชัน ----------
do $$
declare f text;
begin
  foreach f in array array['alevel_round_max_set(int)', 'alevel_ready_round(uuid)', 'alevel_data_at(uuid, int)',
                           'alevel_report_payload(uuid, int)', 'alevel_student_learner(text)']
  loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['alevel_send_state(uuid)', 'alevel_student_link_create(uuid)', 'alevel_student_link_revoke(uuid)',
                           'alevel_mark_seen(uuid, int)', 'alevel_release(uuid, int)', 'alevel_unrelease(uuid, int)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['alevel_student_report(text)', 'alevel_student_ack(text, int)', 'alevel_parent_report(text)']
  loop
    execute format('revoke execute on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end $$;

commit;
