'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  FileSpreadsheet,
  Loader2,
  AlertCircle,
  Trash2,
  ArrowLeft,
  RefreshCw,
  Layers,
  Users,
  CalendarDays,
} from 'lucide-react';
import {
  LEAD_STATUS_CONFIG,
  LEAD_STATUS_ORDER,
  LeadImportBatch,
  CampaignLeadStatus,
} from '@/lib/types';
import { leadService } from '@/services/leadService';
import { LeadPlatformChip } from './LeadStatusBadge';

export interface LeadBatchesViewProps {
  companyId?: string;
  onSelectBatch: (batchId: string) => void;
  onBatchDeleted?: (batchId: string) => void;
  refreshSignal?: number;
}

const STATUS_BAR_COLORS: Record<CampaignLeadStatus, string> = {
  not_contacted: 'bg-outline',
  contacted: 'bg-info',
  interested: 'bg-success',
  follow_up_later: 'bg-warning',
  interested_elsewhere: 'bg-accent-purple',
  no_answer: 'bg-accent-indigo',
  not_interested: 'bg-error',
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

export function LeadBatchesView({
  companyId,
  onSelectBatch,
  onBatchDeleted,
  refreshSignal = 0,
}: LeadBatchesViewProps) {
  const [batches, setBatches] = useState<LeadImportBatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteBatch, setConfirmDeleteBatch] = useState<LeadImportBatch | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadBatches = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await leadService.fetchBatches(companyId);
      if (cancelled) return;
      setLoading(false);
      if (!res.success || !res.data) {
        setError(res.error || 'تعذر تحميل سجل الدفعات');
        return;
      }
      setBatches(res.data);
    })();
    return () => {
      cancelled = true;
    };
  }, [companyId, refreshSignal, reloadTick]);

  const handleConfirmDelete = async () => {
    if (!confirmDeleteBatch) return;
    setDeletingId(confirmDeleteBatch.id);
    setError(null);
    const res = await leadService.deleteBatch(confirmDeleteBatch.id);
    setDeletingId(null);

    if (!res.success) {
      setError(res.error || 'تعذر حذف الدفعة');
      return;
    }

    const deletedId = confirmDeleteBatch.id;
    setBatches((prev) => prev.filter((b) => b.id !== deletedId));
    setConfirmDeleteBatch(null);
    onBatchDeleted?.(deletedId);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-black text-on-surface flex items-center gap-2">
            <Layers className="w-4 h-4 text-primary" />
            <span>سجل دفعات الاستيراد</span>
          </h2>
          <p className="text-xs font-semibold text-on-surface-variant mt-0.5">
            مراجعة جميع ملفات الحملات المرفوعة وتوزيع الحالات الحالي لكل دفعة
          </p>
        </div>
        <button
          type="button"
          onClick={loadBatches}
          disabled={loading}
          className="btn-tonal min-h-[44px] px-4 text-xs"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>تحديث</span>
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl bg-error-container text-on-error-container px-4 py-3 text-xs font-bold border border-error/30">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex flex-col items-center justify-center py-16 gap-2 text-on-surface-variant">
          <Loader2 className="w-7 h-7 animate-spin text-primary" />
          <span className="text-xs font-bold">جارٍ تحميل سجل الدفعات...</span>
        </div>
      ) : batches.length === 0 ? (
        <div className="card card-bordered empty-state px-4">
          <div className="empty-state-icon">
            <FileSpreadsheet className="w-7 h-7" />
          </div>
          <p className="empty-state-title">لا توجد دفعات رفع حتى الآن</p>
          <p className="empty-state-hint">
            عند رفع أول ملف ليدز حملة سيظهر هنا مع ملخص التوزيع وحالات التواصل.
          </p>
        </div>
      ) : (
        <div className="grid gap-3">
          {batches.map((batch) => {
            const counts = batch.statusCounts;
            const totalActive = batch.activeLeadsCount ?? batch.importedCount;
            const barTotal = counts
              ? LEAD_STATUS_ORDER.reduce((sum, s) => sum + (counts[s] || 0), 0)
              : 0;

            return (
              <article
                key={batch.id}
                className="card card-bordered p-4 sm:p-5 space-y-3.5"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <LeadPlatformChip
                        platform={batch.sourcePlatform}
                        sourceLabel={batch.sourceLabel}
                      />
                      <span className="chip">
                        <CalendarDays className="w-3.5 h-3.5 text-primary shrink-0" />
                        <span>{formatDateTimeAr(batch.createdAt)}</span>
                      </span>
                      {batch.uploadedByName && (
                        <span className="badge badge-neutral">
                          <Users className="w-3 h-3 shrink-0" />
                          <span>{batch.uploadedByName}</span>
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm sm:text-base font-black text-on-surface break-words">
                      {batch.campaignName || batch.fileName || 'دفعة بدون اسم'}
                    </h3>

                    {batch.campaignName && batch.fileName && (
                      <p className="text-xs font-semibold text-on-surface-variant flex items-center gap-1 break-all">
                        <FileSpreadsheet className="w-3.5 h-3.5 shrink-0 text-outline" />
                        <span>{batch.fileName}</span>
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelectBatch(batch.id)}
                      className="btn-primary min-h-[44px] px-4 text-xs flex-1 sm:flex-none"
                    >
                      <span>عرض ليدز الدفعة</span>
                      <ArrowLeft className="w-4 h-4 shrink-0" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setConfirmDeleteBatch(batch)}
                      className="min-h-[44px] min-w-[44px] rounded-2xl border border-outline-variant text-error hover:bg-error-container flex items-center justify-center cursor-pointer transition-colors"
                      aria-label="حذف الدفعة"
                      title="حذف الدفعة"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* عدادات الدفعة */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="panel-section p-2.5">
                    <span className="text-[11px] font-bold text-on-surface-variant block">
                      المستورد
                    </span>
                    <span className="text-sm font-black text-on-surface tabular-nums">
                      {batch.importedCount.toLocaleString('ar-EG')}
                    </span>
                  </div>
                  <div className="panel-section p-2.5">
                    <span className="text-[11px] font-bold text-on-surface-variant block">
                      النشط حالياً
                    </span>
                    <span className="text-sm font-black text-primary tabular-nums">
                      {totalActive.toLocaleString('ar-EG')}
                    </span>
                  </div>
                  <div className="panel-section p-2.5">
                    <span className="text-[11px] font-bold text-on-surface-variant block">
                      مكرر تم تخطيه
                    </span>
                    <span className="text-sm font-black text-on-surface-variant tabular-nums">
                      {batch.skippedDuplicatesCount.toLocaleString('ar-EG')}
                    </span>
                  </div>
                  <div className="panel-section p-2.5">
                    <span className="text-[11px] font-bold text-on-surface-variant block">
                      صفوف غير صالحة
                    </span>
                    <span className="text-sm font-black text-on-surface-variant tabular-nums">
                      {batch.skippedInvalidCount.toLocaleString('ar-EG')}
                    </span>
                  </div>
                </div>

                {/* شريط تقدم الحالات المكدس */}
                {counts && barTotal > 0 && (
                  <div className="space-y-2">
                    <div
                      className="w-full h-2.5 rounded-full bg-surface-container overflow-hidden flex"
                      role="img"
                      aria-label="توزيع حالات الدفعة"
                    >
                      {LEAD_STATUS_ORDER.map((status) => {
                        const val = counts[status] || 0;
                        if (val <= 0) return null;
                        const pct = (val / barTotal) * 100;
                        return (
                          <div
                            key={status}
                            className={`h-full ${STATUS_BAR_COLORS[status]}`}
                            style={{ width: `${pct}%` }}
                            title={`${LEAD_STATUS_CONFIG[status].label}: ${val}`}
                          />
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {LEAD_STATUS_ORDER.map((status) => {
                        const val = counts[status] || 0;
                        if (val <= 0) return null;
                        return (
                          <span
                            key={status}
                            className={`badge ${LEAD_STATUS_CONFIG[status].badgeClass}`}
                          >
                            <span>{LEAD_STATUS_CONFIG[status].label}:</span>
                            <span className="tabular-nums">
                              {val.toLocaleString('ar-EG')}
                            </span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* تأكيد حذف الدفعة */}
      {confirmDeleteBatch && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !deletingId && setConfirmDeleteBatch(null)}
        >
          <div
            className="card card-bordered w-full max-w-md p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-error-container text-on-error-container flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <h3 className="text-base font-black text-on-surface">
                  حذف دفعة الاستيراد
                </h3>
                <p className="text-xs font-semibold text-on-surface-variant leading-relaxed">
                  سيتم حذف الدفعة{' '}
                  <span className="font-black text-on-surface">
                    {confirmDeleteBatch.campaignName || confirmDeleteBatch.fileName}
                  </span>{' '}
                  وكافة ليداتها المرتبطة ({confirmDeleteBatch.activeLeadsCount ?? confirmDeleteBatch.importedCount} ليد) من القوائم والتقارير.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => setConfirmDeleteBatch(null)}
                disabled={Boolean(deletingId)}
                className="btn-tonal min-h-[44px] px-4 text-xs"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={Boolean(deletingId)}
                className="min-h-[44px] px-5 rounded-2xl bg-error text-on-error font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {deletingId ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" />
                )}
                <span>تأكيد الحذف</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
