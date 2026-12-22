'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  X,
  Phone,
  MessageCircle,
  Copy,
  Check,
  Loader2,
  AlertCircle,
  CalendarClock,
  MapPin,
  Mail,
  UserCheck,
  FileSpreadsheet,
  Trash2,
  Send,
  StickyNote,
  RefreshCw,
  ArrowLeft,
  Clock,
  PlusCircle,
} from 'lucide-react';
import {
  CampaignLead,
  LeadActivity,
  LeadActivityType,
  UserProfile,
} from '@/lib/types';
import { leadService } from '@/services/leadService';
import { buildLeadWhatsAppUrl } from '@/lib/lead-utils';
import { formatArabicFollowupDate } from '@/lib/date-utils';
import {
  LeadOriginBadge,
  LeadPlatformChip,
  LeadStatusBadge,
} from './LeadStatusBadge';

export interface LeadDetailDrawerProps {
  leadId: string | null;
  initialLead?: CampaignLead | null;
  isOpen: boolean;
  isAdmin?: boolean;
  brokers?: UserProfile[];
  onClose: () => void;
  onUpdated: (updated: CampaignLead) => void;
  onDeleted?: (leadId: string) => void;
  onOpenStatusSheet?: (lead: CampaignLead) => void;
}

type QuickActivityType = Extract<
  LeadActivityType,
  'call' | 'whatsapp' | 'note' | 'followup_scheduled'
>;

const QUICK_ACTIVITY_OPTIONS: Array<{
  type: QuickActivityType;
  label: string;
  icon: typeof Phone;
}> = [
  { type: 'call', label: 'مكالمة', icon: Phone },
  { type: 'whatsapp', label: 'واتساب', icon: MessageCircle },
  { type: 'note', label: 'ملاحظة', icon: StickyNote },
  { type: 'followup_scheduled', label: 'جدولة متابعة', icon: CalendarClock },
];

const ACTIVITY_TYPE_META: Record<
  LeadActivityType,
  { label: string; badgeClass: string; icon: typeof Phone }
> = {
  created: { label: 'إضافة', badgeClass: 'badge-neutral', icon: PlusCircle },
  assigned: { label: 'إسناد', badgeClass: 'badge-info', icon: UserCheck },
  reassigned: { label: 'إعادة إسناد', badgeClass: 'badge-warning', icon: RefreshCw },
  status_change: { label: 'تغيير حالة', badgeClass: 'badge-accent-teal', icon: RefreshCw },
  call: { label: 'مكالمة', badgeClass: 'badge-info', icon: Phone },
  whatsapp: { label: 'واتساب', badgeClass: 'badge-success', icon: MessageCircle },
  note: { label: 'ملاحظة', badgeClass: 'badge-neutral', icon: StickyNote },
  followup_scheduled: {
    label: 'موعد متابعة',
    badgeClass: 'badge-accent-purple',
    icon: CalendarClock,
  },
};

function formatDateTimeAr(iso?: string | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('ar-EG', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function LeadDetailDrawer({
  leadId,
  initialLead,
  isOpen,
  isAdmin = false,
  brokers = [],
  onClose,
  onUpdated,
  onDeleted,
  onOpenStatusSheet,
}: LeadDetailDrawerProps) {
  if (!isOpen || !leadId) return null;

  return (
    <LeadDetailDrawerBody
      key={leadId}
      leadId={leadId}
      initialLead={initialLead}
      isAdmin={isAdmin}
      brokers={brokers}
      onClose={onClose}
      onUpdated={onUpdated}
      onDeleted={onDeleted}
      onOpenStatusSheet={onOpenStatusSheet}
    />
  );
}

function LeadDetailDrawerBody({
  leadId,
  initialLead,
  isAdmin = false,
  brokers = [],
  onClose,
  onUpdated,
  onDeleted,
  onOpenStatusSheet,
}: {
  leadId: string;
  initialLead?: CampaignLead | null;
  isAdmin?: boolean;
  brokers?: UserProfile[];
  onClose: () => void;
  onUpdated: (updated: CampaignLead) => void;
  onDeleted?: (leadId: string) => void;
  onOpenStatusSheet?: (lead: CampaignLead) => void;
}) {
  const seedLead = initialLead && initialLead.id === leadId ? initialLead : null;
  const [fetchedLead, setFetchedLead] = useState<CampaignLead | null>(seedLead);
  const [loading, setLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedPhone, setCopiedPhone] = useState(false);

  // مسجل الأنشطة السريع
  const [activityType, setActivityType] = useState<QuickActivityType>('call');
  const [activityNote, setActivityNote] = useState('');
  const [addingActivity, setAddingActivity] = useState(false);

  // أدوات المدير
  const [reassignDraft, setReassignDraft] = useState<string | null>(null);
  const [reassigning, setReassigning] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const externalVersion = seedLead?.updatedAt || '';
  const lead = fetchedLead ?? seedLead;
  const reassignUserId = reassignDraft ?? (lead?.assignedTo || '');
  const setReassignUserId = setReassignDraft;
  const setLead = setFetchedLead;

  const loadLead = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await leadService.getLeadById(leadId);
      if (cancelled) return;
      setLoading(false);
      if (!res.success || !res.data) {
        setError(res.error || 'تعذر تحميل تفاصيل الليد');
        return;
      }
      setFetchedLead(res.data);
      setReassignDraft(null);
    })();
    return () => {
      cancelled = true;
    };
  }, [leadId, externalVersion, reloadTick]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deleting, onClose]);

  const whatsappUrl = lead ? buildLeadWhatsAppUrl(lead.phone, lead.name) : '';
  const extraEntries = lead?.extraData ? Object.entries(lead.extraData) : [];
  const activities: LeadActivity[] = lead?.activities
    ? [...lead.activities].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )
    : [];
  const followupMeta = lead?.nextFollowupAt
    ? formatArabicFollowupDate(lead.nextFollowupAt)
    : null;

  const eligibleBrokers = brokers.filter((b) => b.role === 'user');

  const handleCopyPhone = async () => {
    if (!lead?.phone) return;
    try {
      await navigator.clipboard.writeText(lead.phone);
      setCopiedPhone(true);
      setTimeout(() => setCopiedPhone(false), 1800);
    } catch {
      // تجاهل خطأ النسخ على المتصفحات المقيدة
    }
  };

  const handleAddActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lead) return;
    const trimmed = activityNote.trim();
    if (!trimmed) {
      setError('يرجى كتابة تفاصيل النشاط قبل الإرسال');
      return;
    }

    setAddingActivity(true);
    setError(null);
    setFeedback(null);
    const res = await leadService.addLeadActivity(lead.id, activityType, trimmed);
    setAddingActivity(false);

    if (!res.success || !res.data) {
      setError(res.error || 'تعذر تسجيل النشاط');
      return;
    }

    const updatedLead: CampaignLead = {
      ...lead,
      lastContactedAt:
        activityType === 'call' || activityType === 'whatsapp'
          ? res.data.createdAt
          : lead.lastContactedAt,
      activities: [...(lead.activities || []), res.data],
    };
    setLead(updatedLead);
    setActivityNote('');
    setFeedback('تم تسجيل النشاط في سجل الليد');
    onUpdated(updatedLead);
  };

  const handleReassign = async () => {
    if (!lead) return;
    setReassigning(true);
    setError(null);
    setFeedback(null);
    const res = await leadService.updateLead(lead.id, {
      assignedTo: reassignUserId || null,
    });
    setReassigning(false);

    if (!res.success || !res.data) {
      setError(res.error || 'تعذر إعادة تعيين الوسيط');
      return;
    }

    setLead(res.data);
    setReassignDraft(null);
    setFeedback('تم تحديث الوسيط المسؤول بنجاح');
    onUpdated(res.data);
    loadLead();
  };

  const handleDelete = async () => {
    if (!lead) return;
    setDeleting(true);
    setError(null);
    const res = await leadService.deleteLead(lead.id);
    setDeleting(false);

    if (!res.success) {
      setError(res.error || 'تعذر حذف الليد');
      return;
    }

    onDeleted?.(lead.id);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lead-detail-drawer-title"
      onClick={() => !deleting && onClose()}
    >
      <aside
        className="w-full max-w-lg h-full bg-surface-container-lowest border-r border-outline-variant shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* الترويسة */}
        <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-outline-variant bg-surface-container-lowest shrink-0 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <LeadOriginBadge origin="company_lead" />
                {lead && <LeadStatusBadge status={lead.status} />}
                {lead && (
                  <LeadPlatformChip
                    platform={lead.sourcePlatform}
                    sourceLabel={lead.sourceLabel}
                  />
                )}
              </div>
              <h2
                id="lead-detail-drawer-title"
                className="text-base sm:text-lg font-black text-on-surface break-words"
              >
                {lead?.name || 'جارٍ التحميل...'}
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              disabled={deleting}
              className="min-h-[44px] min-w-[44px] rounded-xl bg-surface-container-low text-on-surface-variant hover:bg-surface-container flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              aria-label="إغلاق التفاصيل"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {lead && (
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={`tel:${lead.phone}`}
                dir="ltr"
                className="btn-tonal min-h-[44px] px-3.5 text-xs flex-1 sm:flex-none"
              >
                <Phone className="w-4 h-4 shrink-0" />
                <span className="tabular-nums">{lead.phone}</span>
              </a>

              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-2xl bg-success-container text-on-success-container hover:bg-success hover:text-on-success font-bold text-xs transition-colors flex-1 sm:flex-none"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  <span>واتساب</span>
                </a>
              )}

              <button
                type="button"
                onClick={handleCopyPhone}
                className="min-h-[44px] min-w-[44px] px-3 rounded-2xl border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-low flex items-center justify-center gap-1 text-xs font-bold cursor-pointer transition-colors"
                aria-label="نسخ رقم الهاتف"
                title="نسخ رقم الهاتف"
              >
                {copiedPhone ? (
                  <Check className="w-4 h-4 text-success" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
              </button>

              {onOpenStatusSheet && (
                <button
                  type="button"
                  onClick={() => onOpenStatusSheet(lead)}
                  className="btn-primary min-h-[44px] px-4 text-xs w-full sm:w-auto sm:mr-auto"
                >
                  تحديث الحالة
                </button>
              )}
            </div>
          )}
        </div>

        {/* المحتوى القابل للتمرير */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-xl bg-error-container text-on-error-container px-3.5 py-2.5 text-xs font-bold border border-error/30">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {feedback && (
            <div className="flex items-start gap-2 rounded-xl bg-success-container text-on-success-container px-3.5 py-2.5 text-xs font-bold border border-success/30">
              <Check className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{feedback}</span>
            </div>
          )}

          {loading && !lead ? (
            <div className="flex flex-col items-center justify-center py-16 gap-2 text-on-surface-variant">
              <Loader2 className="w-7 h-7 animate-spin text-primary" />
              <span className="text-xs font-bold">جارٍ تحميل بيانات الليد...</span>
            </div>
          ) : lead ? (
            <>
              {/* موعد المتابعة */}
              {followupMeta && (
                <div
                  className={`rounded-xl border px-3.5 py-3 flex items-center gap-2.5 text-xs font-bold ${
                    followupMeta.isOverdue
                      ? 'bg-error-container text-on-error-container border-error/40'
                      : followupMeta.isToday
                      ? 'bg-warning-container text-on-warning-container border-warning/40'
                      : 'bg-info-container text-on-info-container border-info/40'
                  }`}
                >
                  <CalendarClock className="w-4 h-4 shrink-0" />
                  <span>{followupMeta.fullBadgeText}</span>
                </div>
              )}

              {/* المكان الآخر */}
              {lead.otherLocation && (
                <div className="rounded-xl border border-accent-purple/40 bg-accent-purple-container text-on-accent-purple-container px-3.5 py-3 flex items-start gap-2 text-xs">
                  <MapPin className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <span className="font-black block">مهتم في مكان / مشروع آخر</span>
                    <span className="font-semibold break-words">{lead.otherLocation}</span>
                  </div>
                </div>
              )}

              {/* البيانات الأساسية */}
              <section className="space-y-2">
                <h3 className="text-xs font-black text-on-surface-variant">
                  بيانات الحملة والتوزيع
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="panel-section p-3 space-y-0.5">
                    <span className="text-[11px] font-bold text-on-surface-variant block">
                      الحملة
                    </span>
                    <span className="text-xs font-black text-on-surface break-words block">
                      {lead.campaignName || 'بدون اسم حملة'}
                    </span>
                  </div>

                  <div className="panel-section p-3 space-y-0.5">
                    <span className="text-[11px] font-bold text-on-surface-variant block">
                      الوسيط المسؤول
                    </span>
                    <span className="text-xs font-black text-on-surface break-words block">
                      {lead.assignedToName || 'غير موزع'}
                    </span>
                  </div>

                  {lead.email && (
                    <div className="panel-section p-3 space-y-0.5 sm:col-span-2">
                      <span className="text-[11px] font-bold text-on-surface-variant flex items-center gap-1">
                        <Mail className="w-3 h-3" />
                        البريد الإلكتروني
                      </span>
                      <span
                        dir="ltr"
                        className="text-xs font-bold text-on-surface break-all block text-right"
                      >
                        {lead.email}
                      </span>
                    </div>
                  )}

                  {lead.batchFileName && (
                    <div className="panel-section p-3 space-y-0.5 sm:col-span-2">
                      <span className="text-[11px] font-bold text-on-surface-variant flex items-center gap-1">
                        <FileSpreadsheet className="w-3 h-3" />
                        ملف الدفعة
                      </span>
                      <span className="text-xs font-bold text-on-surface break-words block">
                        {lead.batchFileName}
                      </span>
                    </div>
                  )}

                  <div className="panel-section p-3 space-y-0.5">
                    <span className="text-[11px] font-bold text-on-surface-variant block">
                      آخر تواصل
                    </span>
                    <span className="text-xs font-bold text-on-surface block">
                      {formatDateTimeAr(lead.lastContactedAt)}
                    </span>
                  </div>

                  <div className="panel-section p-3 space-y-0.5">
                    <span className="text-[11px] font-bold text-on-surface-variant block">
                      تاريخ الإضافة
                    </span>
                    <span className="text-xs font-bold text-on-surface block">
                      {formatDateTimeAr(lead.createdAt)}
                    </span>
                  </div>
                </div>
              </section>

              {/* الملاحظات */}
              {lead.notes && (
                <section className="space-y-1.5">
                  <h3 className="text-xs font-black text-on-surface-variant">الملاحظات</h3>
                  <div className="panel-section p-3.5 text-xs font-semibold text-on-surface leading-relaxed whitespace-pre-wrap break-words">
                    {lead.notes}
                  </div>
                </section>
              )}

              {/* البيانات الإضافية المحفوظة من ملف الاستيراد */}
              {extraEntries.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-xs font-black text-on-surface-variant">
                    بيانات إضافية من الملف ({extraEntries.length})
                  </h3>
                  <div className="panel-section p-3 divide-y divide-outline-variant/60">
                    {extraEntries.map(([key, value]) => (
                      <div
                        key={key}
                        className="py-2 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                      >
                        <span className="font-bold text-on-surface-variant break-words">
                          {key}
                        </span>
                        <span className="font-black text-on-surface break-words sm:text-left">
                          {value || '-'}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* تحكم المدير: إعادة إسناد وحذف */}
              {isAdmin && (
                <section className="panel-section p-3.5 space-y-3">
                  <h3 className="text-xs font-black text-on-surface flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-primary" />
                    <span>إدارة الليد (صلاحية المدير)</span>
                  </h3>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={reassignUserId}
                      onChange={(e) => setReassignUserId(e.target.value)}
                      className="input-base min-h-[44px] flex-1"
                      aria-label="اختيار الوسيط المسؤول"
                    >
                      <option value="">غير موزع</option>
                      {eligibleBrokers.map((broker) => (
                        <option key={broker.id} value={broker.id}>
                          {broker.fullName}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={handleReassign}
                      disabled={reassigning || reassignUserId === (lead.assignedTo || '')}
                      className="btn-primary min-h-[44px] px-4 text-xs shrink-0"
                    >
                      {reassigning ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <span>حفظ التعيين</span>
                      )}
                    </button>
                  </div>

                  {!confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="min-h-[40px] px-3 rounded-xl text-error hover:bg-error-container text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>حذف الليد</span>
                    </button>
                  ) : (
                    <div className="rounded-xl bg-error-container border border-error/40 p-3 space-y-2.5">
                      <p className="text-xs font-bold text-on-error-container">
                        هل تريد حذف هذا الليد من القائمة؟ لا يظهر بعد الحذف في القوائم والتقارير.
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleDelete}
                          disabled={deleting}
                          className="min-h-[40px] px-4 rounded-xl bg-error text-on-error font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          {deleting ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Trash2 className="w-4 h-4" />
                          )}
                          <span>تأكيد الحذف</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(false)}
                          disabled={deleting}
                          className="btn-tonal min-h-[40px] px-4 text-xs"
                        >
                          إلغاء
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* تسجيل نشاط سريع */}
              <section className="space-y-2.5">
                <h3 className="text-xs font-black text-on-surface-variant">
                  تسجيل نشاط سريع
                </h3>
                <form onSubmit={handleAddActivity} className="panel-section p-3.5 space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {QUICK_ACTIVITY_OPTIONS.map((opt) => {
                      const Icon = opt.icon;
                      const active = activityType === opt.type;
                      return (
                        <button
                          key={opt.type}
                          type="button"
                          onClick={() => setActivityType(opt.type)}
                          className={`min-h-[40px] px-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 border cursor-pointer transition-colors ${
                            active
                              ? 'bg-primary text-on-primary border-primary'
                              : 'bg-surface-container-lowest text-on-surface border-outline-variant hover:bg-surface-container'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <textarea
                    rows={2}
                    value={activityNote}
                    onChange={(e) => setActivityNote(e.target.value)}
                    placeholder="اكتب ملخص التواصل أو الملاحظة..."
                    className="input-base w-full resize-none"
                  />

                  <button
                    type="submit"
                    disabled={addingActivity || !activityNote.trim()}
                    className="btn-primary min-h-[44px] w-full text-xs"
                  >
                    {addingActivity ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>جارٍ التسجيل...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4" />
                        <span>إضافة إلى السجل</span>
                      </>
                    )}
                  </button>
                </form>
              </section>

              {/* سجل الأنشطة */}
              <section className="space-y-2.5 pb-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black text-on-surface-variant flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-primary" />
                    <span>سجل الأنشطة والمتابعات ({activities.length})</span>
                  </h3>
                  {loading && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                  )}
                </div>

                {activities.length === 0 ? (
                  <div className="panel-section p-5 text-center text-xs font-semibold text-on-surface-variant">
                    لا توجد أنشطة مسجلة لهذا الليد بعد.
                  </div>
                ) : (
                  <ol className="space-y-2">
                    {activities.map((activity) => {
                      const meta = ACTIVITY_TYPE_META[activity.type] ?? ACTIVITY_TYPE_META.note;
                      const Icon = meta.icon;
                      return (
                        <li
                          key={activity.id}
                          className="card-bordered rounded-xl bg-surface-container-lowest p-3 space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <span className={`badge ${meta.badgeClass}`}>
                                <Icon className="w-3 h-3 shrink-0" />
                                <span>{meta.label}</span>
                              </span>
                              {activity.actorName && (
                                <span className="text-[11px] font-bold text-on-surface-variant">
                                  {activity.actorName}
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] font-semibold text-on-surface-variant">
                              {formatDateTimeAr(activity.createdAt)}
                            </span>
                          </div>

                          {activity.type === 'status_change' &&
                            (activity.oldStatus || activity.newStatus) && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                {activity.oldStatus && (
                                  <LeadStatusBadge status={activity.oldStatus} />
                                )}
                                <ArrowLeft className="w-3.5 h-3.5 text-outline shrink-0" />
                                {activity.newStatus && (
                                  <LeadStatusBadge status={activity.newStatus} />
                                )}
                              </div>
                            )}

                          {activity.note && (
                            <p className="text-xs font-semibold text-on-surface leading-relaxed break-words">
                              {activity.note}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>
            </>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
