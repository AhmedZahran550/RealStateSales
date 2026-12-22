'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useApp } from '@/context/AppContext';
import {
  CampaignLead,
  LeadReportData,
} from '@/lib/types';
import { leadService } from '@/services/leadService';
import { useRouter } from 'next/navigation';
import { zoneDisplayName } from '@/lib/zone-utils';
import { firstImageUrl } from '@/lib/public-utils';

import BrokerAgendaTab from '@/components/dashboard/BrokerAgendaTab';
import BrokerPipelineTab from '@/components/dashboard/BrokerPipelineTab';
import BrokerQuickShareTab from '@/components/dashboard/BrokerQuickShareTab';
import { LeadStatusSheet } from '@/components/leads/LeadStatusSheet';
import {
  Building2,
  Users,
  CheckCircle2,
  Handshake,
  Store,
  Calendar,
  MessageCircle,
  Plus,
  Compass,
  ArrowLeft,
  TrendingUp,
  Clock,
  UserPlus,
  Share2,
  Map,
  Megaphone,
  Upload,
} from 'lucide-react';

export default function DashboardPage() {
  const {
    currentUser,
    currentCompany,
    users,
    companyUsers,
    myUnits,
    myCustomers,
    zones,
    buildings,
    services,
    addBuilding,
    addUnit,
    updateUnit,
    deleteUnit,
    addCustomer,
    updateCustomer,
    updateCustomerStage,
    addCustomerActivity,
    deleteCustomer,
  } = useApp();

  const router = useRouter();
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (text: string) => {
    setToastMessage(text);
    window.setTimeout(() => setToastMessage(null), 3500);
  };
  const [completedFollowups, setCompletedFollowups] = useState<Record<string, boolean>>({});
  const [brokerTab, setBrokerTab] = useState<'agenda' | 'pipeline' | 'share'>('agenda');
  const [adminLeadReport, setAdminLeadReport] = useState<LeadReportData | null>(null);
  const [pendingLeadsCount, setPendingLeadsCount] = useState(0);
  const [brokerCompanyLeads, setBrokerCompanyLeads] = useState<CampaignLead[]>([]);
  const [editingLeadSheet, setEditingLeadSheet] = useState<CampaignLead | null>(null);

  const roleIsAdmin =
    currentUser?.role === 'company_admin' || currentUser?.role === 'admin';
  const roleIsBroker = currentUser?.role === 'user';

  // جلب بيانات الليدز بشكل آمن وصامت حتى لا تنهار الصفحة قبل تطبيق الترحيل
  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;

    if (roleIsAdmin) {
      (async () => {
        try {
          const res = await leadService.fetchReport();
          if (!cancelled && res.success && res.data) {
            setAdminLeadReport(res.data);
          }
        } catch {
          // فشل صامت إذا لم يتم تطبيق الترحيل بعد
        }
      })();
    } else if (roleIsBroker) {
      (async () => {
        try {
          const res = await leadService.fetchLeads({ status: 'interested', limit: 100 });
          if (!cancelled && res.success && res.data) {
            setPendingLeadsCount(res.data.statusCounts?.not_contacted ?? 0);
            setBrokerCompanyLeads(res.data.leads || []);
          }
        } catch {
          // فشل صامت إذا لم يتم تطبيق الترحيل بعد
        }
      })();
    }

    return () => {
      cancelled = true;
    };
  }, [currentUser?.id, roleIsAdmin, roleIsBroker]);

  if (!currentUser) return null;

  // توجيه مدير المنصة Super Admin تلقائياً للوحته المركزية
  if (currentUser.role === 'super_admin') {
    if (typeof window !== 'undefined') {
      window.location.href = '/super-admin';
    }
    return null;
  }

  // Formatted date in Arabic
  const todayArabic = new Intl.DateTimeFormat('ar-EG', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  // ========================================================
  // لوحة تحكم مخصصة لمدير الشركة (Company Admin Dashboard)
  // إدارة مخزون وحدات ومباني ووسطاء الشركة - بدون عملاء أو مواعيد خاصة
  // ========================================================
  if (currentUser.role === 'company_admin' || currentUser.role === 'admin') {
    const availableUnits = myUnits.filter((u) => u.status === 'available');
    const totalInventoryValue = availableUnits.reduce((acc, u) => acc + (u.price || 0), 0);
    const totalReservedUnits = myUnits.filter((u) => u.status === 'reserved').length;
    const totalSoldUnits = myUnits.filter((u) => u.status === 'sold').length;
    const companyBrokers = companyUsers.filter((u) => u.role === 'user');

    return (
      <div className="flex flex-col w-full space-y-space-lg animate-in fade-in duration-300">
      {/* Toast */}
      {toastMessage && (
        <div className="fixed bottom-[calc(env(safe-area-inset-bottom,0px)+5.25rem)] lg:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-inverse-surface text-inverse-on-surface shadow-xl text-xs font-bold flex items-center gap-2 animate-in fade-in">
          <span className="material-symbols-outlined text-[18px] text-primary-fixed">check_circle</span>
          <span>{toastMessage}</span>
        </div>
      )}
        {/* 1. Header Banner */}
        <div className="relative overflow-hidden rounded-2xl bg-surface-container-low p-4 sm:p-6 lg:p-space-lg shadow-sm border border-surface-container-high/40">



          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-space-md">
            <div className="flex flex-col gap-space-xs">
              <div className="flex items-center gap-space-sm">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-warning-container text-on-warning-container font-bold text-xs">
                  <span className="w-2 h-2 rounded-full bg-warning animate-pulse" />
                  لوحة إدارة شركة {currentCompany?.name || currentUser.companyName || 'العقارية'}
                </span>
                <span className="text-on-surface-variant flex items-center gap-1 text-xs">
                  <span className="material-symbols-outlined text-[16px]">calendar_today</span>
                  {todayArabic}
                </span>
              </div>
              <h1 className="text-on-surface font-extrabold tracking-tight text-xl sm:text-2xl lg:text-3xl">
                مرحباً {currentUser.fullName}، لديك{' '}
                <span className="text-warning font-black">{companyBrokers.length} وسطاء</span> بشركتك و{' '}
                <span className="text-primary font-black">{myUnits.length} وحدة</span> عقارية مسجلة
              </h1>
              <p className="text-on-surface-variant text-xs sm:text-sm">
                أنت المسؤول عن إضافة وحذف وتعديل وحدات ومباني شركتك، وإدارة حسابات وسطاء وفريق مبيعات الشركة.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link
                href="/leads?tab=import"
                className="btn-tonal px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5 min-h-[40px]"
              >
                <Upload className="w-4 h-4 text-primary" />
                <span>رفع وتوزيع ليدز</span>
              </Link>
              <Link
                href="/admin/company"
                className="btn-primary px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 min-h-[40px]"
              >
                <Store className="w-4 h-4" />
                <span>ملف الشركة والشعار</span>
              </Link>
              <Link
                href="/admin/users"
                className="btn-tonal px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5 min-h-[40px]"
              >
                <Users className="w-4 h-4" />
                <span>إدارة وسطاء الشركة</span>
              </Link>
              <Link
                href="/admin/zones"
                className="btn-tonal px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5 min-h-[40px]"
              >
                <Compass className="w-4 h-4" />
                <span>المناطق والمجاورات</span>
              </Link>
              <Link
                href="/units"
                className="btn-tonal px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5 min-h-[40px]"
              >
                <Building2 className="w-4 h-4" />
                <span>استعراض المحفظة</span>
              </Link>
            </div>
          </div>
        </div>

        {/* 2. Compact Operational Metrics Ribbon */}
        <div className="rounded-2xl border border-outline-variant/60 bg-surface-container-lowest p-3.5 sm:p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3 sm:gap-6 overflow-x-auto pb-1 md:pb-0 text-xs">
            <div className="flex items-center gap-2 shrink-0">
              <span className="w-8 h-8 rounded-xl bg-warning-container text-on-warning-container flex items-center justify-center font-bold">
                <Users className="w-4 h-4 text-warning" />
              </span>
              <div>
                <span className="text-[11px] text-on-surface-variant block font-medium">الوسطاء</span>
                <span className="font-black text-on-surface text-sm tabular-nums">{companyBrokers.length} وسيط</span>
              </div>
            </div>

            <div className="h-6 w-px bg-surface-container-high hidden sm:block shrink-0" />

            <div className="flex items-center gap-2 shrink-0">
              <span className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold">
                <Building2 className="w-4 h-4" />
              </span>
              <div>
                <span className="text-[11px] text-on-surface-variant block font-medium">المحفظة</span>
                <span className="font-black text-primary text-sm tabular-nums">{myUnits.length} وحدة</span>
              </div>
            </div>

            <div className="h-6 w-px bg-surface-container-high hidden sm:block shrink-0" />

            <div className="flex items-center gap-2 shrink-0">
              <span className="w-8 h-8 rounded-xl bg-success-container text-success flex items-center justify-center font-bold">
                <CheckCircle2 className="w-4 h-4" />
              </span>
              <div>
                <span className="text-[11px] text-on-surface-variant block font-medium">المعروض المتاح</span>
                <span className="font-black text-success text-sm tabular-nums">
                  {availableUnits.length} وحدة ({(totalInventoryValue / 1_000_000).toFixed(1)}M ج)
                </span>
              </div>
            </div>

            <div className="h-6 w-px bg-surface-container-high hidden sm:block shrink-0" />

            <div className="flex items-center gap-2 shrink-0">
              <span className="w-8 h-8 rounded-xl bg-accent-purple-container text-on-accent-purple-container flex items-center justify-center font-bold">
                <Handshake className="w-4 h-4" />
              </span>
              <div>
                <span className="text-[11px] text-on-surface-variant block font-medium">محجوز / مباع</span>
                <span className="font-black text-on-surface text-sm tabular-nums">{totalReservedUnits + totalSoldUnits} وحدة</span>
              </div>
            </div>
          </div>

          <Link
            href="/reports"
            className="btn-tonal text-xs font-bold py-2 px-3.5 rounded-xl flex items-center justify-center gap-1.5 shrink-0 hover:bg-surface-container-high transition min-h-[38px]"
          >
            <span>عرض التقارير والتحليلات الشاملة</span>
            <ArrowLeft className="w-3.5 h-3.5 text-primary" />
          </Link>
        </div>

        {/* 2b. Compact Campaign Leads Summary Card */}
        {adminLeadReport && (
          <div className="card card-bordered p-4 sm:p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Megaphone className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-black text-on-surface">
                  ملخص ليدز الحملات والتوزيع
                </h2>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-xs text-on-surface-variant">
                  <span>
                    الإجمالي: <strong className="text-on-surface tabular-nums">{adminLeadReport.totalLeads}</strong>
                  </span>
                  <span>
                    بانتظار التواصل:{' '}
                    <strong className="text-on-surface tabular-nums">
                      {adminLeadReport.statusCounts.not_contacted}
                    </strong>
                  </span>
                  <span>
                    نسبة التواصل:{' '}
                    <strong className="text-info tabular-nums">{adminLeadReport.contactedRate}%</strong>
                  </span>
                  <span>
                    المهتمين:{' '}
                    <strong className="text-success tabular-nums">
                      {adminLeadReport.interestedCount} ({adminLeadReport.interestedRate}%)
                    </strong>
                  </span>
                  {adminLeadReport.overdueFollowupsCount > 0 && (
                    <span className="text-error font-bold tabular-nums">
                      متابعات متأخرة: {adminLeadReport.overdueFollowupsCount}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link
                href="/leads?tab=import"
                className="btn-primary px-4 py-2 text-xs font-bold min-h-[40px]"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>رفع وتوزيع ليدز</span>
              </Link>
              <Link
                href="/leads?tab=reports"
                className="btn-tonal px-3.5 py-2 text-xs font-bold min-h-[40px]"
              >
                <span>التقارير التفصيلية</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        )}

        {/* 3. Brokers Directory Section */}
        <div className="rounded-2xl border border-outline-variant/60 bg-surface-container-lowest p-5 sm:p-6 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5 pb-3 border-b border-outline-variant/40">
            <div>
              <h2 className="text-on-surface font-black text-lg flex items-center gap-2">
                <Users className="w-5 h-5 text-warning" />
                <span>وسطاء وفريق عمل الشركة ({companyBrokers.length})</span>
              </h2>
              <p className="text-on-surface-variant text-xs mt-0.5">
                فريق وسطاء شركة {currentCompany?.name || currentUser.companyName || ''} المصرح لهم بعرض ومشاركة وحدات محفظة الشركة وتحديث حالتها
              </p>
            </div>
            <Link
              href="/admin/users"
              className="text-xs font-bold text-warning hover:underline flex items-center gap-1 self-start sm:self-auto"
            >
              <span>إدارة وتعديل الحسابات</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </Link>
          </div>

          {companyBrokers.length === 0 ? (
            <div className="empty-state p-8 text-center rounded-2xl bg-surface-container-low border border-dashed border-outline-variant">
              <div className="empty-state-icon mx-auto w-12 h-12 rounded-2xl bg-warning-container text-on-warning-container flex items-center justify-center mb-3">
                <UserPlus className="w-6 h-6 text-warning" />
              </div>
              <h3 className="empty-state-title font-bold text-sm text-on-surface mb-1">
                لا يوجد وسطاء مسجلين تحت شركتك بعد
              </h3>
              <p className="empty-state-hint text-xs text-on-surface-variant mb-4">
                أضف وسطاء مبيعات لتمكينهم من الاطلاع على وحدات الشركة ومشاركتها مع عملائهم
              </p>
              <Link
                href="/admin/users"
                className="btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-bold"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة وسيط جديد للشركة</span>
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
              {companyBrokers.map((u) => {
                const cleanPhone = (u.phone || '').replace(/\D/g, '');
                const whatsappUrl = cleanPhone
                  ? `https://wa.me/${cleanPhone.startsWith('2') ? cleanPhone : '2' + cleanPhone}`
                  : null;

                return (
                  <div
                    key={u.id}
                    className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/60 hover:border-warning/50 transition-all flex flex-col justify-between gap-3 shadow-xs"
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-warning text-on-warning font-black flex items-center justify-center text-sm shadow-xs">
                          {u.fullName.charAt(0)}
                        </div>
                        <div>
                          <h3 className="font-bold text-sm text-on-surface">{u.fullName}</h3>
                          <p className="text-xs text-on-surface-variant font-mono font-semibold">@{u.username}</p>
                        </div>
                      </div>
                      <span className="badge badge-success text-[10px]">
                        وسيط معتمد
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs pt-2.5 border-t border-outline-variant/40">
                      <div>
                        <span className="text-[11px] text-on-surface-variant block">رقم الهاتف:</span>
                        <span className="font-bold font-mono text-on-surface" dir="ltr">
                          {u.phone || 'غير مسجل'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-on-surface-variant block">حالة الحساب:</span>
                        <span className="font-bold text-success flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-success inline-block" />
                          نشط بالمنظومة
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-2.5 border-t border-outline-variant/40">
                      <Link
                        href="/admin/users"
                        className="btn-tonal flex-1 py-1.5 px-2 text-center text-xs font-bold inline-flex items-center justify-center gap-1 min-h-[36px]"
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>إدارة وتعديل</span>
                      </Link>
                      {whatsappUrl ? (
                        <a
                          href={whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 py-1.5 px-2 rounded-xl bg-success-container hover:bg-success-container text-on-success-container text-center text-xs font-bold transition inline-flex items-center justify-center gap-1 min-h-[36px]"
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-success" />
                          <span>مراسلة واتساب</span>
                        </a>
                      ) : (
                        <span className="flex-1 py-1.5 px-2 rounded-xl bg-surface-container text-on-surface-variant text-center text-[11px] min-h-[36px] flex items-center justify-center">
                          بدون هاتف
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 4. Latest Units Overview */}
        <div className="rounded-2xl border border-outline-variant/60 bg-surface-container-lowest p-5 sm:p-6 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5 pb-3 border-b border-outline-variant/40">
            <div>
              <h2 className="text-on-surface font-black text-lg flex items-center gap-2">
                <Building2 className="w-5 h-5 text-primary" />
                <span>أحدث وحدات محفظة الشركة</span>
              </h2>
              <p className="text-on-surface-variant text-xs mt-0.5">
                استعراض سريع للوحدات المتاحة والمعروضة تحت إدارة الشركة
              </p>
            </div>
            <Link
              href="/units"
              className="text-xs font-bold text-primary hover:underline flex items-center gap-1 self-start sm:self-auto"
            >
              <span>عرض كافة وحدات ومباني الشركة ({myUnits.length})</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
            {myUnits.slice(0, 6).map((unit) => {
              const img = firstImageUrl(unit.media);
              const statusClass =
                unit.status === 'available'
                  ? 'badge-success'
                  : unit.status === 'reserved'
                  ? 'badge-warning'
                  : 'badge-error';
              const statusLabel =
                unit.status === 'available'
                  ? 'متاح للبيع'
                  : unit.status === 'reserved'
                  ? 'حجز مؤقت'
                  : 'تم البيع';

              return (
                <div
                  key={unit.id}
                  className="rounded-2xl overflow-hidden border border-outline-variant/60 bg-surface-container-low shadow-xs hover:shadow-md transition-all flex flex-col justify-between group"
                >
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-black">
                    {img ? (
                      <img
                        src={img}
                        alt={`قطعة ${unit.plotNo}`}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-full h-full hero-gradient flex flex-col items-center justify-center gap-1.5 text-white/90">
                        <Building2 className="w-8 h-8 opacity-80" />
                        <span className="text-[11px] font-bold opacity-80">معاينة معمارية</span>
                      </div>
                    )}

                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent pointer-events-none" />

                    <div className="absolute top-2.5 right-2.5 flex flex-col gap-1 max-w-[70%]">
                      <span className="px-2.5 py-1 rounded-lg bg-black/70 text-white font-bold text-[11px] backdrop-blur-md shadow-xs truncate block">
                        {zoneDisplayName(unit.zoneId, zones)} • قطعة {unit.plotNo}
                      </span>
                    </div>
                    <div className="absolute top-2.5 left-2.5">
                      <span className={`badge ${statusClass} text-[10px]`}>
                        {statusLabel}
                      </span>
                    </div>

                    <div className="absolute bottom-2.5 right-2.5 left-2.5 flex items-center justify-between text-white">
                      <span className="font-mono text-xs font-bold text-white/90">
                        #BD-{unit.zoneId}-{unit.plotNo}
                      </span>
                      <span className="price-pill text-xs">
                        {unit.price.toLocaleString('ar-EG')} ج.م
                      </span>
                    </div>
                  </div>

                  <div className="p-4 flex flex-col gap-2.5">
                    <p className="text-xs text-on-surface-variant line-clamp-1 break-words">
                      {unit.description || 'وحدة سكنية متميزة بالحي المتميز'}
                    </p>
                    <div className="flex items-center justify-between pt-2 border-t border-outline-variant/40 text-[11px] text-on-surface-variant">
                      <span>
                        المساحة: <strong className="text-on-surface font-mono">{unit.area} م²</strong>
                      </span>
                      <span>
                        الاستلام: <strong className="text-on-surface">{unit.deliveryNote || 'استلام فوري'}</strong>
                      </span>
                    </div>
                    <Link
                      href={`/units/${unit.id}`}
                      className="btn-primary w-full mt-1 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 min-h-[38px]"
                    >
                      <span>عرض التفاصيل الكاملة</span>
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // ========================================================
  // لوحة تحكم الوسيط العقاري العادي (Broker Dashboard)
  // ========================================================
  // Dynamic metrics derived purely from live state
  const availableUnitsCount = myUnits.filter((u) => u.status === 'available').length;
  const negotiatingCustomers = myCustomers.filter(
    (c) => c.stage === 'negotiating' || c.stage === 'reserved'
  );
  const negotiatingSum = negotiatingCustomers.reduce((acc, c) => acc + (c.budget || 0), 0);
  const formattedNegotiatingSum =
    negotiatingSum >= 1_000_000
      ? (negotiatingSum / 1_000_000).toFixed(1)
      : negotiatingSum > 0
      ? (negotiatingSum / 1_000).toFixed(0)
      : '0';
  const negotiatingSumUnit = negotiatingSum >= 1_000_000 ? 'مليون ج.م' : negotiatingSum > 0 ? 'ألف ج.م' : 'ج.م';
  const expectedCommission = Math.round(negotiatingSum * 0.025);

  // Urgent followups from actual customers
  const urgentFollowups = myCustomers.slice(0, 4);

  // Pipeline stage counts
  const newLeadsCount = myCustomers.filter((c) => c.stage === 'lead' || c.stage === 'asking').length;
  const viewedCount = myCustomers.filter((c) => c.stage === 'viewed').length;
  const inNegotiationCount = myCustomers.filter((c) => c.stage === 'negotiating').length;
  const closedCount = myCustomers.filter((c) => c.stage === 'reserved' || c.stage === 'closed').length;
  const totalInPipeline = myCustomers.length || 1;

  const leadPct = myCustomers.length > 0 ? Math.round((newLeadsCount / totalInPipeline) * 100) : 0;
  const viewedPct = myCustomers.length > 0 ? Math.round((viewedCount / totalInPipeline) * 100) : 0;
  const negPct = myCustomers.length > 0 ? Math.round((inNegotiationCount / totalInPipeline) * 100) : 0;
  const closedPct = myCustomers.length > 0 ? Math.round((closedCount / totalInPipeline) * 100) : 0;

  const markFollowupDone = (id: string) => {
    setCompletedFollowups((prev) => ({ ...prev, [id]: true }));
    updateCustomerStage(id, 'viewed', 'تم التواصل عبر الهاتف وتحديد موعد معاينة');
  };

  // Recent units from the user's inventory
  const recentUnits = myUnits.slice(0, 3);
  const dueCompanyLeadsCount = brokerCompanyLeads.filter(
    (l) => l.status === 'interested' && Boolean(l.nextFollowupAt)
  ).length;
  const totalBrokerFollowupsCount =
    myCustomers.filter((c) => c.nextFollowupAt).length + dueCompanyLeadsCount;

  return (
    <div className="flex flex-col w-full space-y-space-md animate-in fade-in duration-300 pb-12">
      {/* Toast */}
      {toastMessage && (
        <div className="fixed bottom-[calc(env(safe-area-inset-bottom,0px)+5.25rem)] lg:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-inverse-surface text-inverse-on-surface shadow-xl text-xs font-bold flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-primary-fixed" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* 1. Greeting & Quick Command Actions Bar */}
      <div className="relative overflow-hidden rounded-2xl bg-surface-container-low p-5 sm:p-6 shadow-xs border border-outline-variant/60">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-container text-on-primary-container font-bold text-xs">
                <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                لوحة عمليات الوسيط
              </span>
              <span className="text-on-surface-variant flex items-center gap-1 text-xs">
                <Calendar className="w-3.5 h-3.5" />
                {todayArabic}
              </span>
            </div>
            <h1 className="text-on-surface font-black text-xl sm:text-2xl mt-1">
              مرحباً {currentUser.fullName}، لديك{' '}
              <span className="text-primary font-black">{myCustomers.length} عملاء</span> و{' '}
              <span className="text-secondary font-black">{negotiatingCustomers.length} صفقات</span> قيد التفاوض
            </h1>
            <p className="text-on-surface-variant text-xs sm:text-sm">
              إدارة سريعة للمخزون العقاري، متابعة مواعيد الاتصال، ومشاركة عروض الحي المتميز فورياً.
            </p>
          </div>

          {/* Quick Action Commands */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              href="/customers/new"
              className="btn-primary px-4 py-2.5 text-xs font-bold inline-flex items-center gap-1.5 min-h-[40px]"
            >
              <UserPlus className="w-4 h-4" />
              <span>+ تسجيل عميل جديد</span>
            </Link>

            <Link
              href="/matching"
              className="btn-tonal px-3.5 py-2.5 text-xs font-bold inline-flex items-center gap-1.5 min-h-[40px]"
            >
              <Handshake className="w-4 h-4 text-primary" />
              <span>مطابقة سريعة</span>
            </Link>

            {/* Temporarily hidden: /map
            <Link
              href="/map"
              className="btn-tonal px-3.5 py-2.5 text-xs font-bold inline-flex items-center gap-1.5 min-h-[40px]"
            >
              <Map className="w-4 h-4 text-primary" />
              <span>الخريطة</span>
            </Link>
            */}

            <Link
              href="/units"
              className="btn-tonal px-3.5 py-2.5 text-xs font-bold inline-flex items-center gap-1.5 min-h-[40px]"
            >
              <Building2 className="w-4 h-4 text-primary" />
              <span>كل المحفظة</span>
            </Link>
          </div>
        </div>
      </div>

      {/* 1b. Pending Company Leads Banner */}
      {pendingLeadsCount > 0 && (
        <div className="rounded-2xl bg-info-container border border-info/40 text-on-info-container p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-info text-on-info flex items-center justify-center shrink-0">
              <Megaphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-black">
                لديك {pendingLeadsCount} ليد شركة جديد بانتظار أول تواصل
              </p>
              <p className="text-xs opacity-90">
                تواصل معهم وحدّث حالتهم الآن — المهتمون يظهرون تلقائياً في صفحة العملاء.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <Link
              href="/leads"
              className="btn-primary px-4 py-2 text-xs font-bold min-h-[40px]"
            >
              <span>بدء التواصل الآن</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </Link>
            <Link
              href="/customers?origin=company_lead"
              className="px-3.5 py-2 rounded-xl bg-surface-container-lowest text-on-surface text-xs font-bold border border-info/30 hover:bg-surface-container-low transition min-h-[40px] inline-flex items-center"
            >
              المهتمون فقط
            </Link>
          </div>
        </div>
      )}

      {/* 2. Compact Broker Operational Ribbon */}
      <div className="rounded-2xl border border-outline-variant/60 bg-surface-container-lowest p-3.5 sm:p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3 sm:gap-6 overflow-x-auto pb-1 md:pb-0 text-xs">
          <button
            type="button"
            onClick={() => setBrokerTab('agenda')}
            className="flex items-center gap-2 shrink-0 cursor-pointer text-right group"
          >
            <span
              className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold ${
                totalBrokerFollowupsCount > 0
                  ? 'bg-error-container text-on-error-container'
                  : 'bg-success-container text-success'
              }`}
            >
              <Clock className="w-4 h-4" />
            </span>
            <div>
              <span className="text-[11px] text-on-surface-variant block font-medium">متابعات اليوم</span>
              <span className="font-black text-on-surface text-sm tabular-nums group-hover:text-primary transition">
                {totalBrokerFollowupsCount} متابعة
              </span>
            </div>
          </button>

          <div className="h-6 w-px bg-surface-container-high hidden sm:block shrink-0" />

          <div className="flex items-center gap-2 shrink-0">
            <span className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold">
              <Users className="w-4 h-4" />
            </span>
            <div>
              <span className="text-[11px] text-on-surface-variant block font-medium">قاعدة العملاء</span>
              <span className="font-black text-primary text-sm tabular-nums">{myCustomers.length} عميل</span>
            </div>
          </div>

          <div className="h-6 w-px bg-surface-container-high hidden sm:block shrink-0" />

          <button
            type="button"
            onClick={() => setBrokerTab('pipeline')}
            className="flex items-center gap-2 shrink-0 cursor-pointer text-right group"
          >
            <span className="w-8 h-8 rounded-xl bg-accent-purple-container text-on-accent-purple-container flex items-center justify-center font-bold">
              <Handshake className="w-4 h-4" />
            </span>
            <div>
              <span className="text-[11px] text-on-surface-variant block font-medium">قيد التفاوض</span>
              <span className="font-black text-on-surface text-sm tabular-nums group-hover:text-primary transition">
                {formattedNegotiatingSum} {negotiatingSumUnit}
              </span>
            </div>
          </button>

          <div className="h-6 w-px bg-surface-container-high hidden sm:block shrink-0" />

          <button
            type="button"
            onClick={() => setBrokerTab('share')}
            className="flex items-center gap-2 shrink-0 cursor-pointer text-right group"
          >
            <span className="w-8 h-8 rounded-xl bg-success-container text-success flex items-center justify-center font-bold">
              <CheckCircle2 className="w-4 h-4" />
            </span>
            <div>
              <span className="text-[11px] text-on-surface-variant block font-medium">المعروض المتاح</span>
              <span className="font-black text-success text-sm tabular-nums group-hover:text-primary transition">
                {availableUnitsCount} وحدة
              </span>
            </div>
          </button>
        </div>

        <Link
          href="/reports"
          className="btn-tonal text-xs font-bold py-2 px-3.5 rounded-xl flex items-center justify-center gap-1.5 shrink-0 hover:bg-surface-container-high transition min-h-[38px]"
        >
          <span>📊 صفحة التقارير والتحليلات</span>
          <ArrowLeft className="w-3.5 h-3.5 text-primary" />
        </Link>
      </div>

      {/* 3. Streamlined Operation Hub (Navigation Tabs) */}
      <div className="rounded-2xl border border-outline-variant/60 bg-surface-container-lowest p-4 sm:p-5 space-y-4 shadow-xs">
        {/* Tab Buttons */}
        <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-outline-variant/40">
          <button
            type="button"
            onClick={() => setBrokerTab('agenda')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
              brokerTab === 'agenda'
                ? 'bg-primary text-on-primary shadow-xs'
                : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>متابعات ومواعيد اليوم</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                brokerTab === 'agenda'
                  ? 'bg-primary-container text-on-primary-container'
                  : 'bg-surface-container-high text-primary'
              }`}
            >
              {totalBrokerFollowupsCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setBrokerTab('pipeline')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
              brokerTab === 'pipeline'
                ? 'bg-primary text-on-primary shadow-xs'
                : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high'
            }`}
          >
            <TrendingUp className="w-4 h-4" />
            <span>مسار الصفقات (Pipeline)</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                brokerTab === 'pipeline'
                  ? 'bg-primary-container text-on-primary-container'
                  : 'bg-surface-container-high text-secondary'
              }`}
            >
              {negotiatingCustomers.length} صفقات
            </span>
          </button>

          <button
            type="button"
            onClick={() => setBrokerTab('share')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
              brokerTab === 'share'
                ? 'bg-primary text-on-primary shadow-xs'
                : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high'
            }`}
          >
            <Share2 className="w-4 h-4" />
            <span>عروض سريعة للمشاركة بالواتساب</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                brokerTab === 'share'
                  ? 'bg-primary-container text-on-primary-container'
                  : 'bg-surface-container-high text-success'
              }`}
            >
              {availableUnitsCount} متاح
            </span>
          </button>
        </div>

        {/* Tab Content */}
        {brokerTab === 'agenda' && (
          <BrokerAgendaTab
            customers={myCustomers}
            completedFollowups={completedFollowups}
            onMarkDone={markFollowupDone}
            onSelectCustomer={(c) => router.push(`/customers/${c.id}`)}
            onNewCustomer={() => router.push('/customers/new')}
            companyLeads={brokerCompanyLeads}
            onSelectCompanyLead={(lead) => setEditingLeadSheet(lead)}
          />
        )}

        {brokerTab === 'pipeline' && <BrokerPipelineTab customers={myCustomers} />}

        {brokerTab === 'share' && (
          <BrokerQuickShareTab
            units={myUnits}
            zones={zones}
            currentUser={currentUser}
            onSelectUnit={(u) => router.push(`/units/${u.id}`)}
          />
        )}
      </div>

      {/* تحديث حالة ليد الشركة من لوحة الوسيط */}
      <LeadStatusSheet
        lead={editingLeadSheet}
        isOpen={Boolean(editingLeadSheet)}
        onClose={() => setEditingLeadSheet(null)}
        onUpdated={(updated) => {
          if (updated.status !== 'interested') {
            setBrokerCompanyLeads((prev) => prev.filter((l) => l.id !== updated.id));
            setEditingLeadSheet(null);
            showToast(`تم تحديث حالة "${updated.name}" ونقله إلى صفحة ليدز الشركة`);
          } else {
            setBrokerCompanyLeads((prev) =>
              prev.map((l) => (l.id === updated.id ? updated : l))
            );
            setEditingLeadSheet(updated);
            showToast(`تم تحديث بيانات "${updated.name}" بنجاح`);
          }
        }}
      />
    </div>
  );
}
