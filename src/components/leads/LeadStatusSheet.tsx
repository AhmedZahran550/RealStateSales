'use client';

import React, { useEffect, useState } from 'react';
import {
  X,
  Phone,
  MessageCircle,
  CalendarClock,
  MapPin,
  FileText,
  Loader2,
  AlertCircle,
  Check,
} from 'lucide-react';
import {
  CampaignLead,
  CampaignLeadStatus,
  LEAD_STATUS_CONFIG,
  LEAD_STATUS_ORDER,
} from '@/lib/types';
import { leadService } from '@/services/leadService';
import { buildLeadWhatsAppUrl, getFollowupPresetIso } from '@/lib/lead-utils';
import { formatArabicFollowupDate } from '@/lib/date-utils';
import { LeadOriginBadge, LeadPlatformChip } from './LeadStatusBadge';

export interface LeadStatusSheetProps {
  lead: CampaignLead | null;
  isOpen: boolean;
  onClose: () => void;
  onUpdated: (updated: CampaignLead) => void;
}

const FOLLOWUP_PRESETS: Array<{ key: '2h' | 'tomorrow' | '3days' | 'week'; label: string }> = [
  { key: '2h', label: '+ساعتين' },
  { key: 'tomorrow', label: 'غداً' },
  { key: '3days', label: '+3 أيام' },
  { key: 'week', label: 'أسبوع' },
];

function isoToLocalInput(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function localInputToIso(val: string): string | null {
  if (!val.trim()) return null;
  const date = new Date(val);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export function LeadStatusSheet({
  lead,
  isOpen,
  onClose,
  onUpdated,
}: LeadStatusSheetProps) {
  if (!isOpen || !lead) return null;

  return (
    <LeadStatusSheetBody
      key={`${lead.id}-${lead.updatedAt}`}
      lead={lead}
      onClose={onClose}
      onUpdated={onUpdated}
    />
  );
}

function LeadStatusSheetBody({
  lead,
  onClose,
  onUpdated,
}: {
  lead: CampaignLead;
  onClose: () => void;
  onUpdated: (updated: CampaignLead) => void;
}) {
  const [selectedStatus, setSelectedStatus] = useState<CampaignLeadStatus>(lead.status);
  const [followupLocal, setFollowupLocal] = useState(() => isoToLocalInput(lead.nextFollowupAt));
  const [notes, setNotes] = useState(lead.notes || '');
  const [otherLocation, setOtherLocation] = useState(lead.otherLocation || '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [submitting, onClose]);

  const statusMeta = LEAD_STATUS_CONFIG[selectedStatus];
  const whatsappUrl = buildLeadWhatsAppUrl(lead.phone, lead.name);
  const previewFollowupIso = localInputToIso(followupLocal);
  const previewFollowup = previewFollowupIso ? formatArabicFollowupDate(previewFollowupIso) : null;

  const handlePreset = (preset: '2h' | 'tomorrow' | '3days' | 'week') => {
    setFollowupLocal(isoToLocalInput(getFollowupPresetIso(preset)));
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedNotes = notes.trim();
    const trimmedOtherLocation = otherLocation.trim();
    const followupIso = localInputToIso(followupLocal);

    if (selectedStatus === 'interested') {
      if (!followupIso) {
        setError('يرجى تحديد موعد المتابعة القادمة للعميل المهتم');
        return;
      }
      if (!trimmedNotes) {
        setError('يرجى كتابة ملاحظة توضح اهتمام العميل قبل الحفظ');
        return;
      }
    }

    if (selectedStatus === 'interested_elsewhere' && !trimmedOtherLocation) {
      setError('يرجى كتابة المنطقة أو المشروع الآخر الذي يهتم به العميل');
      return;
    }

    setSubmitting(true);
    const res = await leadService.updateLead(lead.id, {
      status: selectedStatus,
      nextFollowupAt:
        selectedStatus === 'interested' || selectedStatus === 'follow_up_later'
          ? followupIso
          : selectedStatus === 'not_interested'
          ? null
          : followupIso ?? lead.nextFollowupAt ?? null,
      notes: trimmedNotes || null,
      otherLocation:
        selectedStatus === 'interested_elsewhere'
          ? trimmedOtherLocation
          : lead.otherLocation || null,
    });
    setSubmitting(false);

    if (!res.success || !res.data) {
      setError(res.error || 'تعذر تحديث حالة الليد، حاول مرة أخرى');
      return;
    }

    onUpdated(res.data);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lead-status-sheet-title"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="card w-full sm:max-w-lg max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl rounded-b-none sm:rounded-b-3xl shadow-2xl overflow-hidden border border-outline-variant"
        onClick={(e) => e.stopPropagation()}
      >
        {/* مقبض السحب للموبايل */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
          <span className="w-10 h-1 rounded-full bg-outline-variant" />
        </div>

        {/* الترويسة */}
        <div className="px-4 sm:px-5 pt-2 sm:pt-4 pb-3 border-b border-outline-variant shrink-0 space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <LeadOriginBadge origin="company_lead" />
                <LeadPlatformChip
                  platform={lead.sourcePlatform}
                  sourceLabel={lead.sourceLabel}
                />
              </div>
              <h2
                id="lead-status-sheet-title"
                className="text-base sm:text-lg font-black text-on-surface truncate"
              >
                {lead.name}
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[44px] min-w-[44px] rounded-xl bg-surface-container-low text-on-surface-variant hover:bg-surface-container flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              aria-label="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`tel:${lead.phone}`}
              dir="ltr"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-surface-container text-primary font-bold text-xs hover:bg-surface-container-high transition-colors"
            >
              <Phone className="w-3.5 h-3.5 shrink-0" />
              <span className="tabular-nums">{lead.phone}</span>
            </a>

            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-success-container text-on-success-container font-bold text-xs hover:bg-success hover:text-on-success transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                <span>واتساب</span>
              </a>
            )}
          </div>
        </div>

        {/* المحتوى القابل للتمرير */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
            {error && (
              <div className="flex items-start gap-2 rounded-xl bg-error-container text-on-error-container px-3.5 py-2.5 text-xs font-bold border border-error/30">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs font-bold text-on-surface-variant">
                اختر حالة المتابعة الجديدة
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {LEAD_STATUS_ORDER.map((status) => {
                  const meta = LEAD_STATUS_CONFIG[status];
                  const active = selectedStatus === status;
                  return (
                    <button
                      key={status}
                      type="button"
                      onClick={() => {
                        setSelectedStatus(status);
                        setError(null);
                      }}
                      aria-pressed={active}
                      className={`min-h-[44px] w-full rounded-xl border px-3 py-2.5 text-right flex items-center justify-between gap-2 transition-all cursor-pointer active:scale-[0.98] ${
                        active
                          ? `${meta.bg} ${meta.color} ${meta.border} shadow-xs`
                          : 'bg-surface-container-lowest text-on-surface border-outline-variant hover:bg-surface-container-low'
                      }`}
                    >
                      <span className="text-xs font-black leading-snug">{meta.label}</span>
                      {active ? (
                        <Check className="w-4 h-4 shrink-0" />
                      ) : (
                        <span className="w-2 h-2 rounded-full bg-outline-variant shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-on-surface-variant font-semibold pt-0.5">
                {statusMeta.description}
              </p>
            </div>

            {/* حقول مشروطة حسب الحالة */}
            {(selectedStatus === 'interested' || selectedStatus === 'follow_up_later') && (
              <div className="panel-section p-3.5 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-black text-on-surface">
                  <CalendarClock className="w-4 h-4 text-primary shrink-0" />
                  <span>
                    موعد المتابعة القادمة{' '}
                    {selectedStatus === 'interested' ? (
                      <span className="text-error">*</span>
                    ) : (
                      <span className="text-on-surface-variant font-semibold">(اختياري)</span>
                    )}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {FOLLOWUP_PRESETS.map((preset) => (
                    <button
                      key={preset.key}
                      type="button"
                      onClick={() => handlePreset(preset.key)}
                      className="min-h-[36px] px-3 rounded-lg bg-surface-container text-primary text-xs font-bold hover:bg-surface-container-high cursor-pointer transition-colors"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <input
                  type="datetime-local"
                  value={followupLocal}
                  onChange={(e) => {
                    setFollowupLocal(e.target.value);
                    setError(null);
                  }}
                  dir="ltr"
                  className="input-base w-full min-h-[44px]"
                  required={selectedStatus === 'interested'}
                />

                {previewFollowup && (
                  <p className="text-xs font-bold text-on-surface-variant">
                    {previewFollowup.fullBadgeText}
                  </p>
                )}
              </div>
            )}

            {selectedStatus === 'interested_elsewhere' && (
              <div className="panel-section p-3.5 space-y-2">
                <label
                  htmlFor="lead-other-location"
                  className="flex items-center gap-1.5 text-xs font-black text-on-surface"
                >
                  <MapPin className="w-4 h-4 text-primary shrink-0" />
                  <span>
                    المكان أو المشروع الآخر <span className="text-error">*</span>
                  </span>
                </label>
                <input
                  id="lead-other-location"
                  type="text"
                  value={otherLocation}
                  onChange={(e) => {
                    setOtherLocation(e.target.value);
                    setError(null);
                  }}
                  placeholder="مثال: التجمع الخامس، العاصمة الإدارية، الساحل الشمالي"
                  className="input-base w-full min-h-[44px]"
                  required
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="lead-status-notes"
                className="flex items-center gap-1.5 text-xs font-black text-on-surface"
              >
                <FileText className="w-4 h-4 text-primary shrink-0" />
                <span>
                  {selectedStatus === 'not_interested'
                    ? 'سبب عدم الاهتمام (اختياري)'
                    : 'ملاحظات المتابعة'}
                  {selectedStatus === 'interested' ? (
                    <span className="text-error mr-1">*</span>
                  ) : selectedStatus !== 'not_interested' ? (
                    <span className="text-on-surface-variant font-semibold mr-1">(اختياري)</span>
                  ) : null}
                </span>
              </label>
              <textarea
                id="lead-status-notes"
                rows={3}
                value={notes}
                onChange={(e) => {
                  setNotes(e.target.value);
                  setError(null);
                }}
                placeholder={
                  selectedStatus === 'interested'
                    ? 'مثال: يرغب في شقة 180م دور متكرر، ميزانية 4 مليون...'
                    : selectedStatus === 'not_interested'
                    ? 'مثال: اشترى بالفعل أو الميزانية غير مناسبة...'
                    : 'أضف تفاصيل المكالمة أو تفضيلات العميل...'
                }
                className="input-base w-full resize-none"
                required={selectedStatus === 'interested'}
              />
            </div>
          </div>

          {/* أزرار الحفظ والإلغاء */}
          <div className="px-4 sm:px-5 pt-3 pb-safe sm:pb-4 border-t border-outline-variant bg-surface-container-lowest flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="btn-tonal min-h-[44px] px-4 shrink-0"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="btn-primary min-h-[44px] px-5 flex-1"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جارٍ الحفظ...</span>
                </>
              ) : (
                <span>حفظ الحالة الجديدة</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
