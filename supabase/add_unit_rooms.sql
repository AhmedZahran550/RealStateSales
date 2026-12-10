-- إضافة عدد الغرف والحمامات للوحدات
-- الحقلان اختياريان (nullable) عن قصد: الوحدات الحالية كلها من غير قيمة،
-- ومفيش أي تعبئة تلقائية ولا قيمة افتراضية (null ≠ 0).
-- آمن للتشغيل أكثر من مرة.

alter table public.units
  add column if not exists rooms smallint,
  add column if not exists bathrooms smallint;

-- للتحقق بعد التشغيل:
-- select count(*) filter (where rooms is not null) as units_with_rooms from public.units;
