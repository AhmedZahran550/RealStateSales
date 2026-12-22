'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useApp } from '@/context/AppContext';
import ProfileModal from '@/components/ProfileModal';
import { formatArabicFollowupDate } from '@/lib/date-utils';
import { CampaignLead } from '@/lib/types';
import { leadService } from '@/services/leadService';
import { LeadOriginBadge } from '@/components/leads/LeadStatusBadge';
import { Search, X, Menu } from 'lucide-react';

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    currentUser,
    currentCompany,
    companies,
    users,
    companyUsers,
    isSuperAdmin,
    isCompanyAdmin,
    isBroker,
    logout,
    resetAllData,
    searchTerm,
    setSearchTerm,
    addUnit,
    addCustomer,
    zones,
    buildings,
    services,
    myUnits,
    myCustomers,
    addBuilding,
  } = useApp();

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [notifDropdownOpen, setNotifDropdownOpen] = useState(false);
  // اسم الشركة (الاسم التجاري إن وجد) وشعارها لتخصيص الهوية البصرية لكل شركة
  const companyBrandName =
    currentCompany?.commercialName?.trim() ||
    currentCompany?.name?.trim() ||
    currentUser?.companyName?.trim() ||
    'عقار سيلز';
  const companyLogoUrl = currentCompany?.logoUrl ?? undefined;
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
  const companyLogoFailed = Boolean(companyLogoUrl && failedLogoUrl === companyLogoUrl);

  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const activeUserId = currentUser?.id ?? '';
  const [brokerLeadsState, setBrokerLeadsState] = useState<{
    userId: string;
    pendingCount: number;
    dueLeads: CampaignLead[];
  }>({ userId: '', pendingCount: 0, dueLeads: [] });
  const isActiveBrokerLeads = Boolean(
    activeUserId && isBroker && brokerLeadsState.userId === activeUserId
  );
  const pendingLeadsCount = isActiveBrokerLeads ? brokerLeadsState.pendingCount : 0;
  const dueCompanyLeads = isActiveBrokerLeads ? brokerLeadsState.dueLeads : [];

  // Tab synchronization for Super Admin
  const [currentSuperAdminTab, setCurrentSuperAdminTab] = useState<'companies' | 'users' | 'reports'>('companies');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const syncTab = () => {
        const tab = new URLSearchParams(window.location.search).get('tab');
        if (tab === 'companies' || tab === 'users' || tab === 'reports') {
          setCurrentSuperAdminTab(tab);
        } else if (pathname === '/super-admin') {
          setCurrentSuperAdminTab('companies');
        }
      };
      syncTab();
      window.addEventListener('popstate', syncTab);
      return () => window.removeEventListener('popstate', syncTab);
    }
  }, [pathname]);

  const isLoginPage = pathname === '/login';
  // الصفحة العامة تُعرض بدون الهيكل الداخلي (بدون قائمة جانبية أو بحث)
  const isPublicPage =
    pathname.startsWith('/p/') ||
    pathname.startsWith('/c/') ||
    pathname.startsWith('/u/');

  // جلب عدد الليدز الجديدة وليدز الشركة المهتمة المستحقة للوسيط (بشكل آمن وصامت قبل الترحيل)
  useEffect(() => {
    if (!activeUserId || !isBroker || isLoginPage || isPublicPage) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await leadService.fetchLeads({ status: 'interested', limit: 100 });
        if (cancelled) return;
        if (res.success && res.data) {
          setBrokerLeadsState({
            userId: activeUserId,
            pendingCount: res.data.statusCounts?.not_contacted ?? 0,
            dueLeads: (res.data.leads || []).filter((l) => Boolean(l.nextFollowupAt)),
          });
        }
      } catch {
        // فشل صامت إذا لم يتم تطبيق الترحيل بعد
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeUserId, isBroker, isLoginPage, isPublicPage, pathname]);

  // If login page, render plain without shell
  if (isLoginPage || isPublicPage || !currentUser) {
    return <main className="min-h-screen w-full bg-surface">{children}</main>;
  }

  // Build role-tailored navigation items
  type NavItem = {
    href: string;
    label: string;
    icon: string;
    active: boolean;
    tab?: 'companies' | 'users' | 'reports';
    badge?: string;
  };

  let navLinks: NavItem[] = [];

  if (isSuperAdmin) {
    // 1. Super Admin Nav Links: Only manages companies, users, and platform reports
    navLinks = [
      {
        href: '/super-admin?tab=companies',
        label: 'إدارة الشركات العقارية',
        icon: 'corporate_fare',
        tab: 'companies',
        active: pathname.startsWith('/super-admin') && (currentSuperAdminTab === 'companies' || !currentSuperAdminTab),
        badge: `${companies.length}`,
      },
      {
        href: '/super-admin?tab=users',
        label: 'إدارة المستخدمين والمديرين',
        icon: 'manage_accounts',
        tab: 'users',
        active: pathname.startsWith('/super-admin') && currentSuperAdminTab === 'users',
        badge: `${users.filter((u) => u.role !== 'super_admin').length}`,
      },
      {
        href: '/super-admin?tab=reports',
        label: 'تقارير المنصة الإحصائية',
        icon: 'analytics',
        tab: 'reports',
        active: pathname.startsWith('/super-admin') && currentSuperAdminTab === 'reports',
      },
    ];
  } else if (isCompanyAdmin) {
    // 2. Company Admin Nav Links: Manages company units & buildings, and manages company brokers
    navLinks = [
      {
        href: '/',
        label: 'لوحة إدارة الشركة',
        icon: 'speed',
        active: pathname === '/',
      },
      {
        href: '/reports',
        label: 'التقارير والإحصائيات',
        icon: 'analytics',
        active: pathname === '/reports',
      },
      {
        href: '/leads',
        label: 'ليدز الحملات والتوزيع',
        icon: 'campaign',
        active: pathname.startsWith('/leads'),
      },
      {
        href: '/units',
        label: 'محفظة وحدات الشركة',
        icon: 'apartment',
        active: pathname.startsWith('/units'),
        badge: `${myUnits.length}`,
      },
      {
        href: '/admin/users',
        label: 'وسطاء وفريق العمل',
        icon: 'group',
        active: pathname.startsWith('/admin/users'),
        badge: `${companyUsers.filter((u) => u.role === 'user').length}`,
      },
      {
        href: '/admin/company',
        label: 'ملف الشركة وإعداداتها',
        icon: 'store',
        active: pathname.startsWith('/admin/company'),
      },
      {
        href: '/public-reservations',
        label: 'حجوزات الصفحة العامة',
        icon: 'how_to_reg',
        active: pathname.startsWith('/public-reservations'),
      },
      {
        href: '/admin/public-page',
        label: 'الصفحة العامة وأعمال السابقة',
        icon: 'public',
        active: pathname.startsWith('/admin/public-page'),
      },
      // Temporarily hidden: /map
      // {
      //   href: '/map',
      //   label: 'الخريطة التفاعلية',
      //   icon: 'map',
      //   active: pathname === '/map',
      // },
      {
        href: '/admin/zones',
        label: 'المناطق والمناطق الفرعية',
        icon: 'explore',
        active: pathname.startsWith('/admin/zones'),
      },
      {
        href: '/admin/buildings',
        label: 'المباني والقطع',
        icon: 'domain',
        active: pathname.startsWith('/admin/buildings'),
      },
    ];
  } else {
    // 3. Broker Nav Links: Views units, shares via WhatsApp, updates status only, manages private CRM
    const pendingFollowupsCount = myCustomers.filter((c) => c.nextFollowupAt).length;
    navLinks = [
      {
        href: '/',
        label: 'لوحة التحكم',
        icon: 'speed',
        active: pathname === '/',
      },
      {
        href: '/reports',
        label: 'التقارير والتحليلات',
        icon: 'analytics',
        active: pathname === '/reports',
      },
      {
        href: '/units',
        label: 'عروض وحدات الشركة',
        icon: 'apartment',
        active: pathname.startsWith('/units'),
        badge: `${myUnits.filter((u) => u.status === 'available').length} متاح`,
      },
      {
        href: '/customers',
        label: 'عملائي ومواعيدي الخاصة',
        icon: 'group',
        active: pathname.startsWith('/customers') && !pathname.includes('view=pipeline'),
        badge: pendingFollowupsCount > 0 ? `${pendingFollowupsCount}` : undefined,
      },
      {
        href: '/customers?view=pipeline',
        label: 'مسار الصفقات',
        icon: 'view_kanban',
        active: pathname.startsWith('/customers') && pathname.includes('view=pipeline'),
      },
      {
        href: '/leads',
        label: 'ليدز الشركة المسندة',
        icon: 'campaign',
        active: pathname.startsWith('/leads'),
        badge: pendingLeadsCount > 0 ? `${pendingLeadsCount}` : undefined,
      },
      {
        href: '/matching',
        label: 'مطابقة العروض السريعة',
        icon: 'handshake',
        active: pathname === '/matching',
      },
      {
        href: '/public-reservations',
        label: 'حجوزات الصفحة العامة',
        icon: 'how_to_reg',
        active: pathname.startsWith('/public-reservations'),
      },
      // Temporarily hidden: /map
      // {
      //   href: '/map',
      //   label: 'الخريطة التفاعلية',
      //   icon: 'map',
      //   active: pathname === '/map',
      // },
    ];
  }

  // Mobile Bottom Navigation Bar Links (thumb-friendly for phones)
  let mobileBottomNavLinks: NavItem[] = [];
  if (isSuperAdmin) {
    mobileBottomNavLinks = [
      {
        href: '/super-admin?tab=companies',
        label: 'الشركات',
        icon: 'store',
        active: pathname.startsWith('/super-admin') && currentSuperAdminTab === 'companies',
      },
      {
        href: '/super-admin?tab=users',
        label: 'المستخدمين',
        icon: 'manage_accounts',
        active: pathname.startsWith('/super-admin') && currentSuperAdminTab === 'users',
      },
      {
        href: '/super-admin?tab=reports',
        label: 'التقارير',
        icon: 'analytics',
        active: pathname.startsWith('/super-admin') && currentSuperAdminTab === 'reports',
      },
    ];
  } else if (isCompanyAdmin) {
    mobileBottomNavLinks = [
      {
        href: '/',
        label: 'اللوحة',
        icon: 'speed',
        active: pathname === '/',
      },
      {
        href: '/units',
        label: 'الوحدات',
        icon: 'apartment',
        active: pathname.startsWith('/units'),
        badge: myUnits.length > 0 ? `${myUnits.length}` : undefined,
      },
      {
        href: '/leads',
        label: 'الليدز',
        icon: 'campaign',
        active: pathname.startsWith('/leads'),
      },
      {
        href: '/admin/buildings',
        label: 'المباني',
        icon: 'domain',
        active: pathname.startsWith('/admin/buildings'),
      },
      {
        href: '/admin/users',
        label: 'الوسطاء',
        icon: 'group',
        active: pathname.startsWith('/admin/users'),
      },
    ];
  } else {
    mobileBottomNavLinks = [
      {
        href: '/',
        label: 'الرئيسية',
        icon: 'speed',
        active: pathname === '/',
      },
      {
        href: '/units',
        label: 'الوحدات',
        icon: 'apartment',
        active: pathname.startsWith('/units'),
        badge: myUnits.length > 0 ? `${myUnits.length}` : undefined,
      },
      {
        href: '/customers',
        label: 'العملاء',
        icon: 'group',
        active: pathname.startsWith('/customers'),
        badge: myCustomers.length > 0 ? `${myCustomers.length}` : undefined,
      },
      {
        href: '/leads',
        label: 'الليدز',
        icon: 'campaign',
        active: pathname.startsWith('/leads'),
        badge: pendingLeadsCount > 0 ? `${pendingLeadsCount}` : undefined,
      },
      // Temporarily hidden: /map
      // {
      //   href: '/map',
      //   label: 'الخريطة',
      //   icon: 'map',
      //   active: pathname === '/map',
      // },
    ];
  }

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col antialiased">
      {/* Mobile Sidebar Overlay */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden backdrop-blur-sm transition-opacity"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      {/* FIXED RIGHT SIDEBAR (w-72) */}
      <aside
        className={`fixed right-0 top-0 h-full w-[82vw] max-w-72 lg:w-72 bg-surface-container-lowest shadow-[0_1px_12px_rgba(27,122,88,0.06)] z-50 flex flex-col justify-between overflow-y-auto transition-transform duration-300 ${
          mobileSidebarOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex flex-col">
          {/* Logo & Brand Header */}
          <div className="p-space-lg flex items-center justify-between">
            <Link
              href={isSuperAdmin ? '/super-admin' : '/'}
              onClick={() => setMobileSidebarOpen(false)}
              className="flex items-center gap-space-md group"
            >
              {companyLogoUrl && !companyLogoFailed ? (
                <img
                  src={companyLogoUrl}
                  alt={companyBrandName}
                  onError={() => setFailedLogoUrl(companyLogoUrl ?? null)}
                  className="w-11 h-11 rounded-xl object-cover bg-surface-container-lowest border border-outline-variant shadow-md group-hover:scale-105 transition-transform shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl bg-primary text-on-primary flex items-center justify-center shadow-md group-hover:scale-105 transition-transform shrink-0">
                  <span className="material-symbols-outlined text-[24px]">
                    {isSuperAdmin ? 'shield_person' : isCompanyAdmin ? 'domain' : 'real_estate_agent'}
                  </span>
                </div>
              )}
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-space-xs">
                  <span className="text-primary font-bold tracking-tight truncate max-w-[130px]">
                    {isSuperAdmin ? 'عقار سيلز' : companyBrandName}
                  </span>
                  <span className="text-on-surface-variant font-normal shrink-0">
                    {isSuperAdmin ? 'Super' : 'AqarSales'}
                  </span>
                </div>
                <span className="inline-flex items-center mt-0.5 px-space-xs py-0.5 rounded-md bg-surface-container-high text-primary w-fit font-bold truncate max-w-[170px]">
                  {isSuperAdmin
                    ? 'مدير المنصة العام'
                    : isCompanyAdmin
                    ? `مدير: ${companyBrandName}`
                    : `وسيط: ${companyBrandName}`}
                </span>
              </div>
            </Link>

            {/* Mobile close button */}
            <button
              onClick={() => setMobileSidebarOpen(false)}
              className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center p-2 rounded-xl text-on-surface-variant hover:bg-surface-container-low cursor-pointer"
              aria-label="إغلاق القائمة"
            >
              <span className="material-symbols-outlined text-[22px]">close</span>
            </button>
          </div>

          <div className="px-space-md mb-space-sm">
            <div className="h-px bg-surface-variant w-full" />
          </div>

          {/* Navigation Links */}
          <nav className="flex flex-col gap-space-xs px-space-md">
            {navLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => {
                  setMobileSidebarOpen(false);
                  if (item.tab) {
                    setCurrentSuperAdminTab(item.tab);
                    if (typeof window !== 'undefined') {
                      const url = new URL(window.location.href);
                      url.pathname = '/super-admin';
                      url.searchParams.set('tab', item.tab);
                      window.history.pushState({}, '', url.toString());
                      window.dispatchEvent(new PopStateEvent('popstate'));
                    }
                  }
                }}
                className={`flex items-center justify-between gap-space-md px-space-md min-h-[44px] py-2.5 rounded-xl transition-all group ${
                  item.active
                    ? 'bg-primary text-on-primary font-bold shadow-sm'
                    : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
                }`}
              >
                <div className="flex items-center gap-space-md min-w-0">
                  <span
                    className={`material-symbols-outlined text-[22px] transition-colors ${
                      item.active ? 'text-on-primary' : 'text-primary group-hover:text-primary-container'
                    }`}
                  >
                    {item.icon}
                  </span>
                  <span className="truncate">{item.label}</span>
                </div>
                {item.badge && (
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                      item.active
                        ? 'bg-primary-container text-on-primary-container'
                        : 'bg-surface-container-high text-primary'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </Link>
            ))}
          </nav>
        </div>

        {/* Sidebar Bottom Widgets */}
        <div className="p-space-md flex flex-col gap-space-md">
          {isSuperAdmin ? (
            /* Super Admin Platform Status Widget */
            <div className="bg-surface-container-low rounded-xl p-space-md shadow-sm border border-primary/20">
              <div className="flex items-center justify-between mb-space-xs">
                <span className="text-on-surface font-bold text-xs">
                  نطاق إدارة المنصة
                </span>
                <span className="text-success font-bold text-xs flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-success animate-pulse" />
                  نشط
                </span>
              </div>
              <p className="text-on-surface-variant mb-space-sm text-[11px] leading-relaxed">
                {companies.length} شركات عقارية • {users.filter((u) => u.role !== 'super_admin').length} مستخدمين ومديرين
              </p>
              <Link
                href="/super-admin?tab=companies"
                onClick={() => {
                  setMobileSidebarOpen(false);
                  setCurrentSuperAdminTab('companies');
                }}
                className="w-full min-h-[44px] py-2.5 px-space-md rounded-xl bg-primary hover:bg-primary-strong text-on-primary transition-all flex items-center justify-center gap-space-xs font-bold shadow-sm active:scale-95 text-xs cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">corporate_fare</span>
                لوحة إدارة الشركات
              </Link>
            </div>
          ) : isCompanyAdmin ? (
            /* Company Admin Management Widget */
            <div className="bg-surface-container-low rounded-xl p-space-md shadow-sm border border-primary/20">
              <div className="flex items-center justify-between mb-space-xs">
                <span className="text-on-surface font-bold text-xs truncate max-w-[140px]">
                  {currentCompany?.commercialName?.trim() || currentCompany?.name || currentUser.companyName || 'إدارة الشركة'}
                </span>
                <span className="text-primary font-bold text-xs">
                  {myUnits.length} وحدة
                </span>
              </div>
              <p className="text-on-surface-variant mb-space-sm text-[11px]">
                فريق الوسطاء: {companyUsers.filter((u) => u.role === 'user').length} وسيط معتمد
              </p>
              <Link
                href="/units/new"
                onClick={() => setMobileSidebarOpen(false)}
                className="w-full min-h-[44px] py-2.5 px-space-md rounded-xl bg-primary hover:bg-primary-strong text-on-primary transition-all flex items-center justify-center gap-space-xs font-bold shadow-sm active:scale-95 text-xs cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">add</span>
                إضافة وحدة جديدة للشركة
              </Link>
            </div>
          ) : (
            /* Broker Follow-ups Widget */
            <div className="bg-surface-container-low rounded-xl p-space-md shadow-sm">
              <div className="flex items-center justify-between mb-space-xs">
                <span className="text-on-surface font-bold text-xs">
                  متابعات عملائي الخاصة
                </span>
                <span className="text-primary font-bold text-xs">
                  {myCustomers.length} عميل
                </span>
              </div>
              <p className="text-on-surface-variant mb-space-md text-[11px]">
                {myCustomers.filter((c) => c.nextFollowupAt).length > 0
                  ? `لديك ${myCustomers.filter((c) => c.nextFollowupAt).length} مواعيد متابعة مستحقة اليوم`
                  : 'لا توجد مواعيد متابعة متأخرة اليوم'}
              </p>
              <Link
                href="/customers/new"
                onClick={() => setMobileSidebarOpen(false)}
                className="w-full min-h-[44px] py-2.5 px-space-md rounded-xl bg-primary hover:bg-primary-strong text-on-primary transition-all flex items-center justify-center gap-space-xs font-bold shadow-sm active:scale-95 text-xs cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">person_add</span>
                + إضافة عميل جديد
              </Link>
            </div>
          )}

          {/* Quick Logout */}
          <button
            onClick={() => {
              logout();
              router.replace('/login');
            }}
            className="flex items-center justify-center gap-space-xs min-h-[44px] py-2.5 px-space-md w-full rounded-xl text-on-surface-variant hover:text-error hover:bg-surface-container-low transition-colors cursor-pointer"
            type="button"
          >
            <span className="material-symbols-outlined text-[18px]">logout</span>
            تسجيل الخروج
          </button>
        </div>
      </aside>

      {/* TOP HEADER (h-16 on mobile, h-20 on desktop) */}
      <header className="fixed top-0 right-0 lg:right-72 left-0 h-16 lg:h-20 bg-surface/90 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.03)] z-40 px-3 sm:px-space-md lg:px-space-lg flex items-center justify-between gap-2 sm:gap-space-md border-b border-surface-container-high/40">
        {/* Right side: Mobile Menu Toggle & Fast Search */}
        <div className="flex items-center gap-2 sm:gap-3 flex-1 max-w-md">
          <button
            onClick={() => setMobileSidebarOpen(true)}
            className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center p-2 rounded-xl bg-surface-container-lowest text-on-surface shadow-sm hover:bg-surface-container-low cursor-pointer shrink-0"
            aria-label="القائمة"
          >
            <span className="material-symbols-outlined text-[22px] sm:text-[24px]">menu</span>
          </button>

          <div className="relative flex items-center w-full min-w-0">
            <span className="material-symbols-outlined absolute right-2.5 sm:right-space-md text-on-surface-variant text-[18px] sm:text-[20px] pointer-events-none">
              search
            </span>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={
                isSuperAdmin
                  ? 'بحث في الشركات أو المستخدمين...'
                  : isCompanyAdmin
                  ? 'بحث في وحدات الشركة أو كود الوحدة...'
                  : 'بحث بالوحدات أو العملاء...'
              }
              className="w-full border border-outline-variant bg-surface-container-lowest rounded-xl py-2 sm:py-space-sm pr-9 sm:pr-11 pl-7 sm:pl-space-md text-on-surface placeholder:text-outline font-semibold focus:outline-none focus:ring-2 focus:ring-primary shadow-xs text-xs truncate transition"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute left-0 top-0 bottom-0 min-w-[44px] min-h-[44px] flex items-center justify-center text-outline hover:text-on-surface text-sm cursor-pointer"
                aria-label="مسح البحث"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* Left side actions: Buttons, Notifications, User Avatar */}
        <div className="flex items-center gap-space-sm lg:gap-space-md">
          {/* Action button in header for Company Admin */}
          {isCompanyAdmin && (
            <Link
              href="/units/new"
              className="hidden sm:flex items-center gap-space-xs px-space-md py-space-sm rounded-xl bg-primary hover:bg-primary-strong text-on-primary font-bold transition-all shadow-sm active:scale-95 text-xs cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">add</span>
              + إضافة وحدة للشركة
            </Link>
          )}

          {/* Action button in header for Broker */}
          {isBroker && (
            <Link
              href="/customers/new"
              className="hidden sm:flex items-center gap-space-xs px-space-md py-space-sm rounded-xl bg-primary hover:bg-primary-strong text-on-primary font-bold transition-all shadow-sm active:scale-95 text-xs cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">person_add</span>
              + عميل جديد
            </Link>
          )}

          {/* Notifications button (ONLY for Brokers follow-ups) */}
          {isBroker && (() => {
            const privateDue = myCustomers
              .filter((c) => Boolean(c.nextFollowupAt))
              .map((c) => ({
                id: `private-${c.id}`,
                origin: 'private' as const,
                name: c.name,
                nextFollowupAt: c.nextFollowupAt!,
                subtitle:
                  c.notes ||
                  (c.budget
                    ? `${(c.budget / 1000000).toFixed(1)} مليون ج.م`
                    : 'متابعة دورية'),
                href: `/customers?q=${encodeURIComponent(c.name)}`,
              }));
            const companyDue = dueCompanyLeads
              .filter((l) => Boolean(l.nextFollowupAt))
              .map((l) => ({
                id: `lead-${l.id}`,
                origin: 'company_lead' as const,
                name: l.name,
                nextFollowupAt: l.nextFollowupAt!,
                subtitle: l.notes || l.campaignName || 'متابعة ليد شركة مهتم',
                href: '/customers?origin=company_lead',
              }));
            const combinedDue = [...privateDue, ...companyDue].sort(
              (a, b) =>
                new Date(a.nextFollowupAt).getTime() -
                new Date(b.nextFollowupAt).getTime()
            );

            return (
              <div className="relative">
                <button
                  onClick={() => {
                    setNotifDropdownOpen(!notifDropdownOpen);
                    setProfileDropdownOpen(false);
                  }}
                  className="relative min-w-[44px] min-h-[44px] p-2 rounded-xl bg-surface-container-lowest hover:bg-surface-container-low text-on-surface transition-colors shadow-sm flex items-center justify-center cursor-pointer"
                  type="button"
                  aria-label="التنبيهات"
                >
                  <span className="material-symbols-outlined text-[22px] text-on-surface-variant">
                    notifications
                  </span>
                  {combinedDue.length > 0 && (
                    <span className="absolute -top-1 -left-1 px-1.5 py-0.5 rounded-full bg-secondary text-on-secondary text-[10px] font-bold">
                      {combinedDue.length}
                    </span>
                  )}
                </button>

                {/* Notification Dropdown */}
                {notifDropdownOpen && (
                  <div className="fixed top-16 sm:top-20 inset-x-3 sm:inset-x-auto sm:left-4 sm:w-80 max-w-sm sm:max-w-none bg-surface-container-lowest rounded-2xl shadow-xl border border-surface-container-high p-3 z-50 animate-in fade-in zoom-in-95">
                    <div className="flex items-center justify-between pb-2 border-b border-surface-container-high mb-2">
                      <span className="font-bold text-sm text-on-surface">إشعارات المتابعات</span>
                      <span className="text-xs text-primary font-bold">
                        {combinedDue.length} مستحقة
                      </span>
                    </div>
                    <div className="space-y-2 max-h-64 overflow-y-auto">
                      {combinedDue.length > 0 ? (
                        combinedDue.map((item) => {
                          const f = formatArabicFollowupDate(item.nextFollowupAt);
                          return (
                            <Link
                              key={item.id}
                              href={item.href}
                              onClick={() => setNotifDropdownOpen(false)}
                              className="block p-2 rounded-xl bg-surface-container-low hover:bg-surface-container transition-colors text-right"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <p className="text-xs font-bold text-on-surface truncate">
                                    {item.name}
                                  </p>
                                  {item.origin === 'company_lead' && (
                                    <LeadOriginBadge origin="company_lead" className="shrink-0" />
                                  )}
                                </div>
                                <span className="text-[10px] text-primary font-semibold shrink-0">
                                  {f.dayName} • {f.formattedTime}
                                </span>
                              </div>
                              <p className="text-[11px] text-on-surface-variant truncate mt-0.5">
                                {item.subtitle}
                              </p>
                            </Link>
                          );
                        })
                      ) : (
                        <p className="text-xs text-on-surface-variant text-center py-4">
                          لا توجد مواعيد متابعة مستحقة لليوم
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* User Profile */}
          <div className="relative">
            <button
              onClick={() => {
                setProfileDropdownOpen(!profileDropdownOpen);
                setNotifDropdownOpen(false);
              }}
              className="flex items-center gap-space-sm pl-space-xs cursor-pointer min-w-[44px] min-h-[44px] p-1 rounded-xl hover:bg-surface-container-low transition-colors"
              aria-label="الملف الشخصي"
              type="button"
            >
              <div className="relative">
                <div className="w-9 h-9 rounded-full bg-primary-fixed text-primary flex items-center justify-center font-bold text-sm ring-2 ring-primary/20">
                  {currentUser.fullName.charAt(0)}
                </div>
                <span className="absolute bottom-0 left-0 w-2.5 h-2.5 rounded-full bg-primary ring-2 ring-surface-container-lowest" />
              </div>
              <div className="hidden md:flex flex-col text-right">
                <span className="text-on-surface font-bold leading-tight text-xs">
                  {currentUser.fullName}
                </span>
                <span className="text-on-surface-variant leading-tight text-[11px]">
                  {isSuperAdmin
                    ? 'مدير المنصة العام (Super Admin)'
                    : isCompanyAdmin
                    ? `مدير شركة ${currentCompany?.name || currentUser.companyName || ''}`
                    : `وسيط عقاري • ${currentCompany?.name || currentUser.companyName || ''}`}
                </span>
              </div>
            </button>

            {/* Profile Dropdown */}
            {profileDropdownOpen && (
              <div className="fixed top-16 sm:top-20 inset-x-3 sm:inset-x-auto sm:left-4 sm:w-72 max-w-sm sm:max-w-none bg-surface-container-lowest rounded-2xl shadow-xl border border-surface-container-high p-3 z-50 animate-in fade-in zoom-in-95">
                <div className="pb-3 border-b border-surface-container-high mb-2">
                  <p className="text-sm font-bold text-on-surface">{currentUser.fullName}</p>
                  <p className="text-xs text-on-surface-variant">@{currentUser.username}</p>
                  {currentUser.phone ? (
                    <div className="flex items-center gap-1.5 mt-1.5 text-xs font-bold text-primary bg-surface-container px-2.5 py-1 rounded-lg">
                      <span className="material-symbols-outlined text-[16px]">call</span>
                      <span dir="ltr">{currentUser.phone}</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 mt-1.5 text-[11px] font-bold text-on-warning-container bg-warning-container px-2 py-1 rounded-lg">
                      <span className="material-symbols-outlined text-[15px]">add_call</span>
                      <span>لم يُسجل رقم هاتف بعد</span>
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <button
                    onClick={() => {
                      setProfileDropdownOpen(false);
                      setIsProfileModalOpen(true);
                    }}
                    className="w-full min-h-[44px] flex items-center gap-2 px-3 py-2.5 rounded-xl text-right text-xs font-bold text-primary hover:bg-surface-container-low transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">manage_accounts</span>
                    تعديل الملف الشخصي ورقم الهاتف
                  </button>

                  <button
                    onClick={() => {
                      setProfileDropdownOpen(false);
                      resetAllData();
                    }}
                    className="w-full min-h-[44px] flex items-center gap-2 px-3 py-2.5 rounded-xl text-right text-xs font-bold text-on-surface-variant hover:bg-surface-container-low transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px] text-tertiary">restart_alt</span>
                    إعادة ضبط البيانات الافتراضية
                  </button>

                  <button
                    onClick={() => {
                      setProfileDropdownOpen(false);
                      logout();
                      router.replace('/login');
                    }}
                    className="w-full min-h-[44px] flex items-center gap-2 px-3 py-2.5 rounded-xl text-right text-xs font-bold text-error hover:bg-error-container/40 transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">logout</span>
                    تسجيل الخروج
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* MAIN CONTENT AREA */}
      <div className="pr-0 lg:pr-72 pt-16 lg:pt-20 flex-1 flex flex-col">
        <main className="flex-1 w-full max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 pb-[calc(env(safe-area-inset-bottom)+5.5rem)] lg:pb-8 overflow-x-hidden">{children}</main>
      </div>

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <nav
        aria-label="التنقل السريع للهاتف"
        className="lg:hidden fixed bottom-0 right-0 left-0 z-40 bg-surface/95 backdrop-blur-md border-t border-outline-variant shadow-[0_-2px_12px_rgba(0,0,0,0.06)] px-1 pt-1 pb-[max(0.375rem,env(safe-area-inset-bottom))] flex items-center justify-around"
      >
        {mobileBottomNavLinks.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => {
              if (item.tab) {
                setCurrentSuperAdminTab(item.tab);
                if (typeof window !== 'undefined') {
                  const url = new URL(window.location.href);
                  url.pathname = '/super-admin';
                  url.searchParams.set('tab', item.tab);
                  window.history.pushState({}, '', url.toString());
                  window.dispatchEvent(new PopStateEvent('popstate'));
                }
              }
            }}
            className={`flex flex-col items-center justify-center flex-1 py-1 px-1 rounded-xl transition-all select-none min-h-[48px] relative ${
              item.active
                ? 'text-primary font-bold'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <div className="relative flex items-center justify-center">
              <span
                className={`material-symbols-outlined text-[22px] transition-transform ${
                  item.active ? 'scale-110 text-primary' : 'text-on-surface-variant'
                }`}
              >
                {item.icon}
              </span>
              {item.badge && (
                <span className="absolute -top-1 -right-2 px-1.5 py-0.5 rounded-full bg-primary text-on-primary text-[9px] font-bold leading-tight shadow-xs">
                  {item.badge}
                </span>
              )}
            </div>
            <span
              className={`text-[10px] tracking-tight mt-0.5 truncate max-w-[64px] ${
                item.active ? 'font-bold text-primary' : 'font-medium'
              }`}
            >
              {item.label}
            </span>
            {item.active && (
              <span className="w-1.5 h-1.5 rounded-full bg-primary mt-0.5" />
            )}
          </Link>
        ))}
      </nav>

      <ProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
      />
    </div>
  );
}
