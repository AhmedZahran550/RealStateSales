'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  Search,
  X,
  Phone,
  MessageCircle,
  CalendarClock,
  MapPin,
  Download,
  RefreshCw,
  Loader2,
  AlertCircle,
  LayoutGrid,
  Table2,
  SlidersHorizontal,
  ChevronRight,
  ChevronLeft,
  Shuffle,
  UserCheck,
  SearchX,
  Eye,
  Database,
} from 'lucide-react';
import {
  CampaignLead,
  CampaignLeadStatus,
  LEAD_PLATFORMS,
  LEAD_PLATFORM_ORDER,
  LEAD_STATUS_CONFIG,
  LEAD_STATUS_ORDER,
  LeadImportBatch,
  LeadStatusCounts,
  UserProfile,
} from '@/lib/types';
import {
  LeadFollowupFilter,
  LeadSortOption,
  leadService,
} from '@/services/leadService';
import {
  buildLeadWhatsAppUrl,
  createEmptyLeadStatusCounts,
} from '@/lib/lead-utils';
import { formatArabicFollowupDate } from '@/lib/date-utils';
import { exportLeadsToExcel } from '@/lib/excel';
import {
  LeadOriginBadge,
  LeadPlatformChip,
  LeadStatusBadge,
} from './LeadStatusBadge';

export interface LeadsListViewProps {
  mode: 'admin' | 'broker';
  companyId?: string;
  brokers?: UserProfile[];
  batches?: LeadImportBatch[];
  initialBatchId?: string;
  initialPlatform?: string;
  onBatchFilterChange?: (batchId: string) => void;
  onOpenLeadDetail: (lead: CampaignLead) => void;
  onOpenStatusSheet: (lead: CampaignLead) => void;
  refreshSignal?: number;
  onCountsChange?: (counts: LeadStatusCounts, total: number) => void;
}

export function LeadsListView({
  mode,
  companyId,
  brokers = [],
  batches = [],
  initialBatchId = '',
  initialPlatform = 'all',
  onBatchFilterChange,
  onOpenLeadDetail,
  onOpenStatusSheet,
  refreshSignal = 0,
  onCountsChange,
}: LeadsListViewProps) {
  const isAdmin = mode === 'admin';
  const eligibleBrokers = brokers.filter((b) => b.role === 'user');

  // الفلاتر
  const [statusFilter, setStatusFilter] = useState<CampaignLeadStatus | 'all'>('all');
  const [platformFilter, setPlatformFilter] = useState<string>(initialPlatform || 'all');
  const [batchFilter, setBatchFilter] = useState<string>(initialBatchId || '');
  const [assignedFilter, setAssignedFilter] = useState<string>('all');
  const [followupFilter, setFollowupFilter] = useState<LeadFollowupFilter>('all');
  const [sortOption, setSortOption] = useState<LeadSortOption>('newest');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [page, setPage] = useState(1);

  // البيانات
  const [leads, setLeads] = useState<CampaignLead[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [statusCounts, setStatusCounts] = useState<LeadStatusCounts>(
    createEmptyLeadStatusCounts()
  );
  const [loading, setLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // التحديد الجماعي للمدير (مرتبط بنطاق الصفحة والفلاتر الحالية)
  const selectionScope = `${companyId || ''}|${page}|${statusFilter}|${batchFilter}`;
  const [selectionState, setSelectionState] = useState<{
    scope: string;
    ids: Set<string>;
  }>({ scope: selectionScope, ids: new Set() });
  const selectedIds =
    selectionState.scope === selectionScope ? selectionState.ids : new Set<string>();
  const setSelectedIds = (
    updater: Set<string> | ((prev: Set<string>) => Set<string>)
  ) => {
    setSelectionState((prev) => {
      const base = prev.scope === selectionScope ? prev.ids : new Set<string>();
      const next = typeof updater === 'function' ? updater(base) : updater;
      return { scope: selectionScope, ids: next };
    });
  };
  const [bulkTargetUserId, setBulkTargetUserId] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);

  // تأخير البحث
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadLeads = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await leadService.fetchLeads({
        companyId: isAdmin ? companyId : undefined,
        status: statusFilter,
        platform: platformFilter,
        batchId: batchFilter || undefined,
        assignedTo: isAdmin ? assignedFilter : undefined,
        followup: followupFilter,
        search: debouncedSearch || undefined,
        sort: sortOption,
        page,
        limit: 20,
      });
      if (cancelled) return;
      setLoading(false);

      if (!res.success || !res.data) {
        setError(res.error || 'تعذر تحميل قائمة الليدز');
        return;
      }

      setLeads(res.data.leads);
      setTotal(res.data.total);
      setTotalPages(Math.max(1, res.data.totalPages));
      setStatusCounts(res.data.statusCounts);

      const overallTotal = LEAD_STATUS_ORDER.reduce(
        (sum, s) => sum + (res.data?.statusCounts[s] || 0),
        0
      );
      onCountsChange?.(res.data.statusCounts, overallTotal);
    })();
    return () => {
      cancelled = true;
    };
  }, [
    isAdmin,
    companyId,
    statusFilter,
    platformFilter,
    batchFilter,
    assignedFilter,
    followupFilter,
    debouncedSearch,
    sortOption,
    page,
    onCountsChange,
    refreshSignal,
    reloadTick,
  ]);

  const allCountsTotal = LEAD_STATUS_ORDER.reduce(
    (sum, s) => sum + (statusCounts[s] || 0),
    0
  );

  const hasActiveFilters =
    statusFilter !== 'all' ||
    platformFilter !== 'all' ||
    Boolean(batchFilter) ||
    (isAdmin && assignedFilter !== 'all') ||
    followupFilter !== 'all' ||
    Boolean(debouncedSearch);

  const handleClearFilters = () => {
    setStatusFilter('all');
    setPlatformFilter('all');
    setBatchFilter('');
    onBatchFilterChange?.('');
    setAssignedFilter('all');
    setFollowupFilter('all');
    setSearchInput('');
    setDebouncedSearch('');
    setSortOption('newest');
    setPage(1);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllOnPage = () => {
    if (leads.length === 0) return;
    const allSelected = leads.every((l) => selectedIds.has(l.id));
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(leads.map((l) => l.id)));
    }
  };

  const handleBulkReassignSingle = async () => {
    if (!bulkTargetUserId || selectedIds.size === 0) return;
    setBulkBusy(true);
    setError(null);
    setFeedback(null);
    const res = await leadService.bulkReassign({
      companyId,
      leadIds: Array.from(selectedIds),
      mode: 'single',
      targetUserId: bulkTargetUserId,
    });
    setBulkBusy(false);

    if (!res.success || !res.data) {
      setError(res.error || 'تعذر إعادة التعيين الجماعي');
      return;
    }

    setFeedback(`تم إعادة إسناد ${res.data.updatedCount.toLocaleString('ar-EG')} ليد بنجاح`);
    setSelectedIds(new Set());
    setBulkTargetUserId('');
    loadLeads();
  };

  const handleBulkRedistribute = async () => {
    if (selectedIds.size === 0) return;
    setBulkBusy(true);
    setError(null);
    setFeedback(null);
    const res = await leadService.bulkReassign({
      companyId,
      leadIds: Array.from(selectedIds),
      mode: 'random_equal',
    });
    setBulkBusy(false);

    if (!res.success || !res.data) {
      setError(res.error || 'تعذر التوزيع العشوائي الجماعي');
      return;
    }

    setFeedback(
      `تم إعادة توزيع ${res.data.updatedCount.toLocaleString('ar-EG')} ليد عشوائياً وبالتساوي على الوسطاء`
    );
    setSelectedIds(new Set());
    loadLeads();
  };

  const handleExportExcel = () => {
    const target =
      selectedIds.size > 0 ? leads.filter((l) => selectedIds.has(l.id)) : leads;
    if (target.length === 0) return;
    exportLeadsToExcel(target);
  };

  const renderFollowupBadge = (lead: CampaignLead) => {
    if (!lead.nextFollowupAt) return null;
    const f = formatArabicFollowupDate(lead.nextFollowupAt);
    const cls = f.isOverdue
      ? 'badge-error'
      : f.isToday
      ? 'badge-warning'
      : 'badge-info';
    return (
      <span className={`badge ${cls} max-w-full`}>
        <CalendarClock className="w-3 h-3 shrink-0" />
        <span className="truncate">{f.fullBadgeText}</span>
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* شريط حالات المتابعة مع العدادات الحية */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1">
        <button
          type="button"
          onClick={() => {
            setStatusFilter('all');
            setPage(1);
          }}
          className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-2 shrink-0 border cursor-pointer transition-colors ${
            statusFilter === 'all'
              ? 'bg-primary text-on-primary border-primary'
              : 'bg-surface-container-lowest text-on-surface border-outline-variant hover:bg-surface-container-low'
          }`}
        >
          <span>الكل</span>
          <span
            className={`px-1.5 py-0.5 rounded-md text-[11px] tabular-nums ${
              statusFilter === 'all'
                ? 'bg-surface-container-lowest text-primary'
                : 'bg-surface-container text-on-surface-variant'
            }`}
          >
            {allCountsTotal.toLocaleString('ar-EG')}
          </span>
        </button>

        {LEAD_STATUS_ORDER.map((status) => {
          const meta = LEAD_STATUS_CONFIG[status];
          const active = statusFilter === status;
          const count = statusCounts[status] || 0;
          return (
            <button
              key={status}
              type="button"
              onClick={() => {
                setStatusFilter(status);
                setPage(1);
              }}
              className={`min-h-[40px] px-3 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-2 shrink-0 border cursor-pointer transition-colors ${
                active
                  ? `${meta.bg} ${meta.color} ${meta.border} shadow-xs`
                  : 'bg-surface-container-lowest text-on-surface border-outline-variant hover:bg-surface-container-low'
              }`}
            >
              <span>{meta.label}</span>
              <span className="px-1.5 py-0.5 rounded-md bg-surface-container-lowest text-on-surface text-[11px] border border-outline-variant/60 tabular-nums">
                {count.toLocaleString('ar-EG')}
              </span>
            </button>
          );
        })}
      </div>

      {/* شريط البحث والفلاتر */}
      <div className="card card-bordered p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search
              className="w-4 h-4 text-outline absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="ابحث بالاسم أو رقم الهاتف أو الحملة..."
              className="input-base w-full min-h-[44px] pr-10 pl-9"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-on-surface-variant hover:bg-surface-container absolute left-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
                aria-label="مسح البحث"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors sm:hidden ${
              showFilters
                ? 'bg-primary text-on-primary border-primary'
                : 'bg-surface-container-low text-on-surface border-outline-variant'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>الفلاتر</span>
          </button>

          <div className="flex items-center gap-1.5">
            {isAdmin && (
              <button
                type="button"
                onClick={handleExportExcel}
                disabled={leads.length === 0}
                className="btn-tonal min-h-[44px] px-3.5 text-xs disabled:opacity-50"
                title="تصدير الليدز المعروضة أو المحددة إلى Excel"
              >
                <Download className="w-4 h-4" />
                <span className="hidden sm:inline">تصدير Excel</span>
              </button>
            )}

            <button
              type="button"
              onClick={loadLeads}
              disabled={loading}
              className="min-h-[44px] min-w-[44px] rounded-2xl bg-surface-container text-primary hover:bg-surface-container-high flex items-center justify-center cursor-pointer transition-colors"
              aria-label="تحديث القائمة"
              title="تحديث"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>

            <div className="hidden lg:flex items-center rounded-xl border border-outline-variant bg-surface-container-low p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                  viewMode === 'cards'
                    ? 'bg-surface-container-lowest text-primary shadow-xs'
                    : 'text-on-surface-variant'
                }`}
                aria-label="عرض بطاقات"
                title="بطاقات"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                  viewMode === 'table'
                    ? 'bg-surface-container-lowest text-primary shadow-xs'
                    : 'text-on-surface-variant'
                }`}
                aria-label="عرض جدول"
                title="جدول"
              >
                <Table2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* الفلاتر المتقدمة */}
        <div
          className={`${
            showFilters ? 'grid' : 'hidden sm:grid'
          } grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5`}
        >
          <select
            value={platformFilter}
            onChange={(e) => {
              setPlatformFilter(e.target.value);
              setPage(1);
            }}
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
            onChange={(e) => {
              setBatchFilter(e.target.value);
              onBatchFilterChange?.(e.target.value);
              setPage(1);
            }}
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

          {isAdmin && (
            <select
              value={assignedFilter}
              onChange={(e) => {
                setAssignedFilter(e.target.value);
                setPage(1);
              }}
              className="input-base min-h-[42px] text-xs"
              aria-label="تصفية حسب الوسيط"
            >
              <option value="all">كل الوسطاء</option>
              <option value="unassigned">غير موزع فقط</option>
              {eligibleBrokers.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.fullName}
                </option>
              ))}
            </select>
          )}

          <select
            value={followupFilter}
            onChange={(e) => {
              setFollowupFilter(e.target.value as LeadFollowupFilter);
              setPage(1);
            }}
            className="input-base min-h-[42px] text-xs"
            aria-label="تصفية حسب موعد المتابعة"
          >
            <option value="all">كل مواعيد المتابعة</option>
            <option value="overdue">متابعات متأخرة</option>
            <option value="today">متابعات اليوم</option>
            <option value="upcoming">متابعات قادمة</option>
            <option value="none">بدون موعد متابعة</option>
          </select>

          <select
            value={sortOption}
            onChange={(e) => {
              setSortOption(e.target.value as LeadSortOption);
              setPage(1);
            }}
            className="input-base min-h-[42px] text-xs"
            aria-label="الترتيب"
          >
            <option value="newest">الأحدث أولاً</option>
            <option value="oldest">الأقدم أولاً</option>
            <option value="followup_asc">الأقرب متابعة</option>
            <option value="status">حسب الحالة</option>
            <option value="platform">حسب المنصة</option>
          </select>
        </div>

        {/* سطر معلومات سريع + مسح الفلاتر + تحديد الكل */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            {isAdmin && leads.length > 0 && (
              <label className="inline-flex items-center gap-2 font-bold text-on-surface cursor-pointer min-h-[32px]">
                <input
                  type="checkbox"
                  checked={leads.every((l) => selectedIds.has(l.id))}
                  onChange={toggleSelectAllOnPage}
                  className="w-4 h-4 cursor-pointer"
                />
                <span>تحديد الصفحة ({leads.length})</span>
              </label>
            )}
            <span className="font-bold text-on-surface-variant tabular-nums">
              عرض {leads.length.toLocaleString('ar-EG')} من{' '}
              {total.toLocaleString('ar-EG')} ليد
            </span>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="text-xs font-bold text-primary hover:underline cursor-pointer"
            >
              مسح جميع الفلاتر
            </button>
          )}
        </div>
      </div>

      {/* شريط الإجراءات الجماعية للمدير */}
      {isAdmin && selectedIds.size > 0 && (
        <div className="rounded-2xl bg-inverse-surface text-inverse-on-surface p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-md">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs sm:text-sm font-black tabular-nums">
              تم تحديد {selectedIds.size.toLocaleString('ar-EG')} ليد
            </span>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="text-xs font-bold text-inverse-primary hover:underline cursor-pointer"
            >
              إلغاء التحديد
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={bulkTargetUserId}
              onChange={(e) => setBulkTargetUserId(e.target.value)}
              className="input-base min-h-[42px] text-xs flex-1 sm:flex-none sm:min-w-[180px]"
              aria-label="اختيار وسيط للإسناد الجماعي"
            >
              <option value="">إسناد لوسيط محدد...</option>
              {eligibleBrokers.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.fullName}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleBulkReassignSingle}
              disabled={bulkBusy || !bulkTargetUserId}
              className="btn-primary min-h-[42px] px-3.5 text-xs"
            >
              {bulkBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <UserCheck className="w-4 h-4" />
              )}
              <span>نقل</span>
            </button>

            <button
              type="button"
              onClick={handleBulkRedistribute}
              disabled={bulkBusy || eligibleBrokers.length === 0}
              className="btn-tonal min-h-[42px] px-3.5 text-xs"
            >
              <Shuffle className="w-4 h-4" />
              <span>إعادة توزيع عشوائي</span>
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              className="btn-tonal min-h-[42px] px-3.5 text-xs"
            >
              <Download className="w-4 h-4" />
              <span>تصدير المحدد</span>
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-xl bg-error-container text-on-error-container px-4 py-3 text-xs font-bold border border-error/30">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div className="flex items-center justify-between gap-2 rounded-xl bg-success-container text-on-success-container px-4 py-3 text-xs font-bold border border-success/30">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 cursor-pointer"
            aria-label="إخفاء"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* المحتوى */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-16 gap-2 text-on-surface-variant">
          <Loader2 className="w-7 h-7 animate-spin text-primary" />
          <span className="text-xs font-bold">جارٍ تحميل الليدز...</span>
        </div>
      ) : leads.length === 0 ? (
        <div className="card card-bordered empty-state px-4">
          <div className="empty-state-icon">
            <SearchX className="w-7 h-7" />
          </div>
          <p className="empty-state-title">لا توجد ليدز مطابقة</p>
          <p className="empty-state-hint">
            {hasActiveFilters
              ? 'جرّب تعديل البحث أو مسح الفلاتر لعرض نتائج أكثر.'
              : isAdmin
              ? 'ابدأ برفع ملف حملة جديد من تبويب «الرفع والتوزيع».'
              : 'لم يتم إسناد أي ليدز حملات لك حالياً.'}
          </p>
          {hasActiveFilters && (
            <div className="pt-4">
              <button
                type="button"
                onClick={handleClearFilters}
                className="btn-tonal min-h-[44px] px-5 text-xs"
              >
                مسح الفلاتر
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* جدول سطح المكتب */}
          {viewMode === 'table' && (
            <div className="hidden lg:block card card-bordered overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-surface-container-low text-on-surface-variant font-black border-b border-outline-variant">
                    <tr>
                      {isAdmin && <th className="px-3 py-3 w-10"></th>}
                      <th className="px-3 py-3 whitespace-nowrap">العميل</th>
                      <th className="px-3 py-3 whitespace-nowrap">المنصة / الحملة</th>
                      <th className="px-3 py-3 whitespace-nowrap">الحالة</th>
                      {isAdmin && <th className="px-3 py-3 whitespace-nowrap">الوسيط</th>}
                      <th className="px-3 py-3 whitespace-nowrap">المتابعة القادمة</th>
                      <th className="px-3 py-3 whitespace-nowrap">الإجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/60">
                    {leads.map((lead) => {
                      const waUrl = buildLeadWhatsAppUrl(lead.phone, lead.name);
                      const extraCount = Object.keys(lead.extraData || {}).length;
                      return (
                        <tr
                          key={lead.id}
                          className="hover:bg-surface-container-low/50 transition-colors"
                        >
                          {isAdmin && (
                            <td className="px-3 py-3">
                              <input
                                type="checkbox"
                                checked={selectedIds.has(lead.id)}
                                onChange={() => toggleSelect(lead.id)}
                                className="w-4 h-4 cursor-pointer"
                                aria-label={`تحديد ${lead.name}`}
                              />
                            </td>
                          )}
                          <td className="px-3 py-3">
                            <button
                              type="button"
                              onClick={() => onOpenLeadDetail(lead)}
                              className="font-black text-on-surface hover:text-primary text-right block cursor-pointer"
                            >
                              {lead.name}
                            </button>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span dir="ltr" className="font-bold text-on-surface-variant tabular-nums">
                                {lead.phone}
                              </span>
                              <LeadOriginBadge origin="company_lead" />
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex flex-col items-start gap-1">
                              <LeadPlatformChip
                                platform={lead.sourcePlatform}
                                sourceLabel={lead.sourceLabel}
                              />
                              {lead.campaignName && (
                                <span className="text-[11px] font-semibold text-on-surface-variant truncate max-w-[180px]">
                                  {lead.campaignName}
                                </span>
                              )}
                              {extraCount > 0 && (
                                <span className="text-[10px] font-bold text-info">
                                  +{extraCount} بيانات إضافية
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <button
                              type="button"
                              onClick={() => onOpenStatusSheet(lead)}
                              className="cursor-pointer hover:opacity-85 transition-opacity text-right"
                              title="اضغط لتغيير الحالة"
                            >
                              <LeadStatusBadge status={lead.status} />
                            </button>
                            {lead.otherLocation && (
                              <span className="block text-[11px] font-bold text-on-accent-purple-container mt-1 truncate max-w-[160px]">
                                <MapPin className="w-3 h-3 inline ml-0.5" />
                                {lead.otherLocation}
                              </span>
                            )}
                          </td>
                          {isAdmin && (
                            <td className="px-3 py-3 whitespace-nowrap">
                              {lead.assignedToName ? (
                                <span className="font-bold text-on-surface">
                                  {lead.assignedToName}
                                </span>
                              ) : (
                                <span className="badge badge-warning">غير موزع</span>
                              )}
                            </td>
                          )}
                          <td className="px-3 py-3">
                            {renderFollowupBadge(lead) || (
                              <span className="text-on-surface-variant font-semibold">-</span>
                            )}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <a
                                href={`tel:${lead.phone}`}
                                className="min-h-[38px] min-w-[38px] rounded-xl bg-surface-container text-primary hover:bg-surface-container-high flex items-center justify-center"
                                aria-label="اتصال"
                                title="اتصال"
                              >
                                <Phone className="w-4 h-4" />
                              </a>
                              {waUrl && (
                                <a
                                  href={waUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="min-h-[38px] min-w-[38px] rounded-xl bg-success-container text-on-success-container hover:bg-success hover:text-on-success flex items-center justify-center transition-colors"
                                  aria-label="واتساب"
                                  title="واتساب"
                                >
                                  <MessageCircle className="w-4 h-4" />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => onOpenLeadDetail(lead)}
                                className="min-h-[38px] min-w-[38px] rounded-xl border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-low flex items-center justify-center cursor-pointer"
                                aria-label="التفاصيل"
                                title="التفاصيل"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* البطاقات (الافتراضي للموبايل، وتُعرض أيضاً تحت lg عند اختيار الجدول) */}
          <div className={`grid grid-cols-1 md:grid-cols-2 gap-3 ${viewMode === 'table' ? 'lg:hidden' : ''}`}>
          {leads.map((lead) => {
            const waUrl = buildLeadWhatsAppUrl(lead.phone, lead.name);
            const extraCount = Object.keys(lead.extraData || {}).length;
            const isSelected = selectedIds.has(lead.id);

            return (
              <article
                key={lead.id}
                className={`card card-bordered p-4 flex flex-col justify-between gap-3 transition-colors ${
                  isSelected ? 'border-primary ring-2 ring-primary/15' : ''
                }`}
              >
                <div className="space-y-2.5 min-w-0">
                  {/* الصف العلوي: الاسم + الحالة */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      {isAdmin && (
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelect(lead.id)}
                          className="mt-1 w-4 h-4 shrink-0 cursor-pointer"
                          aria-label={`تحديد ${lead.name}`}
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => onOpenLeadDetail(lead)}
                          className="text-sm sm:text-base font-black text-on-surface hover:text-primary text-right break-words cursor-pointer leading-snug"
                        >
                          {lead.name}
                        </button>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span
                            dir="ltr"
                            className="text-xs font-bold text-on-surface-variant tabular-nums"
                          >
                            {lead.phone}
                          </span>
                          <LeadOriginBadge origin="company_lead" />
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenStatusSheet(lead)}
                      className="min-h-[34px] flex items-center shrink-0 cursor-pointer active:scale-95 transition-transform"
                      title="اضغط لتحديث الحالة"
                    >
                      <LeadStatusBadge status={lead.status} />
                    </button>
                  </div>

                  {/* المنصة والحملة والوسيط */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <LeadPlatformChip
                      platform={lead.sourcePlatform}
                      sourceLabel={lead.sourceLabel}
                    />
                    {lead.campaignName && (
                      <span className="chip max-w-full">
                        <span className="truncate max-w-[160px]">{lead.campaignName}</span>
                      </span>
                    )}
                    {(isAdmin || !lead.assignedToName) && (
                      <span
                        className={`badge ${
                          lead.assignedToName ? 'badge-neutral' : 'badge-warning'
                        }`}
                      >
                        <UserCheck className="w-3 h-3 shrink-0" />
                        <span>{lead.assignedToName || 'غير موزع'}</span>
                      </span>
                    )}
                    {extraCount > 0 && (
                      <span className="badge badge-info">
                        <Database className="w-3 h-3 shrink-0" />
                        <span>+{extraCount.toLocaleString('ar-EG')} إضافية</span>
                      </span>
                    )}
                  </div>

                  {/* المتابعة أو المكان الآخر */}
                  {(lead.nextFollowupAt || lead.otherLocation) && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {renderFollowupBadge(lead)}
                      {lead.otherLocation && (
                        <span className="badge badge-accent-purple max-w-full">
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span className="truncate max-w-[200px]">
                            {lead.otherLocation}
                          </span>
                        </span>
                      )}
                    </div>
                  )}

                  {/* معاينة ملاحظة */}
                  {lead.notes && (
                    <p className="text-xs font-semibold text-on-surface-variant bg-surface-container-low rounded-xl px-3 py-2 line-clamp-2 break-words">
                      {lead.notes}
                    </p>
                  )}
                </div>

                {/* أزرار الإجراءات السريعة بلمسة واحدة */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-outline-variant/60">
                  <a
                    href={`tel:${lead.phone}`}
                    className="btn-tonal min-h-[44px] px-3 text-xs flex-1 min-w-[88px]"
                  >
                    <Phone className="w-4 h-4 shrink-0" />
                    <span>اتصال</span>
                  </a>

                  {waUrl && (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-2xl bg-success-container text-on-success-container hover:bg-success hover:text-on-success font-bold text-xs transition-colors flex-1 min-w-[88px]"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0" />
                      <span>واتساب</span>
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={() => onOpenStatusSheet(lead)}
                    className="btn-primary min-h-[44px] px-3.5 text-xs flex-1 min-w-[100px]"
                  >
                    <span>الحالة</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenLeadDetail(lead)}
                    className="min-h-[44px] min-w-[44px] px-2.5 rounded-2xl border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-low flex items-center justify-center cursor-pointer transition-colors"
                    aria-label="عرض التفاصيل"
                    title="التفاصيل"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                </div>
              </article>
            );
          })}
          </div>
        </>
      )}

      {/* الصفحات */}
      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="btn-tonal min-h-[44px] px-4 text-xs"
          >
            <ChevronRight className="w-4 h-4" />
            <span>السابق</span>
          </button>

          <span className="text-xs font-black text-on-surface-variant tabular-nums">
            صفحة {page.toLocaleString('ar-EG')} من{' '}
            {totalPages.toLocaleString('ar-EG')}
          </span>

          <button
            type="button"
            disabled={page >= totalPages || loading}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="btn-tonal min-h-[44px] px-4 text-xs"
          >
            <span>التالي</span>
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
