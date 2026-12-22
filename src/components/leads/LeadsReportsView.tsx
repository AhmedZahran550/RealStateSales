'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Download,
  RefreshCw,
  Loader2,
  AlertCircle,
  BarChart3,
  Layers,
  Users,
  TrendingUp,
  CalendarClock,
  Globe,
} from 'lucide-react';
import {
  CampaignLeadStatus,
  LEAD_PLATFORMS,
  LEAD_PLATFORM_ORDER,
  LEAD_STATUS_CONFIG,
  LEAD_STATUS_ORDER,
  LeadImportBatch,
  LeadReportData,
  UserProfile,
} from '@/lib/types';
import { leadService } from '@/services/leadService';
import { exportLeadReportToExcel } from '@/lib/excel';
import { LeadPlatformChip } from './LeadStatusBadge';

export interface LeadsReportsViewProps {
  companyId?: string;
  brokers?: UserProfile[];
  batches?: LeadImportBatch[];
  onNavigateToLeads?: (filters?: { batchId?: string; platform?: string }) => void;
}

type DatePreset = 'all' | 'today' | '7d' | '30d' | 'custom';

const PRESETS: Array<{ key: DatePreset; label: string }> = [
  { key: 'all', label: 'الكل' },
  { key: 'today', label: 'اليوم' },
  { key: '7d', label: 'آخر 7 أيام' },
  { key: '30d', label: 'آخر 30 يوماً' },
  { key: 'custom', label: 'فترة مخصصة' },
];

const FUNNEL_BAR_COLORS: Record<CampaignLeadStatus, string> = {
  not_contacted: 'bg-outline',
  contacted: 'bg-info',
  interested: 'bg-success',
  follow_up_later: 'bg-warning',
  interested_elsewhere: 'bg-accent-purple',
  no_answer: 'bg-accent-indigo',
  not_interested: 'bg-error',
};

function toDateInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function getPresetRange(preset: DatePreset): { dateFrom?: string; dateTo?: string } {
  if (preset === 'all' || preset === 'custom') return {};
  const today = new Date();
  const end = toDateInput(today);
  const start = new Date(today);
  if (preset === '7d') start.setDate(start.getDate() - 6);
  if (preset === '30d') start.setDate(start.getDate() - 29);
  return {
    dateFrom: toDateInput(start),
    dateTo: end,
  };
}

export function LeadsReportsView({
  companyId,
  brokers = [],
  batches = [],
  onNavigateToLeads,
}: LeadsReportsViewProps) {
  const eligibleBrokers = brokers.filter((b) => b.role === 'user');

  const [preset, setPreset] = useState<DatePreset>('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [platformFilter, setPlatformFilter] = useState('all');
  const [batchFilter, setBatchFilter] = useState('');
  const [assignedFilter, setAssignedFilter] = useState('all');

  const [report, setReport] = useState<LeadReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const range =
        preset === 'custom'
          ? {
              dateFrom: customFrom || undefined,
              dateTo: customTo || undefined,
            }
          : getPresetRange(preset);

      const res = await leadService.fetchReport({
        companyId,
        dateFrom: range.dateFrom,
        dateTo: range.dateTo,
        platform: platformFilter,
        batchId: batchFilter || undefined,
        assignedTo: assignedFilter,
      });
      if (cancelled) return;
      setLoading(false);

      if (!res.success || !res.data) {
        setError(res.error || 'تعذر تحميل تقارير ليدز الحملات');
        return;
      }
      setReport(res.data);
    })();
    return () => {
      cancelled = true;
    };
  }, [
    companyId,
    preset,
    customFrom,
    customTo,
    platformFilter,
    batchFilter,
    assignedFilter,
    reloadTick,
  ]);

  const maxTrendCount = useMemo(() => {
    if (!report || report.dailyTrend.length === 0) return 1;
    return Math.max(1, ...report.dailyTrend.map((d) => d.count));
  }, [report]);

  return (
    <div className="space-y-4">
      {/* شريط الفلاتر والتصدير */}
      <div className="card card-bordered p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => setPreset(p.key)}
                className={`min-h-[40px] px-3 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                  preset === p.key
                    ? 'bg-primary text-on-primary border-primary'
                    : 'bg-surface-container-low text-on-surface-variant border-outline-variant hover:bg-surface-container'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => report && exportLeadReportToExcel(report)}
              disabled={!report || report.totalLeads === 0}
              className="btn-primary min-h-[44px] px-4 text-xs"
            >
              <Download className="w-4 h-4" />
              <span>تصدير تقرير Excel</span>
            </button>
            <button
              type="button"
              onClick={loadReport}
              disabled={loading}
              className="min-h-[44px] min-w-[44px] rounded-2xl bg-surface-container text-primary hover:bg-surface-container-high flex items-center justify-center cursor-pointer transition-colors"
              aria-label="تحديث التقارير"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {preset === 'custom' && (
            <>
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                dir="ltr"
                className="input-base min-h-[42px] text-xs"
                aria-label="من تاريخ"
              />
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                dir="ltr"
                className="input-base min-h-[42px] text-xs"
                aria-label="إلى تاريخ"
              />
            </>
          )}

          <select
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value)}
            className="input-base min-h-[42px] text-xs"
            aria-label="تصفية حسب المنصة"
          >
            <option value="all">كل المنصات</option>
            {LEAD_PLATFORM_ORDER.map((p) => (
              <option key={p} value={p}>
                {LEAD_PLATFORMS[p].label}
              </option>
            ))}
          </select>

          <select
            value={batchFilter}
            onChange={(e) => setBatchFilter(e.target.value)}
            className="input-base min-h-[42px] text-xs"
            aria-label="تصفية حسب الدفعة"
          >
            <option value="">كل الدفعات والحملات</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.campaignName || b.fileName || 'دفعة بدون اسم'}
              </option>
            ))}
          </select>

          <select
            value={assignedFilter}
            onChange={(e) => setAssignedFilter(e.target.value)}
            className="input-base min-h-[42px] text-xs"
            aria-label="تصفية حسب الوسيط"
          >
            <option value="all">كل الوسطاء</option>
            <option value="unassigned">غير موزع</option>
            {eligibleBrokers.map((b) => (
              <option key={b.id} value={b.id}>
                {b.fullName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl bg-error-container text-on-error-container px-4 py-3 text-xs font-bold border border-error/30">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {loading && !report ? (
        <div className="flex flex-col items-center justify-center py-20 gap-2 text-on-surface-variant">
          <Loader2 className="w-7 h-7 animate-spin text-primary" />
          <span className="text-xs font-bold">جارٍ إعداد التقارير والتحليلات...</span>
        </div>
      ) : !report || report.totalLeads === 0 ? (
        <div className="card card-bordered empty-state px-4">
          <div className="empty-state-icon">
            <BarChart3 className="w-7 h-7" />
          </div>
          <p className="empty-state-title">لا توجد بيانات كافية لعرض التقرير</p>
          <p className="empty-state-hint">
            جرّب توسيع الفترة الزمنية أو إزالة بعض الفلاتر أو ارفع دفعة ليدز جديدة.
          </p>
        </div>
      ) : (
        <>
          {/* تنبيه المتابعات المتأخرة ومتابعات اليوم */}
          {(report.overdueFollowupsCount > 0 || report.dueTodayFollowupsCount > 0) && (
            <div className="flex flex-wrap gap-2.5">
              {report.overdueFollowupsCount > 0 && (
                <div className="rounded-xl bg-error-container text-on-error-container border border-error/30 px-3.5 py-2.5 text-xs font-bold flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 shrink-0" />
                  <span className="tabular-nums">
                    يوجد {report.overdueFollowupsCount.toLocaleString('ar-EG')} متابعة متأخرة
                  </span>
                </div>
              )}
              {report.dueTodayFollowupsCount > 0 && (
                <div className="rounded-xl bg-warning-container text-on-warning-container border border-warning/30 px-3.5 py-2.5 text-xs font-bold flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 shrink-0" />
                  <span className="tabular-nums">
                    متابعات مستحقة اليوم:{' '}
                    {report.dueTodayFollowupsCount.toLocaleString('ar-EG')}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* شريط المؤشرات الستة */}
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
            <div className="card card-bordered p-4 space-y-1">
              <span className="text-[11px] font-bold text-on-surface-variant block">
                إجمالي الليدز
              </span>
              <span className="text-2xl font-black text-on-surface tabular-nums block">
                {report.totalLeads.toLocaleString('ar-EG')}
              </span>
              <span className="text-[11px] font-semibold text-on-surface-variant block tabular-nums">
                {report.unassignedCount > 0
                  ? `${report.unassignedCount.toLocaleString('ar-EG')} غير موزع`
                  : 'الجميع موزع'}
              </span>
            </div>

            <div className="card card-bordered p-4 space-y-1">
              <span className="text-[11px] font-bold text-on-surface-variant block">
                نسبة التواصل
              </span>
              <span className="text-2xl font-black text-info tabular-nums block">
                {report.contactedRate}%
              </span>
              <span className="text-[11px] font-semibold text-on-surface-variant block tabular-nums">
                {report.contactedCount.toLocaleString('ar-EG')} تم التواصل معهم
              </span>
            </div>

            <div className="card card-bordered p-4 space-y-1">
              <span className="text-[11px] font-bold text-on-surface-variant block">
                العملاء المهتمون
              </span>
              <span className="text-2xl font-black text-success tabular-nums block">
                {report.interestedCount.toLocaleString('ar-EG')}
              </span>
              <span className="text-[11px] font-bold text-success block tabular-nums">
                نسبة الاهتمام {report.interestedRate}%
              </span>
            </div>

            <div className="card card-bordered p-4 space-y-1">
              <span className="text-[11px] font-bold text-on-surface-variant block">
                المتابعة بعد فترة
              </span>
              <span className="text-2xl font-black text-warning tabular-nums block">
                {(report.statusCounts.follow_up_later || 0).toLocaleString('ar-EG')}
              </span>
              <span className="text-[11px] font-semibold text-on-surface-variant block">
                مؤجلون للمتابعة
              </span>
            </div>

            <div className="card card-bordered p-4 space-y-1">
              <span className="text-[11px] font-bold text-on-surface-variant block">
                مهتم بمكان آخر
              </span>
              <span className="text-2xl font-black text-accent-purple tabular-nums block">
                {(report.statusCounts.interested_elsewhere || 0).toLocaleString('ar-EG')}
              </span>
              <span className="text-[11px] font-semibold text-on-surface-variant block">
                خارج نطاق المشروع
              </span>
            </div>

            <div className="card card-bordered p-4 space-y-1">
              <span className="text-[11px] font-bold text-on-surface-variant block">
                غير مهتم / لا يرد
              </span>
              <span className="text-2xl font-black text-error tabular-nums block">
                {(
                  (report.statusCounts.not_interested || 0) +
                  (report.statusCounts.no_answer || 0)
                ).toLocaleString('ar-EG')}
              </span>
              <span className="text-[11px] font-semibold text-on-surface-variant block tabular-nums">
                {(report.statusCounts.not_interested || 0).toLocaleString('ar-EG')} غير مهتم •{' '}
                {(report.statusCounts.no_answer || 0).toLocaleString('ar-EG')} لا يرد
              </span>
            </div>
          </div>

          {/* توزيع الحالات والاتجاه اليومي */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* قمع الحالات */}
            <section className="card card-bordered p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between pb-2.5 border-b border-outline-variant/60">
                <h3 className="text-sm font-black text-on-surface flex items-center gap-2">
                  <Layers className="w-4 h-4 text-primary" />
                  <span>توزيع حالات ليدز الحملات</span>
                </h3>
                <span className="text-xs font-bold text-on-surface-variant tabular-nums">
                  {report.totalLeads.toLocaleString('ar-EG')} ليد
                </span>
              </div>

              <div className="space-y-3">
                {LEAD_STATUS_ORDER.map((status) => {
                  const meta = LEAD_STATUS_CONFIG[status];
                  const count = report.statusCounts[status] || 0;
                  const pct =
                    report.totalLeads > 0
                      ? Math.round((count / report.totalLeads) * 100)
                      : 0;
                  return (
                    <div key={status} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-bold gap-2">
                        <span className="text-on-surface">{meta.label}</span>
                        <span className="text-on-surface-variant tabular-nums">
                          {count.toLocaleString('ar-EG')} ({pct}%)
                        </span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-surface-container overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${FUNNEL_BAR_COLORS[status]}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* اتجاه الرفع اليومي */}
            <section className="card card-bordered p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between pb-2.5 border-b border-outline-variant/60">
                <h3 className="text-sm font-black text-on-surface flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-primary" />
                  <span>معدل الاستيراد اليومي</span>
                </h3>
                <div className="flex items-center gap-3 text-[11px] font-bold text-on-surface-variant">
                  <span className="flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-primary" />
                    الإجمالي
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-success" />
                    مهتم
                  </span>
                </div>
              </div>

              {report.dailyTrend.length === 0 ? (
                <div className="py-12 text-center text-xs font-semibold text-on-surface-variant">
                  لا توجد حركة يومية في الفترة المحددة
                </div>
              ) : (
                <div className="overflow-x-auto pb-2">
                  <div className="flex items-end gap-2.5 min-w-max h-48 pt-6 px-1">
                    {report.dailyTrend.map((point) => {
                      const totalH = Math.max(
                        6,
                        Math.round((point.count / maxTrendCount) * 140)
                      );
                      const intH =
                        point.interested > 0
                          ? Math.max(
                              4,
                              Math.round((point.interested / maxTrendCount) * 140)
                            )
                          : 0;
                      const label = point.date.slice(5);
                      return (
                        <div
                          key={point.date}
                          className="flex flex-col items-center gap-1.5 min-w-[38px]"
                          title={`${point.date}: ${point.count} ليد، ${point.interested} مهتم`}
                        >
                          <span className="text-[10px] font-black text-on-surface tabular-nums">
                            {point.count}
                          </span>
                          <div className="flex items-end gap-0.5 h-[140px]">
                            <div
                              className="w-3.5 rounded-t-md bg-primary transition-all"
                              style={{ height: `${totalH}px` }}
                            />
                            {intH > 0 && (
                              <div
                                className="w-2.5 rounded-t-md bg-success transition-all"
                                style={{ height: `${intH}px` }}
                              />
                            )}
                          </div>
                          <span
                            dir="ltr"
                            className="text-[10px] font-bold text-on-surface-variant tabular-nums"
                          >
                            {label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* أداء المنصات */}
          <section className="card card-bordered p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-black text-on-surface flex items-center gap-2 pb-2 border-b border-outline-variant/60">
              <Globe className="w-4 h-4 text-primary" />
              <span>أداء المنصات والمصادر</span>
            </h3>

            {/* عرض البطاقات للموبايل */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 md:hidden">
              {report.byPlatform.map((row) => (
                <button
                  key={`${row.platform}:${row.platformLabel}`}
                  type="button"
                  onClick={() => onNavigateToLeads?.({ platform: row.platform })}
                  className="panel-section p-3 text-right space-y-2 w-full cursor-pointer hover:bg-surface-container transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <LeadPlatformChip
                      platform={row.platform}
                      sourceLabel={row.platformLabel}
                    />
                    <span className="text-sm font-black text-on-surface tabular-nums">
                      {row.total.toLocaleString('ar-EG')} ليد
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                    <span className="badge badge-info">تواصل {row.contactedRate}%</span>
                    <span className="badge badge-success">اهتمام {row.interestedRate}%</span>
                    <span className="badge badge-neutral">
                      انتظار {(row.statusCounts.not_contacted || 0).toLocaleString('ar-EG')}
                    </span>
                  </div>
                </button>
              ))}
            </div>

            {/* جدول لسطح المكتب والتابلت */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-surface-container-low text-on-surface-variant font-black">
                  <tr>
                    <th className="px-3 py-2.5 whitespace-nowrap">المنصة</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">الإجمالي</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">بانتظار التواصل</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">مهتم</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">نسبة التواصل</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">نسبة الاهتمام</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/60">
                  {report.byPlatform.map((row) => (
                    <tr
                      key={`${row.platform}:${row.platformLabel}`}
                      onClick={() => onNavigateToLeads?.({ platform: row.platform })}
                      className="hover:bg-surface-container-low/70 cursor-pointer transition-colors"
                    >
                      <td className="px-3 py-2.5">
                        <LeadPlatformChip
                          platform={row.platform}
                          sourceLabel={row.platformLabel}
                        />
                      </td>
                      <td className="px-3 py-2.5 font-black text-on-surface tabular-nums">
                        {row.total.toLocaleString('ar-EG')}
                      </td>
                      <td className="px-3 py-2.5 font-bold text-on-surface-variant tabular-nums">
                        {(row.statusCounts.not_contacted || 0).toLocaleString('ar-EG')}
                      </td>
                      <td className="px-3 py-2.5 font-black text-success tabular-nums">
                        {(row.statusCounts.interested || 0).toLocaleString('ar-EG')}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="badge badge-info tabular-nums">
                          {row.contactedRate}%
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="badge badge-success tabular-nums">
                          {row.interestedRate}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* أداء الوسطاء */}
          <section className="card card-bordered p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-black text-on-surface flex items-center gap-2 pb-2 border-b border-outline-variant/60">
              <Users className="w-4 h-4 text-primary" />
              <span>أداء الوسطاء وسرعة المتابعة</span>
            </h3>

            {/* بطاقات للموبايل */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 md:hidden">
              {report.byBroker.map((row) => (
                <div
                  key={row.userId || 'unassigned'}
                  className="panel-section p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-on-surface truncate">
                      {row.fullName}
                    </span>
                    <span className="text-xs font-black text-primary tabular-nums shrink-0">
                      {row.total.toLocaleString('ar-EG')} ليد
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <span
                      className={`badge ${
                        row.pending > 0 ? 'badge-warning' : 'badge-neutral'
                      }`}
                    >
                      بانتظار التواصل: {row.pending.toLocaleString('ar-EG')}
                    </span>
                    <span className="badge badge-success">
                      مهتم: {row.interested.toLocaleString('ar-EG')} ({row.interestedRate}%)
                    </span>
                    <span className="badge badge-info">تواصل: {row.contactedRate}%</span>
                    {row.overdueFollowups > 0 && (
                      <span className="badge badge-error">
                        متأخر: {row.overdueFollowups.toLocaleString('ar-EG')}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* جدول لسطح المكتب */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-surface-container-low text-on-surface-variant font-black">
                  <tr>
                    <th className="px-3 py-2.5 whitespace-nowrap">الوسيط</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">المسند</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">بانتظار التواصل</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">مهتم</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">مكان آخر</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">غير مهتم</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">نسبة التواصل</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">متابعات متأخرة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/60">
                  {report.byBroker.map((row) => (
                    <tr
                      key={row.userId || 'unassigned'}
                      className="hover:bg-surface-container-low/50 transition-colors"
                    >
                      <td className="px-3 py-2.5 font-black text-on-surface whitespace-nowrap">
                        {row.fullName}
                      </td>
                      <td className="px-3 py-2.5 font-bold text-on-surface tabular-nums">
                        {row.total.toLocaleString('ar-EG')}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`badge tabular-nums ${
                            row.pending > 0 ? 'badge-warning' : 'badge-neutral'
                          }`}
                        >
                          {row.pending.toLocaleString('ar-EG')}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-black text-success tabular-nums">
                        {row.interested.toLocaleString('ar-EG')} ({row.interestedRate}%)
                      </td>
                      <td className="px-3 py-2.5 font-bold text-on-surface-variant tabular-nums">
                        {row.interestedElsewhere.toLocaleString('ar-EG')}
                      </td>
                      <td className="px-3 py-2.5 font-bold text-on-surface-variant tabular-nums">
                        {row.notInterested.toLocaleString('ar-EG')}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="badge badge-info tabular-nums">
                          {row.contactedRate}%
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        {row.overdueFollowups > 0 ? (
                          <span className="badge badge-error tabular-nums">
                            {row.overdueFollowups.toLocaleString('ar-EG')} متأخرة
                          </span>
                        ) : (
                          <span className="badge badge-success">لا يوجد</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
