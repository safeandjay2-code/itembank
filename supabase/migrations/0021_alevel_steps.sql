-- =====================================================================
-- 0021_alevel_steps.sql — วิเคราะห์รายขั้น A-Level: ครูดูรอยทดแล้วติ๊กว่านักเรียนทำขั้นไหนได้/ไม่ได้/คำนวณพลาด
--   * alevel_item_steps: ขั้นที่ต้องทำได้ของแต่ละข้อ + การ์ดทักษะของขั้นนั้น (เนื้อหาจริงนำเข้าด้วย seed ส่วนตัว ไม่อยู่ใน repo)
--   * alevel_step_marks: ผลที่ครูติ๊ก 1 แถวต่อผู้เรียนต่อชุด  marks = [["ok","fix",null],…] เรียงตามข้อและขั้น
--       ok = ทำได้ · fix = ไม่ได้ (ต้องทบทวน) · slip = คำนวณพลาด · null = ยังไม่รู้ (ไม่นับว่าทำไม่ได้)
--       done_at = ครูกด "วิเคราะห์ครบแล้ว" — หน้าเว็บใช้ผลรายขั้นคิดระดับเฉพาะชุดที่ครบแล้ว
--   * ชุดที่มีขั้นกำหนดไว้: รอบรายงานจะพร้อมเมื่อครูวิเคราะห์ครบแล้วเท่านั้น (ชุดที่ยังไม่มีขั้น ใช้กติกาเดิม)
--   * รายงานนักเรียน/ผู้ปกครองเห็นผลรายขั้นเฉพาะชุดที่วิเคราะห์ครบ · ไม่มีชุดที่ 6
-- =====================================================================
begin;
select public.app_begin_migration('0021', 'alevel: per-step analysis (item steps, teacher marks, report by steps)');

create table public.alevel_item_steps (
  set_code   text not null,
  item_no    int  not null,
  step_no    int  not null check (step_no between 1 and 12),
  label      text not null check (length(btrim(label)) between 1 and 200),
  group_code text not null references public.alevel_groups(code),
  primary key (set_code, item_no, step_no),
  foreign key (set_code, item_no) references public.alevel_items(set_code, item_no) on delete cascade
);

create table public.alevel_step_marks (
  learner_id uuid not null,
  set_code   text not null,
  marks      jsonb not null check (jsonb_typeof(marks) = 'array'),
  done_at    timestamptz,
  updated_at timestamptz not null default now(),
  primary key (learner_id, set_code),
  foreign key (learner_id, set_code) references public.alevel_results(learner_id, set_code) on delete cascade
);

alter table public.alevel_item_steps enable row level security;
alter table public.alevel_step_marks enable row level security;
-- ไม่มี policy: อ่าน/เขียนได้ผ่านฟังก์ชันด้านล่างเท่านั้น
revoke all on public.alevel_item_steps from anon, authenticated;
revoke all on public.alevel_step_marks from anon, authenticated;

-- ---------- ตัวช่วย ----------
create or replace function public.alevel_steps_json(p_max_set int)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('set_no', x.set_no, 'item_no', x.item_no, 'steps', x.steps)
                            order by x.set_no, x.item_no), '[]'::jsonb)
  from (select s.set_no, t.item_no, jsonb_agg(jsonb_build_object('label', t.label, 'group', t.group_code) order by t.step_no) as steps
        from alevel_item_steps t join alevel_sets s on s.code = t.set_code
        where s.published and s.set_no <= p_max_set group by s.set_no, t.item_no) x
$$;

create or replace function public.alevel_marks_json(p_learner uuid, p_max_set int, p_done_only boolean)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('set_no', s.set_no, 'marks', m.marks, 'done_at', m.done_at) order by s.set_no), '[]'::jsonb)
  from alevel_step_marks m join alevel_sets s on s.code = m.set_code
  where m.learner_id = p_learner and s.set_no <= p_max_set and (m.done_at is not null or not p_done_only)
$$;

-- ---------- ครูบันทึกผลรายขั้น ----------
--   p_done = true: ยืนยันว่าวิเคราะห์ชุดนี้ครบแล้ว · false: บันทึกร่าง (ชุดที่เคยครบแล้วกลับเป็นร่าง)
create or replace function public.alevel_steps_save(p_learner uuid, p_set text, p_marks jsonb, p_done boolean default false)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare v_n int; v_at timestamptz;
begin
  perform public.alevel_require_learner(p_learner);
  if not exists (select 1 from alevel_results where learner_id = p_learner and set_code = p_set) then
    raise exception 'ต้องสแกนกระดาษคำตอบของชุดนี้ก่อน' using errcode = '22023';
  end if;
  if not exists (select 1 from alevel_item_steps where set_code = p_set) then
    raise exception 'ชุดนี้ยังไม่มีรายการขั้นให้วิเคราะห์' using errcode = '22023';
  end if;
  select count(*) into v_n from alevel_items where set_code = p_set;
  if p_marks is null or jsonb_typeof(p_marks) <> 'array' or jsonb_array_length(p_marks) <> v_n then
    raise exception 'ผลรายขั้นไม่ตรงกับจำนวนข้อ (% ข้อ)', v_n using errcode = '22023';
  end if;
  if exists (select 1 from alevel_items i
             where i.set_code = p_set
               and (jsonb_typeof(p_marks -> (i.item_no - 1)) is distinct from 'array'
                    or case when jsonb_typeof(p_marks -> (i.item_no - 1)) = 'array' then jsonb_array_length(p_marks -> (i.item_no - 1)) else -1 end
                       <> (select count(*) from alevel_item_steps t where t.set_code = p_set and t.item_no = i.item_no))) then
    raise exception 'จำนวนขั้นไม่ตรงกับที่กำหนดไว้' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_marks) a, jsonb_array_elements(a) b
             where b <> 'null'::jsonb and b not in ('"ok"'::jsonb, '"fix"'::jsonb, '"slip"'::jsonb)) then
    raise exception 'ผลรายขั้นมีค่าที่ไม่รู้จัก' using errcode = '22023';
  end if;
  if p_done and not exists (select 1 from jsonb_array_elements(p_marks) a, jsonb_array_elements(a) b where b <> 'null'::jsonb) then
    raise exception 'ยังไม่ได้ติ๊กขั้นใดเลย' using errcode = '22023';
  end if;
  insert into alevel_step_marks(learner_id, set_code, marks, done_at, updated_at)
  values (p_learner, p_set, p_marks, case when p_done then now() end, now())
  on conflict (learner_id, set_code) do update set marks = excluded.marks, done_at = excluded.done_at, updated_at = excluded.updated_at
  returning updated_at into v_at;
  return v_at;
end $$;

-- ---------- รอบรายงาน (แทนของ 0020) ----------
-- รอบล่าสุดที่พร้อม: มีผลสแกนครบทุกชุด และชุดที่มีขั้นกำหนดไว้ต้องวิเคราะห์ครบแล้ว
create or replace function public.alevel_ready_round(p_learner uuid)
returns int language sql stable security definer set search_path = public as $$
  select max(r) from generate_series(1, 3) r
  where (select count(distinct s.set_no) from alevel_results x join alevel_sets s on s.code = x.set_code
         where x.learner_id = p_learner and s.set_no between 1 and public.alevel_round_max_set(r)
           and (not exists (select 1 from alevel_item_steps t where t.set_code = x.set_code)
                or exists (select 1 from alevel_step_marks m where m.learner_id = x.learner_id and m.set_code = x.set_code and m.done_at is not null)))
        = public.alevel_round_max_set(r)
$$;

-- เวลาของข้อมูลล่าสุดในรอบ: ผลสแกน หรือผลรายขั้นที่วิเคราะห์ครบ (แก้หลังยืนยัน = แจ้งครูว่าผลเปลี่ยน)
create or replace function public.alevel_data_at(p_learner uuid, p_max_set int)
returns timestamptz language sql stable security definer set search_path = public as $$
  select greatest(
    (select max(x.scanned_at) from alevel_results x join alevel_sets s on s.code = x.set_code
     where x.learner_id = p_learner and s.set_no between 1 and p_max_set),
    (select max(m.updated_at) from alevel_step_marks m join alevel_sets s on s.code = m.set_code
     where m.learner_id = p_learner and s.set_no between 1 and p_max_set))
$$;

-- ---------- รายงาน (แทนของ 0020 และ 0018) เพิ่ม steps + marks ----------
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
      where r.learner_id = p_learner and s.set_no between 1 and least(coalesce(p_max_set, 0), 5)), '[]'::jsonb),
    'steps', public.alevel_steps_json(5),
    'marks', public.alevel_marks_json(p_learner, least(coalesce(p_max_set, 0), 5), true))
$$;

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
      from alevel_results r join alevel_sets s on s.code = r.set_code where r.learner_id = p_learner), '[]'::jsonb),
    'steps', public.alevel_steps_json(9),
    'marks', public.alevel_marks_json(p_learner, 9, false));
end $$;

-- ---------- สิทธิ์เรียกฟังก์ชัน ----------
do $$
declare f text;
begin
  foreach f in array array['alevel_steps_json(int)', 'alevel_marks_json(uuid, int, boolean)', 'alevel_ready_round(uuid)',
                           'alevel_data_at(uuid, int)', 'alevel_report_payload(uuid, int)']
  loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['alevel_steps_save(uuid, text, jsonb, boolean)', 'alevel_report(uuid)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

commit;
