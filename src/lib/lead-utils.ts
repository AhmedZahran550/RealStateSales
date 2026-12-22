import {
  LEAD_STATUS_ORDER,
  LeadColumnMapping,
  LeadStatusCounts,
} from './types';

const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const EASTERN_ARABIC_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/**
 * تحويل الأرقام العربية/الفارسية إلى أرقام إنجليزية قياسية
 */
function toAsciiDigits(value: string): string {
  return value.replace(/[٠-٩۰-۹]/g, (ch) => {
    const idx1 = ARABIC_INDIC_DIGITS.indexOf(ch);
    if (idx1 !== -1) return String(idx1);
    const idx2 = EASTERN_ARABIC_DIGITS.indexOf(ch);
    if (idx2 !== -1) return String(idx2);
    return ch;
  });
}

/**
 * تطبيع رقم الهاتف لاكتشاف التكرار وتوحيد الصيغ المصرية والدولية
 * أمثلة:
 *   "+20 10-1234-5678" => "01012345678"
 *   "00201012345678"   => "01012345678"
 *   "201012345678"     => "01012345678"
 *   "٠١٠١٢٣٤٥٦٧٨"      => "01012345678"
 *   "1012345678"       => "01012345678"
 *   "+966 50 123 4567" => "+966501234567"
 *   "00966501234567"   => "+966501234567"
 */
export function normalizePhone(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';

  const cleaned = toAsciiDigits(String(raw))
    // إزالة علامات الاتجاه الخفية
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .trim();

  if (!cleaned) return '';

  const hasLeadingPlus = cleaned.startsWith('+');
  // الإبقاء على الأرقام فقط (وإشارة + في البداية مؤقتاً)
  let digits = cleaned.replace(/\D/g, '');
  if (!digits) return '';

  // تحويل البادئة الدولية 00 إلى صيغة +
  let isInternational = hasLeadingPlus;
  if (!isInternational && digits.startsWith('00')) {
    digits = digits.slice(2);
    isInternational = true;
  }

  // حالة الأرقام المصرية بصيغة دولية (+20 / 0020 / 20...)
  if (isInternational && digits.startsWith('20')) {
    const rest = digits.slice(2);
    if (rest.startsWith('0') && rest.length >= 10) {
      return rest;
    }
    if (rest.length >= 8 && rest.length <= 10) {
      return `0${rest}`;
    }
  }

  // رقم مصري بصيغة 2010xxxxxxxx بدون + أو 00
  if (!isInternational && digits.startsWith('20') && digits.length >= 11 && digits.length <= 13) {
    const rest = digits.slice(2);
    if (rest.startsWith('0') && rest.length === 11 && /^01[0125]\d{8}$/.test(rest)) {
      return rest;
    }
    if (rest.length === 10 && /^1[0125]\d{8}$/.test(rest)) {
      return `0${rest}`;
    }
    if (rest.length === 9 && /^[23]\d{8}$/.test(rest)) {
      return `0${rest}`;
    }
  }

  // أرقام محمولة مصرية سقط منها الصفر الأول (مثل استيراد Excel كأرقام)
  if (!isInternational && /^1[0125]\d{8}$/.test(digits)) {
    return `0${digits}`;
  }

  // الأرقام الدولية غير المصرية: نحافظ عليها بصيغة +CC...
  if (isInternational) {
    return `+${digits}`;
  }

  return digits;
}

/**
 * التحقق الأساسي من صلاحية رقم الهاتف المطبع (7 إلى 15 رقماً)
 */
export function isValidPhone(normalized: string): boolean {
  if (!normalized) return false;
  if (!/^\+?\d+$/.test(normalized)) return false;
  const digitCount = normalized.startsWith('+') ? normalized.length - 1 : normalized.length;
  return digitCount >= 7 && digitCount <= 15;
}

/**
 * تطبيع عنوان العمود لتسهيل المطابقة التلقائية بالعربية والإنجليزية
 */
function normalizeHeader(header: string): string {
  return toAsciiDigits(header)
    .replace(/^\uFEFF/, '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // إزالة التشكيل والتطويل
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[_\-./\\()[\]{}:;،,]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const EXCLUDED_NAME_PATTERNS = [
  'campaign',
  'adset',
  'ad set',
  'ad name',
  'ad_name',
  'form',
  'platform',
  'source',
  'page',
  'project',
  'company',
  'broker',
  'agent',
  'الحمله',
  'حمله',
  'الاعلان',
  'اعلان',
  'النموذج',
  'نموذج',
  'المنصه',
  'منصه',
  'المصدر',
  'مصدر',
  'الشركه',
  'شركه',
  'المشروع',
  'مشروع',
  'الصفحه',
  'صفحه',
  'الوسيط',
  'وسيط',
];

function scoreHeaderMatch(rawHeader: string, field: keyof LeadColumnMapping): number {
  const h = normalizeHeader(rawHeader);
  if (!h) return 0;

  if (field === 'phone') {
    if (
      [
        'phone',
        'phone number',
        'mobile',
        'mobile number',
        'whatsapp',
        'whatsapp number',
        'tel',
        'telephone',
        'cell',
        'رقم الهاتف',
        'الهاتف',
        'هاتف',
        'رقم الموبايل',
        'الموبايل',
        'موبايل',
        'رقم التليفون',
        'التليفون',
        'تليفون',
        'رقم الجوال',
        'الجوال',
        'جوال',
        'رقم الواتساب',
        'واتساب',
        'واتس اب',
        'واتس',
        'الرقم',
        'رقم التواصل',
      ].includes(h)
    ) {
      return 100;
    }
    if (
      /\b(phone|mobile|whatsapp|tel|telephone|cell)\b/.test(h) ||
      /(هاتف|موبايل|تليفون|جوال|واتس)/.test(h)
    ) {
      if (/(verified|status|code|type|country|رمز|كود|حاله)/.test(h)) return 0;
      return 80;
    }
    return 0;
  }

  if (field === 'name') {
    if (EXCLUDED_NAME_PATTERNS.some((pat) => h.includes(pat))) {
      return 0;
    }
    if (
      [
        'full name',
        'fullname',
        'name',
        'client name',
        'customer name',
        'lead name',
        'contact name',
        'الاسم',
        'اسم',
        'الاسم بالكامل',
        'الاسم الكامل',
        'اسم العميل',
        'اسم الليد',
        'اسم الشخص',
        'العميل',
      ].includes(h)
    ) {
      return 100;
    }
    if (/\b(full name|first name|lead name|client name|customer name|name)\b/.test(h)) {
      return 80;
    }
    if (/(الاسم|اسم)/.test(h)) {
      return 75;
    }
    return 0;
  }

  if (field === 'email') {
    if (
      [
        'email',
        'e mail',
        'email address',
        'mail',
        'البريد',
        'البريد الالكتروني',
        'بريد الكتروني',
        'بريد',
        'ايميل',
        'الايميل',
      ].includes(h)
    ) {
      return 100;
    }
    if (/\b(email|e mail|mail)\b/.test(h) || /(بريد|ايميل)/.test(h)) {
      return 80;
    }
    return 0;
  }

  if (field === 'notes') {
    if (
      [
        'notes',
        'note',
        'comment',
        'comments',
        'message',
        'remarks',
        'description',
        'details',
        'ملاحظات',
        'ملاحظه',
        'الملاحظات',
        'تعليق',
        'تعليقات',
        'رساله',
        'الرساله',
        'تفاصيل',
        'التفاصيل',
        'استفسار',
      ].includes(h)
    ) {
      return 100;
    }
    if (
      /\b(notes|note|comment|comments|message|remarks)\b/.test(h) ||
      /(ملاحظ|تعليق|رساله|استفسار)/.test(h)
    ) {
      return 75;
    }
    return 0;
  }

  return 0;
}

/**
 * اكتشاف تلقائي لمطابقة أعمدة ملف Excel / CSV (عربي + إنجليزي)
 */
export function autoDetectColumnMapping(headers: string[]): LeadColumnMapping {
  const mapping: LeadColumnMapping = {
    name: null,
    phone: null,
    email: null,
    notes: null,
  };

  const usedHeaders = new Set<string>();
  const fields: Array<keyof LeadColumnMapping> = ['phone', 'name', 'email', 'notes'];

  for (const field of fields) {
    let bestHeader: string | null = null;
    let bestScore = 0;

    for (const header of headers) {
      if (usedHeaders.has(header)) continue;
      const score = scoreHeaderMatch(header, field);
      if (score > bestScore) {
        bestScore = score;
        bestHeader = header;
      }
    }

    if (bestHeader && bestScore > 0) {
      mapping[field] = bestHeader;
      usedHeaders.add(bestHeader);
    }
  }

  return mapping;
}

/**
 * حساب التوزيع المتوازن العادل (فارق ±1 بحد أقصى)
 * مثال: computeBalancedCounts(10, 3) => [4, 3, 3]
 */
export function computeBalancedCounts(total: number, brokersCount: number): number[] {
  const safeCount = Math.floor(brokersCount);
  if (safeCount <= 0) return [];
  const safeTotal = Math.max(0, Math.floor(total));
  const base = Math.floor(safeTotal / safeCount);
  const remainder = safeTotal % safeCount;
  return Array.from({ length: safeCount }, (_, i) => (i < remainder ? base + 1 : base));
}

/**
 * بناء رابط واتساب آمن للرقم مع رسالة ترحيبية اختيارية
 */
export function buildLeadWhatsAppUrl(phone: string, leadName?: string): string {
  const normalized = normalizePhone(phone);
  let waNumber = '';

  if (normalized.startsWith('+')) {
    waNumber = normalized.slice(1);
  } else if (normalized.startsWith('0') && (normalized.length === 10 || normalized.length === 11)) {
    // رقم محلي مصري (موبايل أو أرضي)
    waNumber = `20${normalized.slice(1)}`;
  } else {
    waNumber = normalized.replace(/\D/g, '');
  }

  if (!waNumber) return '';

  const baseUrl = `https://wa.me/${waNumber}`;
  const trimmedName = leadName?.trim();
  if (!trimmedName) return baseUrl;

  const text = `مرحباً ${trimmedName}`;
  return `${baseUrl}?text=${encodeURIComponent(text)}`;
}

/**
 * إنشاء توقيت متابعة جاهز (ISO) للاختيارات السريعة
 */
export function getFollowupPresetIso(preset: '2h' | 'tomorrow' | '3days' | 'week'): string {
  const now = new Date();

  if (preset === '2h') {
    return new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString();
  }

  const target = new Date(now);
  if (preset === 'tomorrow') {
    target.setDate(target.getDate() + 1);
  } else if (preset === '3days') {
    target.setDate(target.getDate() + 3);
  } else {
    target.setDate(target.getDate() + 7);
  }
  target.setHours(11, 0, 0, 0);

  if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 1);
  }

  return target.toISOString();
}

/**
 * إنشاء كائن عدادات حالات مبدئي مصفّر
 */
export function createEmptyLeadStatusCounts(): LeadStatusCounts {
  return LEAD_STATUS_ORDER.reduce((acc, status) => {
    acc[status] = 0;
    return acc;
  }, {} as LeadStatusCounts);
}
