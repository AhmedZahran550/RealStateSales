import { UnitKind, UNIT_KIND_LABELS, UnitMedia } from './types';

/**
 * استخراج رابط أول صورة للوحدة (آمن للاستخدام من العميل والخادم)
 */
export function firstImageUrl(media: UnitMedia[]): string | undefined {
  if (!media || media.length === 0) return undefined;
  const sorted = [...media].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const image = sorted.find((m) => m.kind === 'image');
  return image?.storagePath || image?.externalUrl || undefined;
}

/**
 * استخراج كل روابط الصور من الوسائط (آمن للاستخدام من العميل والخادم)
 */
export function allImageUrls(media: UnitMedia[]): string[] {
  if (!media || media.length === 0) return [];
  const sorted = [...media].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  return sorted
    .filter((m) => m.kind === 'image')
    .map((m) => m.storagePath || m.externalUrl)
    .filter((u): u is string => !!u);
}

/**
 * عنوان مقروء لنوع الوحدة. «وحدة أخرى» لا يقول للعميل حاجة، فبنستخدم «وحدة».
 */
export function unitKindTitle(kind: UnitKind): string {
  if (!kind || kind === 'other') return 'وحدة';
  return UNIT_KIND_LABELS[kind] || 'وحدة';
}

/**
 * صيغة عربية سليمة لعدد الغرف — بترجع null لو القيمة مش مسجلة (null/undefined)
 * عشان مانعرضش «0 غرف» لوحدة محدش دخّل عددها.
 */
export function roomsLabel(rooms?: number | null): string | null {
  if (rooms === null || rooms === undefined) return null;
  const n = Number(rooms);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n === 1) return 'غرفة واحدة';
  if (n === 2) return 'غرفتان';
  if (n <= 10) return `${n} غرف`;
  return `${n} غرفة`;
}

/** صيغة عربية سليمة لعدد الحمامات — null لو القيمة مش مسجلة */
export function bathroomsLabel(bathrooms?: number | null): string | null {
  if (bathrooms === null || bathrooms === undefined) return null;
  const n = Number(bathrooms);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n === 1) return 'حمام واحد';
  if (n === 2) return 'حمامان';
  if (n <= 10) return `${n} حمامات`;
  return `${n} حمام`;
}

const UNIT_LABEL_WORDS = ['شقة', 'روف', 'دوبلكس', 'استوديو', 'بنتهاوس', 'محل', 'مكتب', 'وحدة', 'غرفة'];

/**
 * حقل side المفروض بيخزن الاتجاه (شمال، قبلي، يمين...) لكن في وحدات اتخزن فيه اسم الشقة.
 * نعتبره اتجاه حقيقي إلا لو بيبدأ بكلمة من أسماء الوحدات.
 */
export function isRealUnitDirection(side?: string): boolean {
  const value = (side || '').trim();
  if (!value) return false;
  return !UNIT_LABEL_WORDS.some((word) => value.startsWith(word));
}

/** أصل الموقع المطلق بدون سلاش في الآخر — من إعدادات البيئة، ويسقط على origin المتصفح */
export function siteOrigin(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return explicit.replace(/\/+$/, '');
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  if (vercel) return `https://${vercel.replace(/\/+$/, '')}`;
  return '';
}

/** رابط الوحدة المطلق كما يوصله العميل */
export function absoluteUnitUrl(companyIdentifier: string | undefined, unitId: string, origin?: string): string {
  const base = (origin || siteOrigin() || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/+$/, '');
  const path = companyIdentifier ? `/c/${companyIdentifier}/u/${unitId}` : `/u/${unitId}`;
  return base ? `${base}${path}` : path;
}

/** تحويل رابط صورة نسبي إلى رابط مطلق */
export function absoluteMediaUrl(url?: string, origin?: string): string | undefined {
  if (!url) return undefined;
  if (/^https?:\/\//i.test(url) || url.startsWith('data:')) return url;
  const base = (origin || siteOrigin()).replace(/\/+$/, '');
  if (!base) return url;
  return `${base}${url.startsWith('/') ? '' : '/'}${url}`;
}
