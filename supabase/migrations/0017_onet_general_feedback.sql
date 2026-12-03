-- =====================================================================
-- 0017_onet_general_feedback.sql — ข้อเสนอแนะทั่วไปจากครูผู้ใช้ (3 ธ.ค. 2569)
--   onet_feedback.set_code ว่างได้ = ข้อเสนอแนะทั่วไป (ไม่ผูกชุด)
--   ไม่เก็บข้อมูลส่วนตัวเพิ่ม (ไม่มีโรงเรียน/จังหวัด/IP)
-- =====================================================================
begin;
select public.app_begin_migration('0017', 'onet: general feedback (set_code nullable)');

alter table public.onet_feedback alter column set_code drop not null;

create or replace function public.onet_feedback_submit(p_set text, p_item int, p_message text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.onet_require_user();
  if p_set is not null and not exists (select 1 from onet_sets where code = p_set and published) then
    raise exception 'ไม่พบชุด O-NET';
  end if;
  if p_message is null or char_length(btrim(p_message)) < 3 then raise exception 'กรุณาพิมพ์รายละเอียดอย่างน้อย 3 ตัวอักษร'; end if;
  if (select count(*) from onet_feedback where user_id = auth.uid() and created_at > now() - interval '1 day') >= 30 then
    raise exception 'วันนี้แจ้งครบ 30 ครั้งแล้ว ขอบคุณมากครับ — แจ้งเพิ่มได้พรุ่งนี้';
  end if;
  insert into onet_feedback(user_id, set_code, item_no, message)
  values (auth.uid(), p_set, case when p_set is null then null else p_item end, left(btrim(p_message), 1000));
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
    left join onet_sets s on s.code = f.set_code
    join profiles p on p.id = f.user_id
    left join auth.users u on u.id = f.user_id), '[]'::jsonb);
end $$;

revoke execute on function public.onet_feedback_submit(text, int, text) from public, anon;
grant execute on function public.onet_feedback_submit(text, int, text) to authenticated;
revoke execute on function public.onet_admin_feedback() from public, anon;
grant execute on function public.onet_admin_feedback() to authenticated;

commit;
