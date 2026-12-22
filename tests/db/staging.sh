#!/usr/bin/env bash
# ฐานข้อมูลสำเนาทดสอบ (One Stop) — จำลองสภาพเดียวกับระบบจริงก่อนต่อเติม
#   = Supabase จำลอง + migrations ที่ระบบจริงติดตั้งแล้ว (0001–0010) + S001 + ข้อหุ่น S900 (264 ข้อ)
# ใช้:
#   bash tests/db/staging.sh            สร้างฐาน itembank_staging ใหม่ในสภาพระบบจริง (ยังไม่มี migration ใหม่)
#   bash tests/db/staging.sh upgrade    สร้างใหม่ + ใส่ข้อมูลจำลองการใช้งานจริง (staging_before.sql) แล้วติดตั้ง migration ที่ใหม่กว่า LIVE_LAST ทับ
#                                       (ซ้อมติดตั้งจริง) + รันซ้ำต้องขึ้น "ติดตั้งไปแล้ว" + ตรวจข้อมูลเดิม/ทดสอบรวมทั้งเส้นทาง (staging_after.sql)
# ฐานนี้ไม่ถูกลบหลังรัน เปิดดูได้ด้วย psql -d itembank_staging
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=itembank_staging
LIVE_LAST=${LIVE_LAST:-0022}   # migration ล่าสุดที่ติดตั้งบนระบบจริงแล้ว — แก้เลขนี้ทุกครั้งที่ปล่อยขึ้นระบบจริง
#   (0013 + 0014 ติดตั้งบนระบบจริง 18 พ.ย. 2569 — แก้สมุดคะแนนเปิดไม่ได้ · เกณฑ์รอยฝนปรับตามแผ่น)
#   (ปล่อย 0022 ลิงก์การ์ดทักษะ A-Level ขึ้นระบบจริง 22 ธ.ค. 2569 · ปล่อย 0021 วิเคราะห์รายขั้น A-Level ขึ้นระบบจริง 15 ธ.ค. 2569 · ปล่อย 0019+0020 รายงานผู้ปกครอง+ขั้นส่งรายงาน A-Level ขึ้นระบบจริง 15 ธ.ค. 2569 · ปล่อย 0018 ห้อง A-Level ขึ้นระบบจริง 14 ธ.ค. 2569 · ปล่อย 0016 แจกฟรี+แจ้งข้อผิด ขึ้นระบบจริง 2 ธ.ค. 2569 · ปล่อย 0015 ห้อง O-NET ขึ้นระบบจริง 22 พ.ย. 2569 · ปล่อย 0011+0012 ขึ้นระบบจริง 22 ต.ค. 2569 · ซ้อมรอบนั้นซ้ำได้ด้วย LIVE_LAST=0010 bash tests/db/staging.sh upgrade)
PSQL=${PSQL:-"psql -v ON_ERROR_STOP=1 -X -q"}
dropdb --if-exists $DB
createdb $DB
$PSQL -d $DB -f tests/db/supabase_shim.sql >/dev/null
for f in supabase/migrations/*.sql; do
  n=$(basename "$f" | cut -c1-4)
  if [[ "$n" > "$LIVE_LAST" ]]; then continue; fi
  $PSQL -d $DB -f "$f" >/dev/null
done
$PSQL -d $DB -f supabase/seed/S001_reference_data.sql >/dev/null
$PSQL -d $DB >/dev/null <<'SQL'
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000aa', 'owner@staging.local');
update public.profiles set role = 'owner' where id = '00000000-0000-0000-0000-0000000000aa';
SQL
$PSQL -d $DB -f supabase/seed/S900_dev_sample_items.sql >/dev/null
echo "สภาพระบบจริง: $($PSQL -t -A -d $DB -c "select string_agg(version, ',' order by version) from public.app_migrations") · ข้อหุ่น $($PSQL -t -A -d $DB -c "select count(*) from public.items")"
if [[ "${1:-}" == "upgrade" ]]; then
  pending=0
  for f in supabase/migrations/*.sql; do n=$(basename "$f" | cut -c1-4); if [[ "$n" > "$LIVE_LAST" ]]; then pending=1; fi; done
  if [[ $pending -eq 0 ]]; then echo "ไม่มี migration ใหม่กว่า $LIVE_LAST ที่ต้องซ้อมติดตั้ง ✓"; exit 0; fi
  $PSQL -d $DB -f tests/db/staging_before.sql >/dev/null
  echo "ข้อมูลจำลองการใช้งานจริง: ชุด A เปิดสอบ (ตรวจแล้ว 2 คน) · ชุด B ปิดแล้ว · ชุด C ยังไม่สอบ"
  for f in supabase/migrations/*.sql; do
    n=$(basename "$f" | cut -c1-4)
    if [[ "$n" > "$LIVE_LAST" ]]; then
      echo "ติดตั้งทับ: $f"
      $PSQL -d $DB -f "$f" >/dev/null
      if $PSQL -d $DB -f "$f" >/dev/null 2>&1; then echo "ผิดพลาด: รัน $f ซ้ำแล้วไม่ถูกปฏิเสธ"; exit 1; fi
      echo "  รันซ้ำ: ถูกปฏิเสธ (ติดตั้งไปแล้ว) ✓"
    fi
  done
  $PSQL -d $DB -v live_last=$LIVE_LAST -f tests/db/staging_after.sql 2>&1 | grep -E "PASS|FAIL|ERROR|LINE" | sed -E 's/^psql:[^ ]+ (NOTICE|ERROR): +/\1 /'
  if [ "${PIPESTATUS[0]}" -ne 0 ]; then echo "ผิดพลาด: ตรวจหลังติดตั้งไม่ผ่าน"; exit 1; fi
  if [[ "$LIVE_LAST" < "0015" ]]; then
    $PSQL -d $DB -f tests/db/staging_after_onet.sql 2>&1 | grep -E "PASS|FAIL|ERROR|LINE" | sed -E 's/^psql:[^ ]+ (NOTICE|ERROR): +/\1 /'
    if [ "${PIPESTATUS[0]}" -ne 0 ]; then echo "ผิดพลาด: ตรวจหลังติดตั้ง O-NET ไม่ผ่าน"; exit 1; fi
  fi
  echo "หลังติดตั้ง: $($PSQL -t -A -d $DB -c "select string_agg(version, ',' order by version) from public.app_migrations") · ข้อหุ่น $($PSQL -t -A -d $DB -c "select count(*) from public.items")"
fi
