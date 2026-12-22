'use client';

import React, { useState, useMemo, useEffect, Suspense, useCallback } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useApp } from '@/context/AppContext';
import { CampaignLead, Customer, CustomerStage, STAGE_CONFIG } from '@/lib/types';
import { leadService } from '@/services/leadService';
import { buildLeadWhatsAppUrl, getFollowupPresetIso } from '@/lib/lead-utils';
import CrmKanban, { CrmKanbanMeta } from '@/components/CrmKanban';
import QuickCustomerModal from '@/components/customers/QuickCustomerModal';
import { LeadOriginBadge, LeadPlatformChip } from '@/components/leads/LeadStatusBadge';
import { LeadStatusSheet } from '@/components/leads/LeadStatusSheet';
import { LeadDetailDrawer } from '@/components/leads/LeadDetailDrawer';
import { formatArabicFollowupDate } from '@/lib/date-utils';
import {
  Phone,
  MessageCircle,
  Calendar,
  DollarSign,
  Plus,
  Search,
  User,
  Edit,
  Trash2,
  Eye,
  Sparkles,
  Clock,
  Layers,
  Building2,
  Megaphone,
  ExternalLink,
} from 'lucide-react';

type OriginFilter = 'all' | 'private' | 'company_lead';

type UnifiedCrmItem =
  | {
      id: string;
      origin: 'private';
      name: string;
      phone: string;
      whatsapp?: string;
      budget?: number;
      source?: string;
      stage: CustomerStage;
      nextFollowupAt?: string;
      notes?: string;
      customer: Customer;
    }
  | {
      id: string;
      origin: 'company_lead';
      name: string;
      phone: string;
      budget?: number;
      sourcePlatform: string;
      sourceLabel?: string;
      campaignName?: string;
      stage: CustomerStage;
      nextFollowupAt?: string;
      notes?: string;
      lead: CampaignLead;
    };

function CustomersContent() {
  const {
    currentUser,
    isBroker,
    myCustomers,
    updateCustomer,
    updateCustomerStage,
    addCustomerActivity,
    deleteCustomer,
  } = useApp();

  const searchParams = useSearchParams();
  const spKey = searchParams.toString();
  const urlView: 'list' | 'kanban' = searchParams.get('view') === 'pipeline' ? 'kanban' : 'list';
  const urlOriginParam = searchParams.get('origin');
  const urlOrigin: OriginFilter =
    urlOriginParam === 'private' || urlOriginParam === 'company_lead' ? urlOriginParam : 'all';
  const urlSearch = searchParams.get('q') ?? '';

  // أنماط العرض والنوافذ المنبثقة (مشتقة من الرابط دون setState متزامن داخل useEffect)
  const [viewState, setViewState] = useState<{ key: string; value: 'list' | 'kanban' } | null>(null);
  const viewMode: 'list' | 'kanban' = viewState && viewState.key === spKey ? viewState.value : urlView;
  const setViewMode = (value: 'list' | 'kanban') => setViewState({ key: spKey, value });

  const [quickModalOpen, setQuickModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [statusSheetLead, setStatusSheetLead] = useState<CampaignLead | null>(null);
  const [drawerLead, setDrawerLead] = useState<CampaignLead | null>(null);

  // ليدز الشركة المهتمة (معزولة 100% عن جدول customers)
  const activeUserId = currentUser?.id ?? '';
  const [leadsState, setLeadsState] = useState<{ userId: string; leads: CampaignLead[] }>({
    userId: '',
    leads: [],
  });
  const companyLeads = useMemo(
    () => (isBroker && activeUserId && leadsState.userId === activeUserId ? leadsState.leads : []),
    [isBroker, activeUserId, leadsState]
  );
  const leadsLoading = Boolean(currentUser && isBroker && leadsState.userId !== activeUserId);

  const setCompanyLeads = useCallback(
    (updater: (prev: CampaignLead[]) => CampaignLead[]) => {
      setLeadsState((prev) => ({
        userId: activeUserId,
        leads: updater(prev.userId === activeUserId ? prev.leads : []),
      }));
    },
    [activeUserId]
  );

  // الفلاتر (تُزامن تلقائياً مع تغيّر معاملات الرابط وتسمح بالتعديل اليدوي)
  const [originState, setOriginState] = useState<{ key: string; value: OriginFilter } | null>(null);
  const originFilter: OriginFilter =
    originState && originState.key === spKey ? originState.value : urlOrigin;
  const setOriginFilter = (value: OriginFilter) => setOriginState({ key: spKey, value });

  const [selectedStage, setSelectedStage] = useState<CustomerStage | 'all'>('all');
  const [followupFilter, setFollowupFilter] = useState<'all' | 'today' | 'overdue' | 'upcoming' | 'none'>('all');

  const [searchState, setSearchState] = useState<{ key: string; value: string } | null>(null);
  const searchTerm = searchState && searchState.key === spKey ? searchState.value : urlSearch;
  const setSearchTerm = (value: string) => setSearchState({ key: spKey, value });

  const [budgetFilter, setBudgetFilter] = useState<string>('all');

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3200);
  }, []);

  // جلب ليدز الشركة المهتمة فقط للوسيط (بدون كتابة في customers)
  useEffect(() => {
    if (!activeUserId || !isBroker) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await leadService.fetchLeads({ status: 'interested', limit: 200 });
        if (!cancelled) {
          setLeadsState({
            userId: activeUserId,
            leads: res.success && res.data ? res.data.leads || [] : [],
          });
        }
      } catch {
        // فشل صامت إذا لم يتم تطبيق الترحيل بعد
        if (!cancelled) {
          setLeadsState({ userId: activeUserId, leads: [] });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeUserId, isBroker]);

  const [{ start: todayStart, end: todayEnd }] = useState(() => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    return { start, end: start + 24 * 60 * 60 * 1000 };
  });

  // خريطة ليدز الشركة السريعة للتمييز الآمن
  const companyLeadById = useMemo(() => {
    const map = new Map<string, CampaignLead>();
    companyLeads.forEach((l) => map.set(l.id, l));
    return map;
  }, [companyLeads]);

  // دمج القائمة للعرض فقط دون تعديل حالة AppContext
  const allItems = useMemo<UnifiedCrmItem[]>(() => {
    const privateItems: UnifiedCrmItem[] = myCustomers.map((c) => ({
      id: c.id,
      origin: 'private',
      name: c.name,
      phone: c.phone,
      whatsapp: c.whatsapp,
      budget: c.budget,
      source: c.source,
      stage: c.stage,
      nextFollowupAt: c.nextFollowupAt,
      notes: c.notes,
      customer: c,
    }));

    const leadItems: UnifiedCrmItem[] = companyLeads
      .filter((l) => l.status === 'interested')
      .map((l) => ({
        id: l.id,
        origin: 'company_lead',
        name: l.name,
        phone: l.phone,
        sourcePlatform: l.sourcePlatform,
        sourceLabel: l.sourceLabel,
        campaignName: l.campaignName,
        stage: l.crmStage || 'lead',
        nextFollowupAt: l.nextFollowupAt,
        notes: l.notes,
        lead: l,
      }));

    return [...privateItems, ...leadItems];
  }, [myCustomers, companyLeads]);

  // العناصر ضمن نطاق المصدر المحدد (للعدادات والفلاتر الفرعية)
  const originScopedItems = useMemo(() => {
    if (originFilter === 'all') return allItems;
    return allItems.filter((item) => item.origin === originFilter);
  }, [allItems, originFilter]);

  // مؤشرات الأداء المجمعة (الكل) مع توضيح عدد ليدز الشركة المهتمة
  const combinedKpi = useMemo(() => {
    let today = 0;
    let overdue = 0;
    let companyTodayOrOverdue = 0;
    let viewed = 0;
    let negotiating = 0;
    let reservedOrClosed = 0;

    allItems.forEach((item) => {
      if (item.stage === 'viewed') viewed++;
      if (item.stage === 'negotiating') negotiating++;
      if (item.stage === 'reserved' || item.stage === 'closed') reservedOrClosed++;
      if (item.nextFollowupAt && todayStart > 0 && todayEnd > 0) {
        const t = new Date(item.nextFollowupAt).getTime();
        if (t < todayStart) {
          overdue++;
          if (item.origin === 'company_lead') companyTodayOrOverdue++;
        } else if (t >= todayStart && t < todayEnd) {
          today++;
          if (item.origin === 'company_lead') companyTodayOrOverdue++;
        }
      }
    });

    return {
      total: allItems.length,
      privateCount: myCustomers.length,
      companyCount: allItems.length - myCustomers.length,
      today,
      overdue,
      companyTodayOrOverdue,
      viewed,
      negotiating,
      reservedOrClosed,
    };
  }, [allItems, myCustomers.length, todayStart, todayEnd]);

  // إحصائيات المتابعات ضمن النطاق المحدد
  const followupStats = useMemo(() => {
    let today = 0;
    let overdue = 0;
    let upcoming = 0;
    let none = 0;

    originScopedItems.forEach((c) => {
      if (!c.nextFollowupAt) {
        none++;
        return;
      }
      const t = new Date(c.nextFollowupAt).getTime();
      if (todayStart > 0 && t < todayStart) {
        overdue++;
      } else if (todayStart > 0 && todayEnd > 0 && t >= todayStart && t < todayEnd) {
        today++;
      } else if (todayEnd > 0 && t >= todayEnd) {
        upcoming++;
      }
    });

    return { today, overdue, upcoming, none };
  }, [originScopedItems, todayStart, todayEnd]);

  // إحصائيات المراحل ضمن النطاق المحدد
  const stageCounts = useMemo(() => {
    return {
      all: originScopedItems.length,
      lead: originScopedItems.filter((c) => c.stage === 'lead').length,
      asking: originScopedItems.filter((c) => c.stage === 'asking').length,
      viewed: originScopedItems.filter((c) => c.stage === 'viewed').length,
      negotiating: originScopedItems.filter((c) => c.stage === 'negotiating').length,
      reserved: originScopedItems.filter((c) => c.stage === 'reserved').length,
      closed: originScopedItems.filter((c) => c.stage === 'closed').length,
      lost: originScopedItems.filter((c) => c.stage === 'lost').length,
    };
  }, [originScopedItems]);

  // تحديث المرحلة (يوجّه ليد الشركة لـ leadService والعميل الخاص لـ AppContext)
  const handleStageChange = async (id: string, newStage: CustomerStage) => {
    const companyLead = companyLeadById.get(id);
    if (companyLead) {
      const prevLead = companyLead;
      setCompanyLeads((prev) =>
        prev.map((l) => (l.id === id ? { ...l, crmStage: newStage } : l))
      );
      const res = await leadService.updateLead(id, { crmStage: newStage });
      if (!res.success) {
        setCompanyLeads((prev) =>
          prev.map((l) => (l.id === id ? prevLead : l))
        );
        showToast(res.error || 'تعذر تحديث مرحلة ليد الشركة');
        return;
      }
      if (res.data) {
        setCompanyLeads((prev) =>
          prev.map((l) => (l.id === id ? res.data! : l))
        );
      }
      showToast(`تم تغيير مرحلة ${companyLead.name} إلى ${STAGE_CONFIG[newStage]?.label}`);
      return;
    }

    const cust = myCustomers.find((c) => c.id === id);
    updateCustomerStage(id, newStage);
    showToast(
      cust
        ? `تم تغيير مرحلة ${cust.name} إلى ${STAGE_CONFIG[newStage]?.label}`
        : 'تم تحديث مرحلة العميل'
    );
  };

  // تأجيل / إعادة جدولة سريعة للمتابعة
  const handleQuickReschedule = async (
    item: UnifiedCrmItem,
    preset: 'today' | 'tomorrow' | '3days'
  ) => {
    const presetMap = { today: '2h', tomorrow: 'tomorrow', '3days': '3days' } as const;
    const iso = getFollowupPresetIso(presetMap[preset]);
    const formatted = new Date(iso).toLocaleString('ar-EG', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    if (item.origin === 'company_lead') {
      const prevLead = item.lead;
      setCompanyLeads((prev) =>
        prev.map((l) => (l.id === item.id ? { ...l, nextFollowupAt: iso } : l))
      );
      const res = await leadService.updateLead(item.id, { nextFollowupAt: iso });
      if (!res.success) {
        setCompanyLeads((prev) =>
          prev.map((l) => (l.id === item.id ? prevLead : l))
        );
        showToast(res.error || 'تعذر تحديث موعد المتابعة');
        return;
      }
      if (res.data) {
        setCompanyLeads((prev) =>
          prev.map((l) => (l.id === item.id ? res.data! : l))
        );
      }
      showToast(`تم تحديث موعد متابعة ${item.name} إلى ${formatted}`);
      return;
    }

    await updateCustomer(item.id, { nextFollowupAt: iso });
    await addCustomerActivity(item.id, 'call', `تم تأجيل موعد المتابعة إلى: ${formatted}`);
    showToast(`تم تحديث موعد متابعة ${item.name} إلى ${formatted}`);
  };

  // عند تعديل حالة ليد شركة من النافذة الجانبية أو السفلية
  const handleLeadUpdated = (updated: CampaignLead) => {
    if (updated.status !== 'interested') {
      setCompanyLeads((prev) => prev.filter((l) => l.id !== updated.id));
      if (drawerLead?.id === updated.id) setDrawerLead(null);
      if (statusSheetLead?.id === updated.id) setStatusSheetLead(null);
      showToast(`تم تحديث حالة "${updated.name}" ونقله إلى صفحة ليدز الشركة`);
      return;
    }
    setCompanyLeads((prev) => {
      const exists = prev.some((l) => l.id === updated.id);
      return exists ? prev.map((l) => (l.id === updated.id ? updated : l)) : [updated, ...prev];
    });
    if (drawerLead?.id === updated.id) setDrawerLead(updated);
    if (statusSheetLead?.id === updated.id) setStatusSheetLead(updated);
    showToast(`تم تحديث بيانات "${updated.name}" بنجاح`);
  };

  // القائمة بعد تطبيق جميع الفلاتر
  const filteredItems = useMemo(() => {
    return originScopedItems.filter((c) => {
      // المرحلة
      if (selectedStage !== 'all' && c.stage !== selectedStage) return false;

      // حالة المتابعة
      if (followupFilter !== 'all') {
        if (followupFilter === 'none') {
          if (c.nextFollowupAt) return false;
        } else {
          if (!c.nextFollowupAt) return false;
          const t = new Date(c.nextFollowupAt).getTime();
          if (followupFilter === 'overdue' && todayStart > 0 && t >= todayStart) return false;
          if (
            followupFilter === 'today' &&
            todayStart > 0 &&
            todayEnd > 0 &&
            (t < todayStart || t >= todayEnd)
          ) {
            return false;
          }
          if (followupFilter === 'upcoming' && todayEnd > 0 && t < todayEnd) return false;
        }
      }

      // الميزانية
      if (budgetFilter !== 'all') {
        if (!c.budget) return false;
        const [minStr, maxStr] = budgetFilter.split('-');
        const min = minStr ? parseFloat(minStr) * 1000000 : 0;
        const max = maxStr ? parseFloat(maxStr) * 1000000 : Infinity;
        if (c.budget < min || c.budget > max) return false;
      }

      // البحث النصي
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchName = c.name.toLowerCase().includes(q);
        const matchPhone = c.phone.includes(q);
        const matchNotes = c.notes?.toLowerCase().includes(q);
        const matchCampaign =
          c.origin === 'company_lead' && c.campaignName?.toLowerCase().includes(q);
        if (!matchName && !matchPhone && !matchNotes && !matchCampaign) return false;
      }

      return true;
    });
  }, [originScopedItems, selectedStage, followupFilter, budgetFilter, searchTerm, todayStart, todayEnd]);

  // تمثيل للقراءة فقط لتمرير القائمة المدمجة إلى Kanban دون المساس بـ AppContext
  const { kanbanCustomers, kanbanMetaById } = useMemo(() => {
    const meta: Record<string, CrmKanbanMeta> = {};
    const list: Customer[] = filteredItems.map((item) => {
      if (item.origin === 'private') {
        meta[item.id] = { origin: 'private' };
        return item.customer;
      }
      meta[item.id] = {
        origin: 'company_lead',
        platform: item.sourcePlatform,
        sourceLabel: item.sourceLabel,
      };
      return {
        id: item.lead.id,
        ownerId: item.lead.assignedTo || '',
        name: item.lead.name,
        phone: item.lead.phone,
        stage: item.lead.crmStage || 'lead',
        nextFollowupAt: item.lead.nextFollowupAt,
        notes: item.lead.notes,
        source: item.lead.campaignName || undefined,
        interestedUnitIds: [],
        activities: [],
        createdAt: item.lead.createdAt,
        updatedAt: item.lead.updatedAt,
      };
    });
    return { kanbanCustomers: list, kanbanMetaById: meta };
  }, [filteredItems]);

  return (
    <div className="flex flex-col w-full space-y-5 animate-in fade-in duration-300">
      {/* 1. الشريط العلوي وإجراءات سريعة */}
      <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-4 card card-bordered p-5 sm:p-6 shadow-xs">
        <div className="flex flex-col min-w-0">
          <div className="flex items-center gap-2 text-primary text-xs font-bold">
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>منظومة علاقات العملاء ومتابعة ليدز الشركة (CRM)</span>
          </div>
          <h1 className="text-on-surface font-black tracking-tight mt-1 text-2xl lg:text-3xl">
            إدارة العملاء وليدز الشركة المهتمة
          </h1>
          <p className="text-on-surface-variant mt-1 text-xs sm:text-sm">
            عملاؤك الخاصون مفصولون تماماً عن قاعدة ليدز الشركة مع تمييز واضح لكل مصدر ومتابعة سريعة.
          </p>
        </div>

        <div className="flex items-stretch sm:items-center flex-wrap gap-2.5 w-full sm:w-auto">
          {/* تبديل العرض بين قائمة وكانبان */}
          <div className="flex items-center gap-1 bg-surface-container-low p-1 rounded-2xl border border-outline-variant/60 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer min-h-[40px] ${
                viewMode === 'list'
                  ? 'bg-surface-container-lowest text-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Layers className="w-4 h-4" />
              <span>قائمة تفصيلية</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer min-h-[40px] ${
                viewMode === 'kanban'
                  ? 'bg-surface-container-lowest text-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Building2 className="w-4 h-4" />
              <span>مسار الصفقات</span>
            </button>
          </div>

          {/* زر إضافة عميل سريع */}
          <button
            type="button"
            onClick={() => {
              setEditingCustomer(null);
              setQuickModalOpen(true);
            }}
            className="btn-primary px-5 py-2.5 text-xs sm:text-sm font-bold shadow-md w-full sm:w-auto min-h-[44px]"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة عميل خاص</span>
          </button>
        </div>
      </div>

      {/* 2. مؤشرات الأداء السريعة (مجمّعة مع توضيح ليدز الشركة) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="card card-bordered p-4 sm:p-5 shadow-xs flex items-center justify-between">
          <div className="flex flex-col min-w-0">
            <span className="text-on-surface-variant font-bold text-xs">مستحقة اليوم</span>
            <span className="text-on-surface font-black text-2xl sm:text-3xl mt-1 tabular-nums">
              {combinedKpi.today} <span className="text-xs text-on-surface-variant">متابعة</span>
            </span>
            {combinedKpi.overdue > 0 ? (
              <span className="text-error font-bold text-[11px] mt-1 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-error animate-ping shrink-0" />
                +{combinedKpi.overdue} متأخرة
                {combinedKpi.companyTodayOrOverdue > 0
                  ? ` (منها ${combinedKpi.companyTodayOrOverdue} شركة)`
                  : ''}
              </span>
            ) : (
              <span className="text-success font-semibold text-[11px] mt-1">
                {combinedKpi.companyTodayOrOverdue > 0
                  ? `منها ${combinedKpi.companyTodayOrOverdue} من ليدز الشركة`
                  : 'لا توجد متابعات متأخرة'}
              </span>
            )}
          </div>
          <div className="w-12 h-12 rounded-xl bg-warning-container text-on-warning-container flex items-center justify-center shrink-0">
            <Clock className="w-6 h-6" />
          </div>
        </div>

        <div className="card card-bordered p-4 sm:p-5 shadow-xs flex items-center justify-between">
          <div className="flex flex-col min-w-0">
            <span className="text-on-surface-variant font-bold text-xs">إجمالي السجلات</span>
            <span className="text-on-surface font-black text-2xl sm:text-3xl mt-1 tabular-nums">
              {combinedKpi.total} <span className="text-xs text-on-surface-variant">سجل</span>
            </span>
            <span className="text-on-surface-variant font-semibold text-[11px] mt-1">
              {combinedKpi.privateCount} خاص • {combinedKpi.companyCount} ليد شركة مهتم
            </span>
          </div>
          <div className="w-12 h-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Megaphone className="w-6 h-6" />
          </div>
        </div>

        <div className="card card-bordered p-4 sm:p-5 shadow-xs flex items-center justify-between">
          <div className="flex flex-col min-w-0">
            <span className="text-on-surface-variant font-bold text-xs">معاينات وتفاوض</span>
            <span className="text-on-surface font-black text-2xl sm:text-3xl mt-1 tabular-nums">
              {combinedKpi.viewed + combinedKpi.negotiating}{' '}
              <span className="text-xs text-on-surface-variant">صفقة</span>
            </span>
            <span className="text-on-surface-variant font-semibold text-[11px] mt-1">
              {combinedKpi.viewed} معاينة • {combinedKpi.negotiating} تفاوض
            </span>
          </div>
          <div className="w-12 h-12 rounded-xl bg-accent-purple-container text-on-accent-purple-container flex items-center justify-center shrink-0">
            <DollarSign className="w-6 h-6" />
          </div>
        </div>

        <div className="card card-bordered p-4 sm:p-5 shadow-xs flex items-center justify-between">
          <div className="flex flex-col min-w-0">
            <span className="text-on-surface-variant font-bold text-xs">تم الحجز والتعاقد</span>
            <span className="text-success font-black text-2xl sm:text-3xl mt-1 tabular-nums">
              {combinedKpi.reservedOrClosed}{' '}
              <span className="text-xs text-on-surface-variant">صفقة</span>
            </span>
            <span className="text-success font-semibold text-[11px] mt-1">
              نسبة التحويل{' '}
              {combinedKpi.total > 0
                ? Math.round((combinedKpi.reservedOrClosed / combinedKpi.total) * 100)
                : 0}
              %
            </span>
          </div>
          <div className="w-12 h-12 rounded-xl bg-success-container text-on-success-container flex items-center justify-center shrink-0">
            <Building2 className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* 3. شريط الفلاتر والتصنيفات */}
      <div className="card card-bordered p-4 sm:p-5 shadow-xs space-y-4">
        {/* فلتر المصدر: الكل / خاص فقط / ليدز الشركة المهتمة */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-outline-variant/60">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 max-w-full">
            <button
              type="button"
              onClick={() => setOriginFilter('all')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer min-h-[40px] ${
                originFilter === 'all'
                  ? 'bg-primary text-on-primary shadow-xs'
                  : 'bg-surface-container hover:bg-surface-container-high text-on-surface'
              }`}
            >
              الكل ({combinedKpi.total})
            </button>
            <button
              type="button"
              onClick={() => setOriginFilter('private')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer min-h-[40px] ${
                originFilter === 'private'
                  ? 'bg-primary text-on-primary shadow-xs'
                  : 'bg-surface-container hover:bg-surface-container-high text-on-surface'
              }`}
            >
              خاص فقط ({combinedKpi.privateCount})
            </button>
            <button
              type="button"
              onClick={() => setOriginFilter('company_lead')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer min-h-[40px] flex items-center gap-1.5 ${
                originFilter === 'company_lead'
                  ? 'bg-primary text-on-primary shadow-xs'
                  : 'bg-surface-container hover:bg-surface-container-high text-on-surface'
              }`}
            >
              <Megaphone className="w-3.5 h-3.5" />
              <span>ليدز الشركة المهتمة ({combinedKpi.companyCount})</span>
            </button>
          </div>

          <Link
            href="/leads"
            className="text-xs font-bold text-primary hover:underline flex items-center gap-1 shrink-0 min-h-[36px]"
          >
            <span>إدارة كافة ليدز الشركة</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>

        {/* أزرار الحالات (Tabs) */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5">
          <button
            type="button"
            onClick={() => setSelectedStage('all')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer min-h-[36px] ${
              selectedStage === 'all'
                ? 'bg-primary text-on-primary shadow-xs'
                : 'bg-surface-container hover:bg-surface-container-high text-on-surface'
            }`}
          >
            جميع المراحل ({originScopedItems.length})
          </button>
          {Object.entries(STAGE_CONFIG).map(([stKey, cfg]) => {
            const count = stageCounts[stKey as CustomerStage] || 0;
            const isSelected = selectedStage === stKey;
            return (
              <button
                key={stKey}
                type="button"
                onClick={() => setSelectedStage(stKey as CustomerStage)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 min-h-[36px] ${
                  isSelected
                    ? 'bg-primary text-on-primary shadow-xs'
                    : 'bg-surface-container hover:bg-surface-container-high text-on-surface'
                }`}
              >
                <span>{cfg.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                    isSelected
                      ? 'bg-primary-container text-on-primary-container'
                      : 'bg-surface-container-lowest text-on-surface-variant'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* فلاتر البحث والمتابعة والميزانية */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-3 border-t border-outline-variant/60">
          {/* البحث */}
          <div className="relative">
            <Search className="w-4 h-4 text-on-surface-variant absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="بحث بالاسم، الهاتف، الحملة أو الملاحظات..."
              className="input-base w-full text-xs font-semibold py-2.5 pr-10 min-h-[42px]"
            />
          </div>

          {/* فلتر حالة المتابعة */}
          <div>
            <select
              value={followupFilter}
              onChange={(e) =>
                setFollowupFilter(
                  e.target.value as 'all' | 'today' | 'overdue' | 'upcoming' | 'none'
                )
              }
              className="input-base w-full text-xs font-bold py-2.5 min-h-[42px]"
            >
              <option value="all">كافة مواعيد المتابعة ({originScopedItems.length})</option>
              <option value="today">مستحقة اليوم ({followupStats.today})</option>
              <option value="overdue">متأخرة عن موعدها ({followupStats.overdue})</option>
              <option value="upcoming">قادمة ومجدولة ({followupStats.upcoming})</option>
              <option value="none">بدون موعد متابعة ({followupStats.none})</option>
            </select>
          </div>

          {/* فلتر الميزانية */}
          <div>
            <select
              value={budgetFilter}
              onChange={(e) => setBudgetFilter(e.target.value)}
              className="input-base w-full text-xs font-bold py-2.5 min-h-[42px]"
            >
              <option value="all">كافة الميزانيات</option>
              <option value="1-3">1 - 3 مليون ج.م</option>
              <option value="3-6">3 - 6 مليون ج.م</option>
              <option value="6-10">6 - 10 مليون ج.م</option>
              <option value="10-30">أكثر من 10 مليون ج.م</option>
            </select>
          </div>
        </div>
      </div>

      {/* 4. عرض البيانات: مسار الصفقات (كانبان) أو القائمة المدمجة */}
      {viewMode === 'kanban' ? (
        <CrmKanban
          customers={kanbanCustomers}
          metaById={kanbanMetaById}
          onSelectCustomer={(c) => {
            const lead = companyLeadById.get(c.id);
            if (lead) {
              setDrawerLead(lead);
            } else {
              setEditingCustomer(c);
              setQuickModalOpen(true);
            }
          }}
          onMoveStage={(id, stage) => {
            handleStageChange(id, stage);
          }}
        />
      ) : (
        <div className="space-y-3">
          {leadsLoading && companyLeads.length === 0 && (
            <div className="panel-section px-4 py-2.5 text-xs font-bold text-on-surface-variant flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
              <span>جاري مزامنة ليدز الشركة المهتمة...</span>
            </div>
          )}

          {filteredItems.length > 0 ? (
            filteredItems.map((item) => {
              const stageConfig = STAGE_CONFIG[item.stage] || STAGE_CONFIG.lead;
              const waLink = buildLeadWhatsAppUrl(
                item.origin === 'private' ? item.whatsapp || item.phone : item.phone,
                item.name
              );
              const followup = item.nextFollowupAt
                ? formatArabicFollowupDate(item.nextFollowupAt)
                : null;
              const isCompanyLead = item.origin === 'company_lead';

              return (
                <div
                  key={`${item.origin}-${item.id}`}
                  className="bg-surface-container-lowest rounded-2xl p-4 sm:p-5 shadow-xs hover:shadow-md border border-outline-variant transition flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  {/* بيانات السجل والتواصل */}
                  <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                    <div
                      className={`w-12 h-12 rounded-2xl flex items-center justify-center font-black text-lg shrink-0 ${
                        isCompanyLead
                          ? 'bg-accent-purple-container text-on-accent-purple-container'
                          : 'bg-primary/10 text-primary'
                      }`}
                    >
                      {item.name.charAt(0)}
                    </div>

                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-black text-sm sm:text-base text-on-surface truncate">
                          {item.name}
                        </h3>

                        <LeadOriginBadge origin={item.origin} />

                        {isCompanyLead && (
                          <LeadPlatformChip
                            platform={item.sourcePlatform}
                            sourceLabel={item.sourceLabel}
                          />
                        )}

                        {/* تغيير سريع للمرحلة من السطر */}
                        <select
                          value={item.stage}
                          onChange={(e) => {
                            const newSt = e.target.value as CustomerStage;
                            handleStageChange(item.id, newSt);
                          }}
                          className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border transition cursor-pointer min-h-[32px] ${stageConfig.bg} ${stageConfig.color} ${stageConfig.border}`}
                        >
                          {Object.entries(STAGE_CONFIG).map(([stKey, cfg]) => (
                            <option key={stKey} value={stKey}>
                              {cfg.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-center gap-2.5 flex-wrap text-xs text-on-surface-variant">
                        {/* أزرار الاتصال والواتساب الفورية */}
                        <div className="flex items-center gap-1.5 bg-surface-container-low px-2.5 py-1 rounded-xl">
                          <a
                            href={`tel:${item.phone}`}
                            className="flex items-center gap-1 font-mono font-bold text-on-surface hover:text-primary transition min-h-[32px]"
                            dir="ltr"
                            title="اتصال هاتفياً"
                          >
                            <Phone className="w-3.5 h-3.5 text-primary" />
                            <span>{item.phone}</span>
                          </a>

                          {waLink && (
                            <>
                              <span className="text-outline">|</span>
                              <a
                                href={waLink}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center gap-1 text-success hover:underline font-bold text-[11px] min-h-[32px]"
                                title="محادثة واتساب فورية"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>واتساب</span>
                              </a>
                            </>
                          )}
                        </div>

                        {/* الميزانية للعميل الخاص */}
                        {item.budget && (
                          <span className="text-[11px] font-bold text-on-surface bg-surface-container px-2 py-1 rounded-lg">
                            الميزانية: {(item.budget / 1000000).toFixed(1)} مليون ج.م
                          </span>
                        )}

                        {/* المصدر أو اسم الحملة */}
                        {item.origin === 'private' && item.source && (
                          <span className="text-[11px] text-on-surface-variant">
                            • المصدر: {item.source}
                          </span>
                        )}
                        {item.origin === 'company_lead' && item.campaignName && (
                          <span className="text-[11px] text-on-surface-variant truncate max-w-[220px]">
                            • الحملة: {item.campaignName}
                          </span>
                        )}
                      </div>

                      {item.notes && (
                        <p className="text-xs text-on-surface-variant line-clamp-1 break-words">
                          {item.notes}
                        </p>
                      )}

                      {/* موعد المتابعة وأزرار التأجيل السريع */}
                      <div className="flex items-center gap-2 flex-wrap pt-1">
                        {followup ? (
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
                              followup.isOverdue
                                ? 'bg-error-container text-on-error-container border-error/30'
                                : followup.isToday
                                ? 'bg-warning-container text-on-warning-container border-warning/30'
                                : 'bg-success-container text-on-success-container border-success/30'
                            }`}
                          >
                            <Calendar className="w-3 h-3 shrink-0" />
                            <span>
                              {followup.isOverdue ? 'متأخرة: ' : followup.isToday ? 'اليوم: ' : ''}
                              {followup.dayName} ({followup.formattedDate} - {followup.formattedTime})
                            </span>
                          </span>
                        ) : (
                          <span className="text-[11px] text-on-surface-variant flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            <span>بدون موعد متابعة</span>
                          </span>
                        )}

                        {/* أزرار سريعة لإعادة الجدولة */}
                        <div className="flex items-center gap-1 text-[11px]">
                          <button
                            type="button"
                            onClick={() => handleQuickReschedule(item, 'today')}
                            className="px-2.5 py-1 rounded-md bg-surface-container hover:bg-surface-container-high text-on-surface font-bold transition cursor-pointer min-h-[32px]"
                            title="تأجيل ساعتين اليوم"
                          >
                            +ساعتين
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickReschedule(item, 'tomorrow')}
                            className="px-2.5 py-1 rounded-md bg-surface-container hover:bg-surface-container-high text-on-surface font-bold transition cursor-pointer min-h-[32px]"
                            title="تأجيل لغداً"
                          >
                            غداً
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickReschedule(item, '3days')}
                            className="px-2.5 py-1 rounded-md bg-surface-container hover:bg-surface-container-high text-on-surface font-bold transition cursor-pointer min-h-[32px]"
                            title="تأجيل بعد 3 أيام"
                          >
                            +3 أيام
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* إجراءات سريعة */}
                  <div className="flex items-center flex-wrap gap-1.5 self-end lg:self-center shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-outline-variant/50 w-full lg:w-auto justify-end">
                    {item.origin === 'company_lead' ? (
                      <>
                        <Link
                          href={`/leads?leadId=${item.id}`}
                          className="btn-tonal px-3 py-2 text-xs font-bold min-h-[40px]"
                          title="فتح الليد داخل صفحة ليدز الشركة"
                        >
                          <Megaphone className="w-3.5 h-3.5 text-primary" />
                          <span>ليدز الشركة</span>
                        </Link>

                        <button
                          type="button"
                          onClick={() => setStatusSheetLead(item.lead)}
                          className="btn-tonal p-2.5 text-on-surface hover:text-primary min-w-[40px] min-h-[40px]"
                          title="تحديث الحالة وموعد المتابعة"
                          aria-label="تحديث الحالة وموعد المتابعة"
                        >
                          <Edit className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setDrawerLead(item.lead)}
                          className="btn-tonal p-2.5 text-on-surface hover:text-primary min-w-[40px] min-h-[40px]"
                          title="عرض التفاصيل وسجل النشاط"
                          aria-label="عرض التفاصيل وسجل النشاط"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </>
                    ) : (
                      <>
                        {/* زر المطابقة العقارية (للعملاء الخاصين فقط) */}
                        <Link
                          href={`/matching?customerId=${item.id}`}
                          className="btn-tonal px-3 py-2 text-xs font-bold min-h-[40px]"
                          title="مطابقة الوحدات المعروضة مع طلب العميل"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-primary" />
                          <span>المطابقة</span>
                        </Link>

                        {/* تعديل سريع بالنافذة المنبثقة */}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCustomer(item.customer);
                            setQuickModalOpen(true);
                          }}
                          className="btn-tonal p-2.5 text-on-surface hover:text-primary min-w-[40px] min-h-[40px]"
                          title="تعديل سريع للعميل"
                          aria-label="تعديل سريع للعميل"
                        >
                          <Edit className="w-4 h-4" />
                        </button>

                        {/* حذف مع تأكيد */}
                        <button
                          type="button"
                          onClick={async () => {
                            if (confirm(`هل أنت متأكد من حذف العميل "${item.name}"؟`)) {
                              const res = await deleteCustomer(item.id);
                              if (res.success) {
                                showToast(`تم حذف العميل "${item.name}" بنجاح`);
                              } else {
                                showToast(res.message || 'فشل حذف العميل');
                              }
                            }
                          }}
                          className="btn-tonal p-2.5 text-error hover:bg-error-container hover:text-on-error-container min-w-[40px] min-h-[40px]"
                          title="حذف العميل"
                          aria-label="حذف العميل"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>

                        {/* تفاصيل كاملة */}
                        <Link
                          href={`/customers/${item.id}`}
                          className="btn-tonal p-2.5 text-on-surface hover:text-primary min-w-[40px] min-h-[40px]"
                          title="عرض صفحة التفاصيل وسجل النشاط"
                          aria-label="عرض صفحة التفاصيل وسجل النشاط"
                        >
                          <Eye className="w-4 h-4" />
                        </Link>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          ) : (
            <div className="empty-state card card-bordered p-10 sm:p-12">
              <div className="empty-state-icon">
                <User className="w-8 h-8" />
              </div>
              <p className="empty-state-title text-base">
                لا يوجد عملاء أو ليدز مهتمة يطابقون هذه المعايير حالياً.
              </p>
              <p className="empty-state-hint">
                جرّب تغيير فلتر المصدر أو البحث، أو أضف عميلاً خاصاً جديداً.
              </p>
            </div>
          )}
        </div>
      )}

      {/* نافذة إضافة وتعديل العميل الخاص السريعة */}
      <QuickCustomerModal
        isOpen={quickModalOpen}
        onClose={() => {
          setQuickModalOpen(false);
          setEditingCustomer(null);
        }}
        initialCustomer={editingCustomer}
        onSaved={() => {
          showToast(editingCustomer ? 'تم تحديث بيانات العميل بنجاح' : 'تم إضافة العميل بنجاح');
        }}
      />

      {/* نافذة تحديث حالة ليد الشركة */}
      <LeadStatusSheet
        lead={statusSheetLead}
        isOpen={Boolean(statusSheetLead)}
        onClose={() => setStatusSheetLead(null)}
        onUpdated={handleLeadUpdated}
      />

      {/* درج تفاصيل وسجل نشاط ليد الشركة */}
      <LeadDetailDrawer
        leadId={drawerLead?.id ?? null}
        initialLead={drawerLead}
        isOpen={Boolean(drawerLead)}
        isAdmin={false}
        onClose={() => setDrawerLead(null)}
        onUpdated={handleLeadUpdated}
        onOpenStatusSheet={(lead) => {
          setDrawerLead(null);
          setStatusSheetLead(lead);
        }}
      />

      {/* إشعار عائم Toast */}
      {toastMessage && (
        <div className="fixed bottom-[calc(env(safe-area-inset-bottom,0px)+5.25rem)] lg:bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-2xl bg-inverse-surface text-inverse-on-surface font-bold text-xs shadow-2xl border border-outline-variant flex items-center gap-2 max-w-[92vw]">
          <span className="w-2 h-2 rounded-full bg-primary-fixed shrink-0" />
          <span className="truncate">{toastMessage}</span>
        </div>
      )}
    </div>
  );
}

export default function CustomersPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-xs text-on-surface-variant font-bold">
          جاري تحميل منظومة العملاء...
        </div>
      }
    >
      <CustomersContent />
    </Suspense>
  );
}
