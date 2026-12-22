'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Megaphone,
  UploadCloud,
  ListChecks,
  BarChart3,
  Layers,
  Loader2,
  Building2,
  Clock,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import {
  CampaignLead,
  LeadImportBatch,
  LeadStatusCounts,
} from '@/lib/types';
import { leadService } from '@/services/leadService';
import { LeadImportWizard } from '@/components/leads/LeadImportWizard';
import { LeadsListView } from '@/components/leads/LeadsListView';
import { LeadsReportsView } from '@/components/leads/LeadsReportsView';
import { LeadBatchesView } from '@/components/leads/LeadBatchesView';
import { LeadDetailDrawer } from '@/components/leads/LeadDetailDrawer';
import { LeadStatusSheet } from '@/components/leads/LeadStatusSheet';

type AdminTab = 'import' | 'all' | 'reports' | 'batches';

const ADMIN_TABS: Array<{ id: AdminTab; label: string; icon: typeof Megaphone }> = [
  { id: 'import', label: 'الرفع والتوزيع', icon: UploadCloud },
  { id: 'all', label: 'كل الليدز', icon: ListChecks },
  { id: 'reports', label: 'التقارير والتحليلات', icon: BarChart3 },
  { id: 'batches', label: 'سجل الدفعات', icon: Layers },
];

function isValidAdminTab(val: string | null): val is AdminTab {
  return val === 'import' || val === 'all' || val === 'reports' || val === 'batches';
}

function LeadsPageContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const {
    currentUser,
    companies,
    companyUsers,
    users,
    isCompanyAdmin,
    isSuperAdmin,
    isBroker,
  } = useApp();

  const isAdmin = isCompanyAdmin || isSuperAdmin;

  // الشركة المحددة لمدير المنصة العام
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>('');

  const activeCompanyId = isSuperAdmin
    ? selectedCompanyId || companies[0]?.id || undefined
    : currentUser?.companyId;

  const activeCompanyUsers = useMemo(() => {
    if (isSuperAdmin) {
      if (!activeCompanyId) return [];
      return users.filter((u) => u.companyId === activeCompanyId);
    }
    return companyUsers;
  }, [isSuperAdmin, activeCompanyId, users, companyUsers]);

  // مزامنة التبويب والدفعة والليد مع الرابط (مصدر حقيقة واحد بدون useEffect)
  const tabParam = searchParams.get('tab');
  const batchParam = searchParams.get('batchId') || '';
  const leadParam = searchParams.get('leadId') || '';

  const activeTab: AdminTab = isValidAdminTab(tabParam) ? tabParam : 'all';
  const [platformJump, setPlatformJump] = useState<string>('all');
  const [batches, setBatches] = useState<LeadImportBatch[]>([]);
  const [refreshSignal, setRefreshSignal] = useState(0);

  // ملخص الانتظار للوسيط
  const [pendingCount, setPendingCount] = useState<number>(0);

  // الدرج ونافذة تحديث الحالة المشتركين
  const [drawerLeadId, setDrawerLeadId] = useState<string | null>(null);
  const [drawerInitialLead, setDrawerInitialLead] = useState<CampaignLead | null>(null);
  const [statusSheetLead, setStatusSheetLead] = useState<CampaignLead | null>(null);
  const effectiveDrawerLeadId = drawerLeadId ?? (leadParam || null);

  const updateUrlParams = useCallback(
    (updates: { tab?: AdminTab; batchId?: string | null; leadId?: string | null }) => {
      const qs = new URLSearchParams(searchParams.toString());
      if (updates.tab) qs.set('tab', updates.tab);
      if (updates.batchId === null || updates.batchId === '') qs.delete('batchId');
      else if (updates.batchId !== undefined) qs.set('batchId', updates.batchId);
      if (updates.leadId === null || updates.leadId === '') qs.delete('leadId');
      else if (updates.leadId !== undefined) qs.set('leadId', updates.leadId);
      const str = qs.toString();
      router.replace(str ? `${pathname}?${str}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  // جلب قائمة الدفعات لفلاتر المدير
  useEffect(() => {
    if (!isAdmin || !activeCompanyId) return;
    let cancelled = false;
    (async () => {
      const res = await leadService.fetchBatches(activeCompanyId);
      if (!cancelled && res.success && res.data) {
        setBatches(res.data);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, activeCompanyId, refreshSignal]);

  const handleCountsChange = useCallback((counts: LeadStatusCounts) => {
    setPendingCount(counts.not_contacted || 0);
  }, []);

  const handleOpenLeadDetail = (lead: CampaignLead) => {
    setDrawerInitialLead(lead);
    setDrawerLeadId(lead.id);
  };

  const handleCloseDrawer = () => {
    setDrawerLeadId(null);
    setDrawerInitialLead(null);
    if (leadParam) {
      updateUrlParams({ leadId: null });
    }
  };

  const handleLeadUpdated = (updated: CampaignLead) => {
    setDrawerInitialLead((prev) => (prev?.id === updated.id ? updated : prev));
    setRefreshSignal((s) => s + 1);
  };

  const handleLeadDeleted = () => {
    setRefreshSignal((s) => s + 1);
  };

  const handleTabChange = (tab: AdminTab, batchId?: string) => {
    if (tab !== 'all') setPlatformJump('all');
    updateUrlParams({
      tab,
      batchId: batchId !== undefined ? batchId : tab === 'all' ? batchParam : null,
    });
  };

  if (!currentUser) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-7 h-7 animate-spin text-primary" />
      </div>
    );
  }

  // واجهة الوسيط العقاري (مركّزة للموبايل)
  if (isBroker && !isAdmin) {
    return (
      <div className="max-w-6xl mx-auto space-y-4 pb-12">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-primary text-on-primary flex items-center justify-center shrink-0">
              <Megaphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-black text-on-surface">
                ليدز الحملات المسندة لي
              </h1>
              <p className="text-xs font-semibold text-on-surface-variant">
                تواصل مع العملاء وحدّث حالة كل ليد وموعد المتابعة بلمسة واحدة
              </p>
            </div>
          </div>
        </header>

        {pendingCount > 0 && (
          <div className="rounded-2xl bg-warning-container text-on-warning-container border border-warning/40 px-4 py-3 flex items-center gap-2.5 text-xs font-black">
            <Clock className="w-4 h-4 shrink-0" />
            <span className="tabular-nums">
              لديك {pendingCount.toLocaleString('ar-EG')} ليد بانتظار أول تواصل
            </span>
          </div>
        )}

        <LeadsListView
          mode="broker"
          onOpenLeadDetail={handleOpenLeadDetail}
          onOpenStatusSheet={setStatusSheetLead}
          refreshSignal={refreshSignal}
          onCountsChange={handleCountsChange}
        />

        <LeadDetailDrawer
          leadId={effectiveDrawerLeadId}
          initialLead={drawerInitialLead}
          isOpen={Boolean(effectiveDrawerLeadId)}
          isAdmin={false}
          onClose={handleCloseDrawer}
          onUpdated={handleLeadUpdated}
          onOpenStatusSheet={(lead) => setStatusSheetLead(lead)}
        />

        <LeadStatusSheet
          lead={statusSheetLead}
          isOpen={Boolean(statusSheetLead)}
          onClose={() => setStatusSheetLead(null)}
          onUpdated={handleLeadUpdated}
        />
      </div>
    );
  }

  // واجهة المدير (مدير الشركة أو المدير العام للمنصة)
  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-12">
      {/* الترويسة */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-primary text-on-primary flex items-center justify-center shrink-0">
            <Megaphone className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-black text-on-surface">
              إدارة وتوزيع ليدز الحملات
            </h1>
            <p className="text-xs font-semibold text-on-surface-variant">
              ارفع ملفات الإعلانات ووزّعها عشوائياً وبالتساوي على الوسطاء وتابع النتائج لحظياً
            </p>
          </div>
        </div>

        {isSuperAdmin && companies.length > 0 && (
          <div className="flex items-center gap-2 shrink-0 w-full md:w-auto">
            <Building2 className="w-4 h-4 text-primary shrink-0" />
            <select
              value={activeCompanyId || ''}
              onChange={(e) => {
                setSelectedCompanyId(e.target.value);
                updateUrlParams({ batchId: null, leadId: null });
                setRefreshSignal((s) => s + 1);
              }}
              className="input-base min-h-[44px] text-xs flex-1 md:min-w-[220px]"
              aria-label="اختيار الشركة"
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.commercialName || c.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </header>

      {/* شريط التبويبات */}
      <nav
        aria-label="أقسام ليدز الحملات"
        className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1"
      >
        {ADMIN_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTabChange(tab.id)}
              aria-current={active ? 'page' : undefined}
              className={`min-h-[44px] px-4 rounded-2xl text-xs font-black whitespace-nowrap flex items-center gap-2 shrink-0 border cursor-pointer transition-colors ${
                active
                  ? 'bg-primary text-on-primary border-primary shadow-xs'
                  : 'bg-surface-container-lowest text-on-surface border-outline-variant hover:bg-surface-container-low'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* محتوى التبويب النشط */}
      {isSuperAdmin && !activeCompanyId ? (
        <div className="card card-bordered empty-state px-4">
          <div className="empty-state-icon">
            <Building2 className="w-7 h-7" />
          </div>
          <p className="empty-state-title">لا توجد شركات مسجلة</p>
          <p className="empty-state-hint">
            أضف شركة عقارية أولاً للتمكن من إدارة ليدز الحملات الخاصة بها.
          </p>
        </div>
      ) : (
        <>
          {activeTab === 'import' && (
            <LeadImportWizard
              companyId={activeCompanyId}
              companyUsers={activeCompanyUsers}
              onImportComplete={() => {
                setRefreshSignal((s) => s + 1);
              }}
              onNavigateTab={(tab, batchId) => handleTabChange(tab, batchId)}
            />
          )}

          {activeTab === 'all' && (
            <LeadsListView
              mode="admin"
              companyId={activeCompanyId}
              brokers={activeCompanyUsers}
              batches={batches}
              initialBatchId={batchParam}
              initialPlatform={platformJump}
              onBatchFilterChange={(bid) => updateUrlParams({ batchId: bid || null })}
              onOpenLeadDetail={handleOpenLeadDetail}
              onOpenStatusSheet={setStatusSheetLead}
              refreshSignal={refreshSignal}
            />
          )}

          {activeTab === 'reports' && (
            <LeadsReportsView
              companyId={activeCompanyId}
              brokers={activeCompanyUsers}
              batches={batches}
              onNavigateToLeads={(filters) => {
                if (filters?.platform) setPlatformJump(filters.platform);
                handleTabChange('all', filters?.batchId);
              }}
            />
          )}

          {activeTab === 'batches' && (
            <LeadBatchesView
              companyId={activeCompanyId}
              refreshSignal={refreshSignal}
              onSelectBatch={(batchId) => handleTabChange('all', batchId)}
              onBatchDeleted={(deletedId) => {
                setBatches((prev) => prev.filter((b) => b.id !== deletedId));
                if (batchParam === deletedId) {
                  updateUrlParams({ batchId: null });
                }
                setRefreshSignal((s) => s + 1);
              }}
            />
          )}
        </>
      )}

      <LeadDetailDrawer
        leadId={effectiveDrawerLeadId}
        initialLead={drawerInitialLead}
        isOpen={Boolean(effectiveDrawerLeadId)}
        isAdmin={true}
        brokers={activeCompanyUsers}
        onClose={handleCloseDrawer}
        onUpdated={handleLeadUpdated}
        onDeleted={handleLeadDeleted}
        onOpenStatusSheet={(lead) => setStatusSheetLead(lead)}
      />

      <LeadStatusSheet
        lead={statusSheetLead}
        isOpen={Boolean(statusSheetLead)}
        onClose={() => setStatusSheetLead(null)}
        onUpdated={handleLeadUpdated}
      />
    </div>
  );
}

export default function LeadsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col items-center justify-center py-24 gap-2 text-on-surface-variant">
          <Loader2 className="w-7 h-7 animate-spin text-primary" />
          <span className="text-xs font-bold">جارٍ تحميل صفحة ليدز الحملات...</span>
        </div>
      }
    >
      <LeadsPageContent />
    </Suspense>
  );
}
