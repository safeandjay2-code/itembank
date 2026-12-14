-- =====================================================================
-- 0018_alevel.sql — ห้อง A-Level คณิตศาสตร์ประยุกต์ 1 (ติวรายคน)
--   * ชุดข้อสอบคู่ขนาน (alevel_sets / alevel_items) — เฉลยและตัวลวงอยู่บนเซิร์ฟเวอร์เท่านั้น ตรวจด้วย alevel_submit
--   * กลุ่มทักษะ (alevel_groups: ชื่อ สาระ น้ำหนักเฉลี่ยจากข้อสอบจริง) + รหัสความผิดพลาด (alevel_errors → กลุ่ม)
--   * ผู้เรียน (alevel_learners) + ผลรายชุด (alevel_results) — เก็บไว้เทียบชุด 1–6 (ไม่ลบเมื่อปิดเหมือนห้อง O-NET)
--   * ใช้ได้เฉพาะ owner/admin · บัญชี onet ถูกด่าน app_pre_request กันอยู่แล้ว (เรียกได้เฉพาะ /rpc/onet_*)
--   * ระดับการ์ดทักษะคิดที่หน้าเว็บ (web/src/modules/alevel/cards.ts) จากผลรายข้อที่เซิร์ฟเวอร์ตรวจแล้ว
--   ข้อมูลชุดจริง (เฉลย ตัวลวง กลุ่มทักษะ) ไม่อยู่ใน repo สาธารณะ — นำเข้าด้วยไฟล์ seed ส่วนตัวผ่าน SQL Editor
-- =====================================================================
begin;
select public.app_begin_migration('0018', 'alevel: sets, skill groups, learners, results (owner/admin only)');

insert into public.app_settings(key, value, description_th) values
  ('alevel.card_rules',
   '{"passRate":0.7,"highWeight":6,"minN":3,"dhYellow":2,"dhGreen":0,"countPrereq":1,"cum14":true}'::jsonb,
   'A-Level: เกณฑ์ระดับการ์ดทักษะ (สัดส่วนผ่าน น้ำหนักสูง จำนวนครั้งขั้นต่ำ เกณฑ์ตัวลวง นับทักษะประกอบ รวมชุด 1–4)')
on conflict (key) do nothing;

-- ---------- กลุ่มทักษะ + รหัสความผิดพลาด ----------
create table public.alevel_groups (
  code   text primary key,                         -- 'A1', 'F3', …
  ord    int  not null,
  name   text not null,
  strand text not null,
  weight numeric(6,2) not null default 0 check (weight >= 0)   -- คะแนนเฉลี่ยต่อปีของกลุ่มในข้อสอบจริง
);

create table public.alevel_errors (
  error_id   text primary key,                     -- 'E-001'
  label      text not null,
  group_code text not null references public.alevel_groups(code)
);

-- ---------- ชุดข้อสอบ ----------
create table public.alevel_sets (
  code        text primary key check (code ~ '^S[0-9]{2}$'),   -- ตรงกับ QR AL1:S01:1
  set_no      int  not null unique check (set_no between 1 and 9),
  bubble_code text not null unique,                 -- ช่อง "ชุด" ที่ผู้เรียนระบาย '1'–'6'
  title       text not null,
  published   boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.alevel_items (
  set_code text not null references public.alevel_sets(code) on delete cascade,
  item_no  int  not null check (item_no between 1 and 30),
  kind     text not null check (kind in ('mcq5','numeric')),
  answer   text not null,
  points   numeric(6,3) not null check (points > 0),
  groups   jsonb not null default '[]'::jsonb,      -- [{"code":"F3","main":true},…]
  dist     jsonb not null default '{}'::jsonb,      -- ปรนัย: {"2":"E-014",…} ตัวเลือก → รหัสความผิดพลาด
  wrong    jsonb not null default '[]'::jsonb,      -- เติมคำตอบ: [{"v":12.5,"e":"E-020"},…]
  primary key (set_code, item_no),
  check ((kind = 'mcq5' and answer in ('1','2','3','4','5'))
      or (kind = 'numeric' and answer ~ '^-?[0-9]+(\.[0-9]+)?$')),
  check (jsonb_typeof(groups) = 'array' and jsonb_typeof(dist) = 'object' and jsonb_typeof(wrong) = 'array')
);

-- ---------- ผู้เรียน + ผล ----------
create table public.alevel_learners (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  name       text not null check (length(btrim(name)) between 1 and 80),
  seat_no    int check (seat_no between 1 and 99),  -- เลขที่ที่ผู้เรียนระบายบนกระดาษ (ไม่บังคับ)
  note       text,
  created_at timestamptz not null default now(),
  unique (owner_id, seat_no)
);

create table public.alevel_results (
  learner_id  uuid not null references public.alevel_learners(id) on delete cascade,
  set_code    text not null references public.alevel_sets(code),
  answers     jsonb not null,                       -- ["3","1",null,…,"46.1"] ตามลำดับข้อ
  correct     jsonb not null,                       -- [true,false,…]
  error_ids   jsonb not null,                       -- ["E-014",null,…] (ข้อที่ผิดตรงตัวลวงที่รู้จัก)
  score       numeric(7,3) not null,
  bubbled_set text,
  seat_read   int,                                  -- เลขที่ที่อ่านได้จากกระดาษ
  remarks     jsonb not null default '[]'::jsonb,
  scanned_at  timestamptz not null default now(),
  primary key (learner_id, set_code)
);

alter table public.alevel_groups enable row level security;
alter table public.alevel_errors enable row level security;
alter table public.alevel_sets enable row level security;
alter table public.alevel_items enable row level security;
alter table public.alevel_learners enable row level security;
alter table public.alevel_results enable row level security;

create policy alevel_groups_admin on public.alevel_groups for all to authenticated
  using (public.app_is_bank_admin()) with check (public.app_is_bank_admin());
create policy alevel_errors_admin on public.alevel_errors for all to authenticated
  using (public.app_is_bank_admin()) with check (public.app_is_bank_admin());
create policy alevel_sets_admin on public.alevel_sets for all to authenticated
  using (public.app_is_bank_admin()) with check (public.app_is_bank_admin());
create policy alevel_items_admin on public.alevel_items for all to authenticated
  using (public.app_is_bank_admin()) with check (public.app_is_bank_admin());
create policy alevel_learners_owner_read on public.alevel_learners for select to authenticated
  using (owner_id = auth.uid() and public.app_is_bank_admin());
create policy alevel_results_owner_read on public.alevel_results for select to authenticated
  using (exists (select 1 from public.alevel_learners l where l.id = learner_id
                 and l.owner_id = auth.uid() and public.app_is_bank_admin()));

-- ---------- ฟังก์ชันภายใน ----------
create or replace function public.alevel_require()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.app_is_bank_admin() then
    raise exception 'ห้อง A-Level ใช้ได้เฉพาะผู้ดูแลระบบ' using errcode = '42501';
  end if;
end $$;

create or replace function public.alevel_require_learner(p_learner uuid)
returns public.alevel_learners language plpgsql stable security definer set search_path = public as $$
declare l alevel_learners;
begin
  perform public.alevel_require();
  select * into l from alevel_learners where id = p_learner and owner_id = auth.uid();
  if not found then raise exception 'ไม่พบผู้เรียน'; end if;
  return l;
end $$;

-- คำตอบตรงเฉลยไหม (เติมคำตอบเทียบค่าตัวเลข เช่น '46.10' = '46.1')
create or replace function public.alevel_match(p_kind text, p_given text, p_key text)
returns boolean language sql immutable as $$
  select case
    when p_given is null then false
    when p_kind = 'mcq5' then p_given = p_key
    when p_given ~ '^-?[0-9]+(\.[0-9]+)?$' then abs(p_given::numeric - p_key::numeric) < 0.000001
    else false end
$$;

-- รหัสความผิดพลาดของคำตอบผิด (null = ถูก/ไม่ตอบ/ผิดแบบที่ไม่รู้จัก)
create or replace function public.alevel_error_of(i public.alevel_items, p_given text)
returns text language sql immutable as $$
  select case
    when p_given is null or public.alevel_match(i.kind, p_given, i.answer) then null
    when i.kind = 'mcq5' then i.dist ->> p_given
    else (select w ->> 'e' from jsonb_array_elements(i.wrong) w
          where p_given ~ '^-?[0-9]+(\.[0-9]+)?$' and abs(p_given::numeric - (w ->> 'v')::numeric) < 0.000001 limit 1)
  end
$$;

create or replace function public.alevel_error_json(p_error text)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when p_error is null then 'null'::jsonb else coalesce(
    (select jsonb_build_object('error_id', e.error_id, 'label', e.label, 'group', e.group_code)
     from alevel_errors e where e.error_id = p_error),
    jsonb_build_object('error_id', p_error, 'label', null, 'group', null)) end
$$;

-- ---------- ข้อมูลชุด (ไม่มีเฉลย) ----------
create or replace function public.alevel_catalog()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.alevel_require();
  return jsonb_build_object(
    'rules', public.app_setting_json('alevel.card_rules', '{}'::jsonb),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('code', g.code, 'name', g.name, 'strand', g.strand,
                'weight', g.weight) order by g.ord) from alevel_groups g), '[]'::jsonb),
    'sets', coalesce((select jsonb_agg(jsonb_build_object('code', s.code, 'set_no', s.set_no, 'title', s.title,
                'bubble_code', s.bubble_code, 'item_count', (select count(*) from alevel_items i where i.set_code = s.code),
                'max_score', (select coalesce(sum(points), 0) from alevel_items i where i.set_code = s.code))
                order by s.set_no) from alevel_sets s where s.published), '[]'::jsonb));
end $$;

create or replace function public.alevel_set_items(p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('set_code', i.set_code, 'item_no', i.item_no, 'kind', i.kind,
           'points', i.points, 'groups', i.groups) order by i.item_no), '[]'::jsonb)
  from alevel_items i where i.set_code = p_code
$$;

create or replace function public.alevel_set_detail(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.alevel_require();
  if not exists (select 1 from alevel_sets where code = p_code) then raise exception 'ไม่พบชุด A-Level'; end if;
  return (select jsonb_build_object('code', s.code, 'set_no', s.set_no, 'title', s.title, 'bubble_code', s.bubble_code,
            'items', public.alevel_set_items(s.code)) from alevel_sets s where s.code = p_code);
end $$;

-- ---------- ผู้เรียน ----------
create or replace function public.alevel_learner_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.alevel_require();
  return coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'seat_no', l.seat_no, 'note', l.note,
      'created_at', l.created_at,
      'results', coalesce((select jsonb_agg(jsonb_build_object('set_code', r.set_code, 'set_no', s.set_no,
          'score', r.score, 'scanned_at', r.scanned_at) order by s.set_no)
        from alevel_results r join alevel_sets s on s.code = r.set_code where r.learner_id = l.id), '[]'::jsonb))
      order by l.seat_no nulls last, l.created_at)
    from alevel_learners l where l.owner_id = auth.uid()), '[]'::jsonb);
end $$;

-- p_id null = เพิ่มใหม่ · มีค่า = แก้ไข
create or replace function public.alevel_learner_save(p_id uuid, p_name text, p_seat int default null, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform public.alevel_require();
  if p_name is null or length(btrim(p_name)) = 0 then raise exception 'กรุณาใส่ชื่อผู้เรียน'; end if;
  if p_seat is not null and (p_seat < 1 or p_seat > 99) then raise exception 'เลขที่ต้องอยู่ระหว่าง 1–99'; end if;
  if exists (select 1 from alevel_learners where owner_id = auth.uid() and seat_no = p_seat and id is distinct from p_id) then
    raise exception 'เลขที่ % มีผู้เรียนคนอื่นใช้แล้ว', p_seat;
  end if;
  if p_id is null then
    insert into alevel_learners(owner_id, name, seat_no, note) values (auth.uid(), btrim(p_name), p_seat, nullif(btrim(p_note), ''))
    returning id into v_id;
  else
    perform public.alevel_require_learner(p_id);
    update alevel_learners set name = btrim(p_name), seat_no = p_seat, note = nullif(btrim(p_note), '') where id = p_id;
    v_id := p_id;
  end if;
  return v_id;
end $$;

-- ลบผู้เรียนพร้อมผลทุกชุด (ย้อนกลับไม่ได้ — หน้าเว็บถามยืนยันก่อน)
create or replace function public.alevel_learner_delete(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.alevel_require_learner(p_id);
  delete from alevel_learners where id = p_id;
end $$;

-- ---------- ส่งผลการสแกน 1 แผ่น → ตรวจบนเซิร์ฟเวอร์ ----------
--   p_answers: อาร์เรย์ยาวเท่าจำนวนข้อ ค่า '1'–'5' / ตัวเลขเช่น '46.1' / null (ไม่ตอบ/ฝนเกิน/อ่านไม่ได้)
--   ชุดนี้มีผลอยู่แล้วและ p_replace = false → ไม่บันทึก คืน status 'duplicate'
create or replace function public.alevel_submit(p_learner uuid, p_set text, p_answers jsonb,
  p_bubbled_set text default null, p_seat_read int default null, p_remarks jsonb default '[]'::jsonb,
  p_replace boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_n int; v_correct jsonb; v_errors jsonb; v_score numeric; v_ok int; v_old alevel_results; v_bubble text;
begin
  perform public.alevel_require_learner(p_learner);
  select bubble_code into v_bubble from alevel_sets where code = p_set;
  if not found then raise exception 'ไม่พบชุด A-Level'; end if;
  select count(*) into v_n from alevel_items where set_code = p_set;
  if p_answers is null or jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) <> v_n then
    raise exception 'จำนวนคำตอบไม่ตรงกับจำนวนข้อ (% ข้อ)', v_n;
  end if;
  if jsonb_typeof(coalesce(p_remarks, '[]'::jsonb)) <> 'array' then raise exception 'remarks ต้องเป็นอาร์เรย์'; end if;

  select * into v_old from alevel_results where learner_id = p_learner and set_code = p_set;
  if found and not p_replace then
    return jsonb_build_object('status', 'duplicate',
      'existing', jsonb_build_object('score', v_old.score, 'scanned_at', v_old.scanned_at));
  end if;

  select jsonb_agg(public.alevel_match(i.kind, p_answers ->> (i.item_no - 1), i.answer) order by i.item_no),
         jsonb_agg(to_jsonb(public.alevel_error_of(i, p_answers ->> (i.item_no - 1))) order by i.item_no),
         coalesce(sum(i.points) filter (where public.alevel_match(i.kind, p_answers ->> (i.item_no - 1), i.answer)), 0),
         count(*) filter (where public.alevel_match(i.kind, p_answers ->> (i.item_no - 1), i.answer))
    into v_correct, v_errors, v_score, v_ok
  from alevel_items i where i.set_code = p_set;

  insert into alevel_results(learner_id, set_code, answers, correct, error_ids, score, bubbled_set, seat_read, remarks, scanned_at)
  values (p_learner, p_set, p_answers, v_correct, v_errors, v_score, p_bubbled_set, p_seat_read,
          coalesce(p_remarks, '[]'::jsonb), now())
  on conflict (learner_id, set_code) do update set
    answers = excluded.answers, correct = excluded.correct, error_ids = excluded.error_ids, score = excluded.score,
    bubbled_set = excluded.bubbled_set, seat_read = excluded.seat_read, remarks = excluded.remarks,
    scanned_at = excluded.scanned_at;

  return jsonb_build_object('status', case when v_old.learner_id is null then 'saved' else 'replaced' end,
    'score', v_score, 'max_score', (select sum(points) from alevel_items where set_code = p_set),
    'correct_count', v_ok, 'item_count', v_n, 'correct', v_correct,
    'errors', (select jsonb_agg(public.alevel_error_json(e #>> '{}') order by o) from jsonb_array_elements(v_errors) with ordinality x(e, o)),
    'set_mismatch', p_bubbled_set is distinct from v_bubble);
end $$;

create or replace function public.alevel_result_delete(p_learner uuid, p_set text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.alevel_require_learner(p_learner);
  delete from alevel_results where learner_id = p_learner and set_code = p_set;
  if not found then raise exception 'ไม่พบผลของชุดนี้'; end if;
end $$;

-- รายงานของผู้เรียน: กลุ่มทักษะ + ข้อมูลรายข้อทุกชุด (ไม่มีเฉลย) + ผลทุกชุดพร้อมรหัสความผิดพลาด
create or replace function public.alevel_report(p_learner uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare l alevel_learners; c jsonb;
begin
  l := public.alevel_require_learner(p_learner);
  c := public.alevel_catalog();
  return jsonb_build_object(
    'learner', jsonb_build_object('id', l.id, 'name', l.name, 'seat_no', l.seat_no, 'note', l.note),
    'rules', c -> 'rules', 'groups', c -> 'groups', 'sets', c -> 'sets',
    'items', coalesce((select jsonb_agg(x.value order by s.set_no, (x.value ->> 'item_no')::int)
                       from alevel_sets s, jsonb_array_elements(public.alevel_set_items(s.code)) x
                       where s.published), '[]'::jsonb),
    'results', coalesce((select jsonb_agg(jsonb_build_object(
        'set_code', r.set_code, 'set_no', s.set_no, 'answers', r.answers, 'correct', r.correct,
        'errors', (select jsonb_agg(public.alevel_error_json(e #>> '{}') order by o)
                   from jsonb_array_elements(r.error_ids) with ordinality x(e, o)),
        'score', r.score, 'bubbled_set', r.bubbled_set, 'set_mismatch', r.bubbled_set is distinct from s.bubble_code,
        'seat_read', r.seat_read, 'remarks', r.remarks, 'scanned_at', r.scanned_at) order by s.set_no)
      from alevel_results r join alevel_sets s on s.code = r.set_code where r.learner_id = p_learner), '[]'::jsonb));
end $$;

-- ---------- สิทธิ์เรียกฟังก์ชัน ----------
revoke execute on function public.alevel_set_items(text) from public, anon, authenticated;
revoke execute on function public.alevel_error_of(public.alevel_items, text) from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'alevel_require()', 'alevel_require_learner(uuid)', 'alevel_match(text, text, text)', 'alevel_error_json(text)',
    'alevel_catalog()', 'alevel_set_detail(text)', 'alevel_learner_list()', 'alevel_learner_save(uuid, text, int, text)',
    'alevel_learner_delete(uuid)', 'alevel_submit(uuid, text, jsonb, text, int, jsonb, boolean)',
    'alevel_result_delete(uuid, text)', 'alevel_report(uuid)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

commit;
