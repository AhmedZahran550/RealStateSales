export type AppRole = 'super_admin' | 'company_admin' | 'user' | 'admin';
export type UserRole = AppRole;

export interface CompanySocialLinks {
  facebook?: string;
  instagram?: string;
  whatsapp?: string;
  tiktok?: string;
  youtube?: string;
  linkedin?: string;
  x?: string;
  website?: string;
}

export interface Company {
  id: string;
  name: string; // اسم الشركة العقارية
  commercialName?: string; // السجل التجاري أو الاسم التجاري
  slug?: string; // المعرف الفريد للرابط العام (e.g. 'elwaha')
  logoUrl?: string | null; // رابط الشعار (null = تم إزالة الشعار)
  phone?: string; // هاتف التواصل
  email?: string; // البريد الإلكتروني
  address?: string; // العنوان أو المقر
  socialLinks?: CompanySocialLinks; // روابط التواصل الاجتماعي
  isActive: boolean; // حالة تفعيل الشركة
  createdAt: string;
}

export type UnitStatus = 'available' | 'reserved' | 'sold';

export type UnitKind =
  | 'duplex'
  | 'ground_garden'
  | 'floor_1'
  | 'floor_2'
  | 'floor_3'
  | 'roof'
  | 'other';

export type MediaKind = 'image' | 'video' | 'link';

export type CustomerStage =
  | 'lead'
  | 'asking'
  | 'viewed'
  | 'negotiating'
  | 'reserved'
  | 'closed'
  | 'lost';

export type ActivityType = 'call' | 'whatsapp' | 'visit' | 'note' | 'stage_change';

export interface UserProfile {
  id: string;
  fullName: string; // الاسم بالكامل
  username: string; // اسم المستخدم (بدلاً من البريد الإلكتروني)
  password?: string; // كلمة المرور
  phone?: string; // رقم الهاتف
  role: AppRole; // مدير عام المنظومة، أو مدير شركة، أو وسيط عقاري
  companyId?: string; // الشركة التي يتبع لها المستخدم (فارغة لمدير المنصة Super Admin)
  companyName?: string; // اسم الشركة المنسوب إليها
  createdAt: string;
}

export const isSuperAdmin = (user?: UserProfile | null): boolean =>
  user?.role === 'super_admin';

export const isCompanyAdmin = (user?: UserProfile | null): boolean =>
  user?.role === 'company_admin' || user?.role === 'admin';

export const isBroker = (user?: UserProfile | null): boolean =>
  user?.role === 'user';

// أنواع نظام السداد والتقسيط
export type PaymentType = 'cash' | 'installment' | 'cash_with_facilities';

export const PAYMENT_TYPE_LABELS: Record<PaymentType, string> = {
  cash: 'كاش',
  installment: 'قسط',
  cash_with_facilities: 'كاش مع تسهيلات',
};

/** عرض مدة التقسيط بالسنين والشهور مع بعض: 42 => "3.5 سنة (42 شهر)" */
export function formatInstallmentDuration(months: number): string {
  if (!Number.isFinite(months) || months <= 0) return '';
  if (months < 12) return `${months} شهر`;
  const years = Math.round((months / 12) * 10) / 10;
  const yearsLabel = Number.isInteger(years) ? `${years}` : years.toFixed(1);
  return `${yearsLabel} سنة (${months} شهر)`;
}

/** توليد نص تلقائي لنظام السداد من البيانات المهيكلة */
export function generatePaymentTermsText(
  paymentType: PaymentType,
  totalPrice: number,
  downPayment: number,
  installmentMonths: number
): string {
  if (paymentType === 'cash') return 'كاش';
  if (paymentType === 'cash_with_facilities') {
    if (
      !Number.isFinite(totalPrice) ||
      totalPrice <= 0 ||
      !Number.isFinite(installmentMonths) ||
      installmentMonths <= 0
    ) {
      return '';
    }
    const monthly = Math.ceil(totalPrice / installmentMonths);
    if (monthly <= 0) return '';
    return `كاش مع تسهيلات على ${formatInstallmentDuration(installmentMonths)} — القسط الشهري ${monthly.toLocaleString('ar-EG')} ج.م`;
  }
  // installment
  if (
    !Number.isFinite(totalPrice) ||
    totalPrice <= 0 ||
    !Number.isFinite(downPayment) ||
    downPayment <= 0 ||
    downPayment >= totalPrice ||
    !Number.isFinite(installmentMonths) ||
    installmentMonths <= 0
  ) {
    return '';
  }
  const pct = Math.round((downPayment / totalPrice) * 100);
  const remaining = totalPrice - downPayment;
  const monthly = Math.ceil(remaining / installmentMonths);
  if (pct <= 0 || monthly <= 0) return '';
  return `مقدم ${pct}% (${downPayment.toLocaleString('ar-EG')} ج.م) والباقي على ${formatInstallmentDuration(installmentMonths)} — القسط الشهري ${monthly.toLocaleString('ar-EG')} ج.م`;
}

export interface Zone {
  /** معرف قاعدي لكل شركة (سلسلة تلقائية؛ القيم القديمة 1..16 من البيانات الأولية) */
  id: number;
  /** الشركة المالكة للمنطقة — كل شركة تدير مناطقها الخاصة */
  companyId?: string;
  /** المنطقة الرئيسية عند كونها منطقة فرعية (null = منطقة رئيسية) — مستويان فقط */
  parentId?: number | null;
  name: string;
  direction: 'بحري' | 'قبلي' | 'شرقي' | 'غربي' | 'وسط' | string;
  mapX: number; // نسبة مئوية 0-100
  mapY: number; // نسبة مئوية 0-100
  notes?: string;
  servicesCount?: number;
}

export interface Building {
  id: number;
  companyId?: string; // الشركة المالكة أو المطورة
  companyName?: string;
  zoneId: number;
  plotNo: number;
  landArea?: number;
  features?: string[]; // مميزات المبنى (أسانسير، مدخل رخام، واجهة فاخرة...)
  mapX?: number;
  mapY?: number;
  notes?: string;
}

export interface BuildingWithStats extends Building {
  units: Unit[];
  unitsCount: number;
  availableCount: number;
  reservedCount: number;
  soldCount: number;
  totalValue: number;
}

export interface UnitMedia {
  id: string;
  unitId: string;
  ownerId?: string;
  kind: MediaKind;
  storagePath?: string;
  externalUrl?: string;
  caption?: string;
  sortOrder?: number;
  sizeBytes?: number;
  createdAt: string;
}

export interface UnitHistory {
  id: string;
  unitId: string;
  changedBy?: string; // معرف المستخدم الذي قام بالتعديل
  changedByName?: string; // اسم المستخدم
  changeType: 'status_change' | 'price_change' | 'details_update' | 'created';
  oldStatus?: UnitStatus;
  newStatus?: UnitStatus;
  details?: string;
  changes?: Record<string, any>;
  createdAt: string;
}

export interface Unit {
  id: string;
  companyId?: string; // معرف الشركة العقارية المسؤولة (الوحدة تتبع للشركة ككل وليس لوسيط)
  companyName?: string; // اسم الشركة
  companySlug?: string; // الاسم المخصص للرابط العام
  belongTo?: string; // الجهة التابعة أو المطور الخارجي (الافتراضي: اسم الشركة)
  createdBy?: string; // معرف المستخدم الذي أضاف الوحدة
  createdByName?: string; // اسم المستخدم الذي أضاف الوحدة
  buildingId: number;
  zoneId: number;
  plotNo: number;
  unitKind: UnitKind;
  floor?: number;
  side?: string; // بحري، قبلي، يمين، يسار، واجهة، خلفي
  area: number; // متر مربع
  gardenArea?: number; // متر مربع
  rooms?: number | null; // عدد غرف النوم (اختياري — null/فاضي = غير مسجل، مش صفر)
  bathrooms?: number | null; // عدد الحمامات (اختياري — null/فاضي = غير مسجل، مش صفر)
  price: number; // جنيه مصري
  negotiable: boolean;
  deliveryNote: string; // تسليم فوري، خلال 6 شهور، تحت الإنشاء
  paymentTerms: string; // كاش، مقدم 50% وتقسيط، إلخ — نص تلقائي من البيانات المهيكلة
  paymentType?: PaymentType;
  downPayment?: number;         // مبلغ المقدم بالجنيه المصري
  installmentMonths?: number;   // عدد أشهر التقسيط
  description?: string;
  status: UnitStatus;
  media: UnitMedia[];
  features?: string[]; // مميزات خاصة بالوحدة (ترث من المبنى إذا كانت فارغة)
  lat?: number;
  lng?: number;
  createdAt: string;
  updatedAt: string;
}

export interface Service {
  id: number;
  name: string;
  category: 'mall' | 'club' | 'road' | 'school' | 'hospital' | 'other';
  notes?: string;
  icon?: string;
}

export interface ZoneService {
  zoneId: number;
  serviceId: number;
}

export interface CustomerActivity {
  id: string;
  customerId: string;
  type: ActivityType;
  note: string;
  createdAt: string;
  authorName?: string;
}

export interface Customer {
  id: string;
  ownerId: string; // الوسيط صاحب العميل حصراً (حساب خاص معزول تماماً لا يتبع للشركة)
  ownerName?: string;
  name: string;
  phone: string;
  whatsapp?: string;
  budget?: number;
  source?: string; // إعلان، إحالة، فيسبوك، زيارة مقر، إلخ
  stage: CustomerStage;
  nextFollowupAt?: string;
  notes?: string;
  interestedUnitIds: string[];
  activities: CustomerActivity[];
  createdAt: string;
  updatedAt: string;
}

export const STAGE_CONFIG: Record<CustomerStage, { label: string; color: string; bg: string; border: string }> = {
  lead: {
    label: 'عميل محتمل',
    color: 'text-on-info-container',
    bg: 'bg-info-container',
    border: 'border-info',
  },
  asking: {
    label: 'يسأل عن التفاصيل',
    color: 'text-on-warning-container',
    bg: 'bg-warning-container',
    border: 'border-warning',
  },
  viewed: {
    label: 'معاينة موقعية',
    color: 'text-on-accent-indigo-container',
    bg: 'bg-accent-indigo-container',
    border: 'border-accent-indigo',
  },
  negotiating: {
    label: 'مرحلة التفاوض',
    color: 'text-on-accent-purple-container',
    bg: 'bg-accent-purple-container',
    border: 'border-accent-purple',
  },
  reserved: {
    label: 'تم الحجز المبدئي',
    color: 'text-on-success-container',
    bg: 'bg-success-container',
    border: 'border-success',
  },
  closed: {
    label: 'تم التعاقد والبيع',
    color: 'text-on-success-container',
    bg: 'bg-success-container',
    border: 'border-success',
  },
  lost: {

    label: 'صفقة ملغاة',
    color: 'text-on-error-container',
    bg: 'bg-error-container',
    border: 'border-error',
  },
};

export const UNIT_KIND_LABELS: Record<UnitKind, string> = {
  duplex: 'دوبلكس (أرضي + بدروم + حديقة)',
  ground_garden: 'شقة أرضي بحديقة خاصة',
  floor_1: 'دور أول متكرر',
  floor_2: 'دور ثاني متكرر',
  floor_3: 'دور ثالث',
  roof: 'روف (مبني / مصرح)',
  other: 'وحدة أخرى',
};

// ==========================================================
// الصفحة العامة للشركات (Public Company Page)
// ==========================================================

export type ReservationPeriod = 'morning' | 'afternoon' | 'evening';

export const RESERVATION_PERIOD_LABELS: Record<ReservationPeriod, string> = {
  morning: 'صباحي (9 ص - 12 م)',
  afternoon: 'بعد الظهر (12 م - 4 م)',
  evening: 'مسائي (4 م - 9 م)',
};

export type GalleryItemSource = 'manual' | 'auto_sold';

export interface CompanyPublicSettings {
  companyId: string;
  isEnabled: boolean; // تفعيل / إيقاف الصفحة العامة
  showPreviousWork?: boolean; // إظهار / إخفاء تبويب ومعرض سابقة الأعمال
  showPrice: boolean;
  showArea: boolean;
  showFloor: boolean;
  showGarden: boolean;
  showFeatures: boolean;
  showDescription: boolean;
  showDelivery: boolean;
  showPayment: boolean;
}

export interface GalleryItem {
  id: string;
  companyId: string;
  buildingId?: string; // المبنى (القطعة) المرتبط بسابقة الأعمال — الأعمال السابقة = مبانٍ
  unitId?: string; // وحدة مرتبطة (للبيانات القديمة من التدفق التلقائي السابق)
  title?: string;
  description?: string;
  price?: number;
  images: string[];
  source: GalleryItemSource; // 'manual' (يدوي) | 'auto_sold' (تلقائي عند اكتمال بيع القطعة)
  createdAt: string;
}

export interface PublicUnit {
  id: string;
  belongTo?: string; // المطور أو الجهة التابعة (إن وجد)
  unitKind: UnitKind;
  plotNo: number;
  zoneName?: string;
  floor?: number;
  side?: string;
  area: number;
  gardenArea?: number;
  rooms?: number; // عدد غرف النوم (يظهر للعميل فقط لو مسجل)
  bathrooms?: number; // عدد الحمامات (يظهر للعميل فقط لو مسجل)
  price: number;
  negotiable: boolean;
  deliveryNote?: string;
  paymentTerms?: string;
  paymentType?: PaymentType;
  downPayment?: number;
  installmentMonths?: number;
  description?: string;
  features?: string[];
  media: UnitMedia[];
}

export interface PublicReservation {
  id: string;
  companyId: string;
  unitId: string;
  unitLabel?: string;
  unitArea?: number;
  customerName: string;
  phone: string;
  preferredDate: string;
  period: ReservationPeriod;
  note?: string;
  status: 'new' | 'claimed';
  claimedBy?: string;
  claimedByName?: string;
  claimedCustomerId?: string;
  claimedCustomerStage?: CustomerStage;
  claimedAt?: string;
  createdAt: string;
}

export const UNIT_STATUS_CONFIG: Record<UnitStatus, { label: string; badgeClass: string }> = {
  available: {
    label: 'متاح للبيع',
    badgeClass: 'bg-success-container text-on-success-container border-success',
  },
  reserved: {
    label: 'حجز مؤقت',
    badgeClass: 'bg-warning-container text-on-warning-container border-warning',
  },
  sold: {
    label: 'تم البيع',
    badgeClass: 'bg-surface-container text-on-surface-variant border-outline',
  },
};

// ==========================================================
// ليدز الحملات والتوزيع التلقائي (Campaign Leads)
// ==========================================================

export type LeadPlatformKey =
  | 'facebook'
  | 'instagram'
  | 'tiktok'
  | 'google_ads'
  | 'youtube'
  | 'whatsapp'
  | 'snapchat'
  | 'website'
  | 'referral'
  | 'other';

export const LEAD_PLATFORM_ORDER: LeadPlatformKey[] = [
  'facebook',
  'instagram',
  'tiktok',
  'google_ads',
  'youtube',
  'whatsapp',
  'snapchat',
  'website',
  'referral',
  'other',
];

export const LEAD_PLATFORMS: Record<LeadPlatformKey, { label: string; icon: string }> = {
  facebook: { label: 'فيسبوك', icon: 'thumb_up' },
  instagram: { label: 'إنستغرام', icon: 'photo_camera' },
  tiktok: { label: 'تيك توك', icon: 'music_note' },
  google_ads: { label: 'إعلانات جوجل', icon: 'ads_click' },
  youtube: { label: 'يوتيوب', icon: 'play_circle' },
  whatsapp: { label: 'واتساب', icon: 'chat' },
  snapchat: { label: 'سناب شات', icon: 'bolt' },
  website: { label: 'الموقع الإلكتروني', icon: 'language' },
  referral: { label: 'إحالة / توصية', icon: 'group_add' },
  other: { label: 'مصدر آخر', icon: 'campaign' },
};

export function getLeadPlatformLabel(
  platform: string,
  sourceLabel?: string | null
): string {
  const custom = sourceLabel?.trim();
  if (platform === 'other' && custom) return custom;
  const known = LEAD_PLATFORMS[platform as LeadPlatformKey];
  if (known) return known.label;
  return custom || platform;
}

export type CampaignLeadStatus =
  | 'not_contacted'
  | 'contacted'
  | 'interested'
  | 'follow_up_later'
  | 'interested_elsewhere'
  | 'no_answer'
  | 'not_interested';

export const LEAD_STATUS_ORDER: CampaignLeadStatus[] = [
  'not_contacted',
  'contacted',
  'interested',
  'follow_up_later',
  'interested_elsewhere',
  'no_answer',
  'not_interested',
];

export interface LeadStatusMeta {
  label: string;
  badgeClass: string;
  bg: string;
  color: string;
  border: string;
  requiresFollowup: boolean;
  requiresNote: boolean;
  requiresOtherLocation: boolean;
  description: string;
}

export const LEAD_STATUS_CONFIG: Record<CampaignLeadStatus, LeadStatusMeta> = {
  not_contacted: {
    label: 'لم يتم التواصل',
    badgeClass: 'badge-neutral',
    bg: 'bg-surface-container',
    color: 'text-on-surface-variant',
    border: 'border-outline-variant',
    requiresFollowup: false,
    requiresNote: false,
    requiresOtherLocation: false,
    description: 'ليد جديد بانتظار أول محاولة تواصل',
  },
  contacted: {
    label: 'تم التواصل',
    badgeClass: 'badge-info',
    bg: 'bg-info-container',
    color: 'text-on-info-container',
    border: 'border-info',
    requiresFollowup: false,
    requiresNote: false,
    requiresOtherLocation: false,
    description: 'تم التحدث مع العميل وجارٍ تقييم الاهتمام',
  },
  interested: {
    label: 'مهتم',
    badgeClass: 'badge-success',
    bg: 'bg-success-container',
    color: 'text-on-success-container',
    border: 'border-success',
    requiresFollowup: true,
    requiresNote: true,
    requiresOtherLocation: false,
    description: 'عميل جاد — يلزم تحديد موعد متابعة وملاحظة',
  },
  follow_up_later: {
    label: 'المتابعة بعد فترة',
    badgeClass: 'badge-warning',
    bg: 'bg-warning-container',
    color: 'text-on-warning-container',
    border: 'border-warning',
    requiresFollowup: false,
    requiresNote: false,
    requiresOtherLocation: false,
    description: 'طلب العميل معاودة التواصل في وقت لاحق',
  },
  interested_elsewhere: {
    label: 'مهتم في مكان آخر',
    badgeClass: 'badge-accent-purple',
    bg: 'bg-accent-purple-container',
    color: 'text-on-accent-purple-container',
    border: 'border-accent-purple',
    requiresFollowup: false,
    requiresNote: false,
    requiresOtherLocation: true,
    description: 'مهتم بمنطقة أو مشروع آخر — يلزم تحديد المكان',
  },
  no_answer: {
    label: 'لا يرد / مغلق',
    badgeClass: 'badge-accent-indigo',
    bg: 'bg-accent-indigo-container',
    color: 'text-on-accent-indigo-container',
    border: 'border-accent-indigo',
    requiresFollowup: false,
    requiresNote: false,
    requiresOtherLocation: false,
    description: 'الهاتف مغلق أو لا يوجد رد عند المحاولة',
  },
  not_interested: {
    label: 'غير مهتم',
    badgeClass: 'badge-error',
    bg: 'bg-error-container',
    color: 'text-on-error-container',
    border: 'border-error',
    requiresFollowup: false,
    requiresNote: false,
    requiresOtherLocation: false,
    description: 'العميل غير مهتم حالياً بالعرض',
  },
};

export type LeadActivityType =
  | 'created'
  | 'assigned'
  | 'reassigned'
  | 'status_change'
  | 'call'
  | 'whatsapp'
  | 'note'
  | 'followup_scheduled';

export type LeadStatusCounts = Record<CampaignLeadStatus, number>;

export interface LeadActivity {
  id: string;
  leadId: string;
  companyId: string;
  actorId?: string;
  actorName?: string;
  type: LeadActivityType;
  oldStatus?: CampaignLeadStatus;
  newStatus?: CampaignLeadStatus;
  note: string;
  createdAt: string;
}

export interface LeadDistributionEntry {
  userId: string;
  fullName: string;
  count: number;
}

export interface LeadImportBatch {
  id: string;
  companyId: string;
  uploadedBy?: string;
  uploadedByName?: string;
  sourcePlatform: LeadPlatformKey | string;
  sourceLabel?: string;
  campaignName?: string;
  fileName?: string;
  defaultNotes?: string;
  totalRows: number;
  importedCount: number;
  skippedDuplicatesCount: number;
  skippedInvalidCount: number;
  distributionSummary: LeadDistributionEntry[];
  statusCounts?: LeadStatusCounts;
  activeLeadsCount?: number;
  createdAt: string;
}

export interface CampaignLead {
  id: string;
  companyId: string;
  batchId?: string;
  assignedTo?: string;
  assignedToName?: string;
  name: string;
  phone: string;
  phoneNormalized: string;
  email?: string;
  sourcePlatform: LeadPlatformKey | string;
  sourceLabel?: string;
  campaignName?: string;
  batchFileName?: string;
  status: CampaignLeadStatus;
  crmStage: CustomerStage;
  nextFollowupAt?: string;
  otherLocation?: string;
  notes?: string;
  extraData: Record<string, string>;
  lastContactedAt?: string;
  statusUpdatedAt?: string;
  activities?: LeadActivity[];
  createdAt: string;
  updatedAt: string;
}

export interface LeadColumnMapping {
  name: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
}

export interface LeadPlatformReportRow {
  platform: string;
  platformLabel: string;
  total: number;
  contactedRate: number;
  interestedRate: number;
  statusCounts: LeadStatusCounts;
}

export interface LeadBrokerReportRow {
  userId: string | null;
  fullName: string;
  total: number;
  pending: number;
  contacted: number;
  interested: number;
  followUpLater: number;
  interestedElsewhere: number;
  noAnswer: number;
  notInterested: number;
  contactedRate: number;
  interestedRate: number;
  overdueFollowups: number;
  lastActivityAt?: string;
}

export interface LeadBatchReportRow {
  batchId: string;
  campaignName?: string;
  fileName?: string;
  sourcePlatform: string;
  platformLabel: string;
  createdAt: string;
  total: number;
  contactedRate: number;
  interestedRate: number;
  statusCounts: LeadStatusCounts;
}

export interface LeadDailyTrendPoint {
  date: string;
  count: number;
  interested: number;
}

export interface LeadReportData {
  totalLeads: number;
  unassignedCount: number;
  contactedCount: number;
  interestedCount: number;
  overdueFollowupsCount: number;
  dueTodayFollowupsCount: number;
  contactedRate: number;
  interestedRate: number;
  statusCounts: LeadStatusCounts;
  byPlatform: LeadPlatformReportRow[];
  byBroker: LeadBrokerReportRow[];
  byBatch: LeadBatchReportRow[];
  dailyTrend: LeadDailyTrendPoint[];
  generatedAt: string;
}
