import { serverSupabase } from '@/lib/server/supabase';

/**
 * حقول عدد الغرف/الحمامات اتضافت على جدول units في تحديث منفصل
 * (supabase/add_unit_rooms.sql). الموقع لازم يشتغل قبل التحديث وبعده،
 * فبنسأل قاعدة البيانات مرة واحدة هل العمود موجود ولا لأ، وبعدها بنقرر
 * إذا كان الحقل يتحفظ أو نرفض الحفظ برسالة واضحة.
 */

let cachedAvailability: { value: boolean; at: number } | null = null;

/** مدة إعادة السؤال لو العمود لسه مش موجود (عشان بعد ما يتعمل التحديث يشتغل من غير إعادة نشر) */
const NEGATIVE_CACHE_MS = 60_000;

export async function unitRoomColumnsAvailable(): Promise<boolean> {
  const now = Date.now();
  if (cachedAvailability && (cachedAvailability.value || now - cachedAvailability.at < NEGATIVE_CACHE_MS)) {
    return cachedAvailability.value;
  }

  const { error } = await serverSupabase.from('units').select('rooms, bathrooms').limit(1);
  const value = !error;
  cachedAvailability = { value, at: now };
  return value;
}

/**
 * تحويل قيمة الحقل لعدد صحيح أو null.
 * undefined = المستخدم مابعتش الحقل أصلاً (منلمسش العمود)،
 * null أو '' = المستخدم مسح القيمة (نخزن null).
 */
export function parseRoomCount(value: unknown): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  const int = Math.trunc(n);
  return int > 0 ? int : null;
}

/** رسالة الحفظ اللي بتظهر لو المستخدم دخّل رقم والعمود لسه مش موجود */
export const ROOM_COLUMNS_MISSING_MESSAGE =
  'مش قادر أحفظ عدد الغرف: الحقل لسه مش موجود في قاعدة البيانات. شغّل ملف supabase/add_unit_rooms.sql في Supabase وجرب تاني — باقي التعديلات ماتحفظتش.';
