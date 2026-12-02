-- =====================================================================
-- 0016_onet_free_feedback.sql — ห้อง O-NET แจกฟรี (2 ธ.ค. 2569)
--   * ทุกชุดฟรี (is_free = true) · ล้างข้อความราคา/ช่องทางชำระเงิน
--   * ป้าย "ฉบับทดลอง" (is_trial) — ชุดที่ 4–6 ยังไม่ผ่านการตรวจของผู้แต่ง
--   * แจ้งข้อผิด: ครูผู้ใช้ส่งข้อความรายข้อ/รายชุด → ผู้ดูแลเห็นในหน้าผู้ดูแล
--   * สถิติผู้ดูแลเพิ่ม: ผู้ใช้ที่ใช้งานจริง · กระดาษที่ตรวจทั้งหมด (รวมห้องที่ปิดแล้ว) · แจ้งข้อผิดค้าง
-- =====================================================================
begin;
select public.app_begin_migration('0016', 'onet: all sets free, trial tag, error reports, usage stats');

-- ---------- ฟรีทุกชุด + ป้ายฉบับทดลอง ----------
alter table public.onet_sets add column if not exists is_trial boolean not null default false;

update public.onet_sets set is_free = true where is_free = false;
update public.onet_sets set is_trial = true
 where exam_kind = 'ONET' and subject_id = 'MATH' and grade_id = 'P6' and set_no between 4 and 6;
update public.app_settings set value = '""'::jsonb where key in ('onet.price_text', 'onet.payment_text');

-- ---------- แจ้งข้อผิด ----------
create table if not exists public.onet_feedback (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  set_code   text not null references public.onet_sets(code) on delete cascade,
  item_no    int check (item_no is null or item_no between 1 and 99),
  message    text not null check (char_length(btrim(message)) between 3 and 1000),
  status     text not null default 'new' check (status in ('new','done')),
  created_at timestamptz not null default now(),
  done_at    timestamptz
);
alter table public.onet_feedback enable row level security;
-- ไม่มี policy = อ่าน/เขียนตรงไม่ได้ ใช้ผ่านฟังก์ชันด้านล่างเท่านั้น

create or replace function public.onet_feedback_submit(p_set text, p_item int, p_message text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.onet_require_user();
  if not exists (select 1 from onet_sets where code = p_set and published) then raise exception 'ไม่พบชุด O-NET'; end if;
  if p_message is null or char_length(btrim(p_message)) < 3 then raise exception 'กรุณาพิมพ์รายละเอียดอย่างน้อย 3 ตัวอักษร'; end if;
  if (select count(*) from onet_feedback where user_id = auth.uid() and created_at > now() - interval '1 day') >= 30 then
    raise exception 'วันนี้แจ้งครบ 30 ครั้งแล้ว ขอบคุณมากครับ — แจ้งเพิ่มได้พรุ่งนี้';
  end if;
  insert into onet_feedback(user_id, set_code, item_no, message)
  values (auth.uid(), p_set, p_item, left(btrim(p_message), 1000));
end $$;

create or replace function public.onet_admin_feedback()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.onet_require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', f.id, 'set_code', f.set_code, 'set_no', s.set_no, 'item_no', f.item_no, 'message', f.message,
      'status', f.status, 'created_at', f.created_at, 'email', u.email, 'display_name', p.display_name)
      order by (f.status = 'done'), f.created_at desc)
    from onet_feedback f
    join onet_sets s on s.code = f.set_code
    join profiles p on p.id = f.user_id
    left join auth.users u on u.id = f.user_id), '[]'::jsonb);
end $$;

create or replace function public.onet_admin_feedback_done(p_id bigint, p_done boolean default true)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.onet_require_admin();
  update onet_feedback set status = case when p_done then 'done' else 'new' end,
         done_at = case when p_done then now() end
   where id = p_id;
end $$;

-- ---------- รายการชุด/รายละเอียดชุด: เพิ่ม is_trial ----------
create or replace function public.onet_catalog()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.onet_require_user();
  return jsonb_build_object(
    'role', public.app_profile_role(),
    'entitled', public.onet_has_entitlement(),
    'price_text', public.app_setting_json('onet.price_text', '""'::jsonb) #>> '{}',
    'payment_text', public.app_setting_json('onet.payment_text', '""'::jsonb) #>> '{}',
    'sets', coalesce((
      select jsonb_agg(jsonb_build_object(
        'code', s.code, 'set_no', s.set_no, 'title', s.title, 'bubble_code', s.bubble_code,
        'subject_id', s.subject_id, 'grade_id', s.grade_id, 'is_free', s.is_free, 'is_trial', s.is_trial,
        'usable', public.onet_can_use_set(s.code),
        'item_count', (select count(*) from onet_set_items i where i.set_code = s.code))
        order by s.exam_kind, s.subject_id, s.grade_id, s.set_no)
      from onet_sets s where s.published), '[]'::jsonb));
end $$;

create or replace function public.onet_set_detail(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_use boolean;
begin
  perform public.onet_require_user();
  if not exists (select 1 from onet_sets where code = p_code and (published or public.app_is_bank_admin())) then
    raise exception 'ไม่พบชุด O-NET';
  end if;
  v_use := public.onet_can_use_set(p_code);
  return (select jsonb_build_object(
    'code', s.code, 'set_no', s.set_no, 'title', s.title, 'bubble_code', s.bubble_code,
    'is_free', s.is_free, 'is_trial', s.is_trial, 'usable', v_use,
    'items', (select coalesce(jsonb_agg(jsonb_build_object(
        'item_no', i.item_no, 'kind', i.kind, 'points', i.points,
        'indicator_code', i.indicator_code, 'topic', i.topic,
        'source_indicator', i.source_indicator, 'focus', i.focus,
        'solution', case when v_use then i.solution end,
        'traps', case when v_use then i.traps end) order by i.item_no), '[]'::jsonb)
      from onet_set_items i where i.set_code = s.code))
    from onet_sets s where s.code = p_code);
end $$;

-- ---------- สถิติผู้ดูแล: เพิ่มตัวนับการใช้งาน ----------
create or replace function public.onet_admin_stats()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.onet_require_admin();
  return jsonb_build_object(
    'users', (select count(*) from profiles where role = 'onet'),
    'active_users', (select count(distinct owner_id) from onet_rooms),
    'entitled', (select count(*) from onet_entitlements),
    'rooms', (select count(*) from onet_rooms),
    'open_rooms', (select count(*) from onet_rooms where status = 'open'),
    'sheets', (select count(*) from onet_results),
    'sheets_total', (select count(*) from onet_results)
                    + coalesce((select sum(n) from onet_item_stats where item_no = 1), 0),
    'feedback_new', (select count(*) from onet_feedback where status = 'new'),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'set_code', s.set_code, 'item_no', s.item_no, 'n', s.n, 'n_correct', s.n_correct,
        'p', case when s.n > 0 then round(s.n_correct::numeric / s.n, 3) end,
        'answer_counts', s.answer_counts) order by s.set_code, s.item_no)
      from onet_item_stats s), '[]'::jsonb));
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'onet_catalog()', 'onet_set_detail(text)', 'onet_admin_stats()',
    'onet_feedback_submit(text, int, text)', 'onet_admin_feedback()', 'onet_admin_feedback_done(bigint, boolean)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

commit;
