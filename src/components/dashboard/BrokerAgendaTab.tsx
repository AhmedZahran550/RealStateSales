'use client';

import React, { useMemo, useState } from 'react';
import { CampaignLead, Customer, STAGE_CONFIG } from '@/lib/types';
import { buildLeadWhatsAppUrl } from '@/lib/lead-utils';
import { LeadOriginBadge, LeadPlatformChip } from '@/components/leads/LeadStatusBadge';
import { formatArabicFollowupDate } from '@/lib/date-utils';
import {
  Phone,
  MessageCircle,
  CheckCircle2,
  Clock,
  History,
  Sparkles,
  ArrowLeft,
  Search,
  UserPlus,
} from 'lucide-react';

interface BrokerAgendaTabProps {
  customers: Customer[];
  completedFollowups: Record<string, boolean>;
  onMarkDone: (id: string) => void;
  onSelectCustomer: (customer: Customer) => void;
  onNewCustomer: () => void;
  companyLeads?: CampaignLead[];
  onSelectCompanyLead?: (lead: CampaignLead) => void;
}

type AgendaItem =
  | {
      key: string;
      origin: 'private';
      name: string;
      phone: string;
      nextFollowupAt?: string;
      notes?: string;
      budget?: number;
      customer: Customer;
    }
  | {
      key: string;
      origin: 'company_lead';
      name: string;
      phone: string;
      nextFollowupAt?: string;
      notes?: string;
      lead: CampaignLead;
    };

export default function BrokerAgendaTab({
  customers,
  completedFollowups,
  onMarkDone,
  onSelectCustomer,
  onNewCustomer,
  companyLeads = [],
  onSelectCompanyLead,
}: BrokerAgendaTabProps) {
  const [filter, setFilter] = useState<'all' | 'due' | 'investor'>('all');
  const [search, setSearch] = useState('');

  const unifiedItems = useMemo<AgendaItem[]>(() => {
    const privateItems: AgendaItem[] = customers.map((c) => ({
      key: `private-${c.id}`,
      origin: 'private',
      name: c.name,
      phone: c.phone,
      nextFollowupAt: c.nextFollowupAt,
      notes: c.notes,
      budget: c.budget,
      customer: c,
    }));

    const dueCompanyItems: AgendaItem[] = companyLeads
      .filter((l) => l.status === 'interested' && Boolean(l.nextFollowupAt))
      .map((l) => ({
        key: `company-${l.id}`,
        origin: 'company_lead',
        name: l.name,
        phone: l.phone,
        nextFollowupAt: l.nextFollowupAt,
        notes: l.notes,
        lead: l,
      }));

    return [...privateItems, ...dueCompanyItems].sort((a, b) => {
      if (a.nextFollowupAt && b.nextFollowupAt) {
        return new Date(a.nextFollowupAt).getTime() - new Date(b.nextFollowupAt).getTime();
      }
      if (a.nextFollowupAt) return -1;
      if (b.nextFollowupAt) return 1;
      return 0;
    });
  }, [customers, companyLeads]);

  const followupsList = unifiedItems.filter((item) => {
    if (filter === 'investor') {
      if (item.origin !== 'private' || !item.budget || item.budget <= 0) return false;
    }
    if (filter === 'due') {
      if (!item.nextFollowupAt) return false;
      const f = formatArabicFollowupDate(item.nextFollowupAt);
      if (!f.isToday && !f.isOverdue) return false;
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      const matchName = item.name?.toLowerCase().includes(q);
      const matchPhone = item.phone?.includes(q);
      const matchNotes = item.notes?.toLowerCase().includes(q);
      return Boolean(matchName || matchPhone || matchNotes);
    }
    return true;
  });

  return (
    <div className="space-y-4">
      {/* Header and Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold shrink-0">
            <Clock className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-black text-on-surface">أجندة متابعات ومواعيد الاتصال</h2>
            <p className="text-[11px] text-on-surface-variant">
              تواصل فوري وسريع مع العملاء الخاصين وليدز الشركة المهتمة
            </p>
          </div>
        </div>

        {/* Filter Pills and Search */}
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:flex-initial min-w-[160px]">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالاسم أو الهاتف…"
              className="input-base text-xs py-2 pr-8 pl-3 w-full sm:w-48 min-h-[40px]"
            />
            <Search className="w-3.5 h-3.5 text-on-surface-variant absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          <div className="flex items-center gap-1 bg-surface-container-low p-1 rounded-xl border border-outline-variant/50 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer min-h-[36px] ${
                filter === 'all'
                  ? 'bg-primary text-on-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              الكل ({unifiedItems.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('due')}
              className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer min-h-[36px] ${
                filter === 'due'
                  ? 'bg-primary text-on-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              اليوم
            </button>
            <button
              type="button"
              onClick={() => setFilter('investor')}
              className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer min-h-[36px] ${
                filter === 'investor'
                  ? 'bg-primary text-on-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              مستثمرين
            </button>
          </div>
        </div>
      </div>

      {/* Cards List */}
      <div className="space-y-3">
        {followupsList.length > 0 ? (
          followupsList.map((item) => {
            if (item.origin === 'company_lead') {
              const lead = item.lead;
              const waUrl = buildLeadWhatsAppUrl(lead.phone, lead.name);
              const stageCfg = STAGE_CONFIG[lead.crmStage || 'lead'] || STAGE_CONFIG.lead;
              const f = lead.nextFollowupAt ? formatArabicFollowupDate(lead.nextFollowupAt) : null;

              return (
                <div
                  key={item.key}
                  className="rounded-2xl p-4 sm:p-5 transition-all border border-outline-variant/60 shadow-xs hover:shadow-sm bg-surface-container-lowest hover:border-primary/40"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-accent-purple-container text-on-accent-purple-container font-black text-sm flex items-center justify-center shrink-0">
                        {lead.name ? lead.name.charAt(0) : 'ل'}
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectCompanyLead?.(lead)}
                            className="text-sm font-black text-on-surface hover:text-primary transition cursor-pointer text-right"
                          >
                            {lead.name}
                          </button>
                          <LeadOriginBadge origin="company_lead" />
                          <LeadPlatformChip
                            platform={lead.sourcePlatform}
                            sourceLabel={lead.sourceLabel}
                          />
                          <span className="badge badge-neutral text-[10px]">
                            {stageCfg.label}
                          </span>
                        </div>

                        <p className="text-xs text-on-surface-variant line-clamp-1 mt-1">
                          {lead.notes || lead.campaignName || 'ليد شركة مهتم يحتاج متابعة'}
                        </p>

                        {lead.campaignName && (
                          <div className="flex items-center gap-1.5 mt-2 text-[11px] text-on-surface-variant bg-surface-container-low px-2.5 py-1 rounded-lg w-fit max-w-full">
                            <History className="w-3 h-3 text-primary shrink-0" />
                            <span className="truncate">
                              <strong>الحملة:</strong> {lead.campaignName}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    {f && (
                      <div
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold shrink-0 self-start sm:self-auto ${
                          f.isOverdue
                            ? 'bg-error-container text-on-error-container border-error/30'
                            : f.isToday
                            ? 'bg-warning-container text-on-warning-container border-warning/30'
                            : 'bg-surface-container-low border-outline-variant/40 text-on-surface'
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>{`${f.dayName} • ${f.formattedTime}`}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mt-4 pt-3 border-t border-outline-variant/40">
                    <div className="flex items-center gap-2 flex-wrap">
                      <a
                        href={`tel:${lead.phone}`}
                        className="btn-tonal px-3 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 min-h-[40px]"
                      >
                        <Phone className="w-3.5 h-3.5 text-primary" />
                        <span dir="ltr" className="font-mono">{lead.phone}</span>
                      </a>

                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="px-3 py-2 rounded-xl bg-success-container hover:bg-success-container/70 text-on-success-container text-xs font-bold inline-flex items-center justify-center gap-1.5 transition min-h-[40px]"
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-success" />
                          <span>واتساب مباشر</span>
                        </a>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectCompanyLead?.(lead)}
                        className="btn-primary px-4 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 min-h-[40px] flex-1 sm:flex-initial"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>تحديث الحالة والمتابعة</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onSelectCompanyLead?.(lead)}
                        className="btn-tonal p-2.5 min-h-[40px] min-w-[40px] flex items-center justify-center"
                        title="تحديث الليد"
                        aria-label="تحديث الليد"
                      >
                        <ArrowLeft className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            }

            const lead = item.customer;
            const isDone = completedFollowups[lead.id];
            const waUrl = buildLeadWhatsAppUrl(lead.whatsapp || lead.phone, lead.name);
            const stageCfg = STAGE_CONFIG[lead.stage] || STAGE_CONFIG.lead;

            return (
              <div
                key={item.key}
                className={`rounded-2xl p-4 sm:p-5 transition-all border border-outline-variant/60 shadow-xs hover:shadow-sm ${
                  isDone
                    ? 'opacity-60 bg-surface-container-low'
                    : 'bg-surface-container-lowest hover:border-primary/40'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  {/* Lead Info */}
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary font-black text-sm flex items-center justify-center shrink-0">
                      {lead.name ? lead.name.charAt(0) : 'ع'}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSelectCustomer(lead)}
                          className="text-sm font-black text-on-surface hover:text-primary transition cursor-pointer text-right"
                        >
                          {lead.name}
                        </button>

                        <LeadOriginBadge origin="private" />

                        <span className="badge badge-neutral text-[10px]">
                          {stageCfg.label}
                        </span>

                        {lead.budget && lead.budget > 0 ? (
                          <span className="badge badge-success text-[10px] font-mono">
                            الميزانية: {(lead.budget / 1_000_000).toFixed(1)} مليون ج.م
                          </span>
                        ) : null}
                      </div>

                      <p className="text-xs text-on-surface-variant line-clamp-1 mt-1">
                        {lead.notes || 'اهتمام بوحدات الحي المتميز والفرص الاستثمارية'}
                      </p>

                      {/* Last note summary */}
                      <div className="flex items-center gap-1.5 mt-2 text-[11px] text-on-surface-variant bg-surface-container-low px-2.5 py-1 rounded-lg w-fit max-w-full">
                        <History className="w-3 h-3 text-primary shrink-0" />
                        <span className="line-clamp-1">
                          <strong>آخر تفاعل:</strong>{' '}
                          {lead.activities?.[0]?.note || lead.notes || 'عميل مسجل في قاعدة البيانات'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Date & Time Badge */}
                  <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-container-low border border-outline-variant/40 text-xs font-bold text-on-surface shrink-0 self-start sm:self-auto">
                    <Clock className="w-3.5 h-3.5 text-primary" />
                    <span>
                      {lead.nextFollowupAt
                        ? (() => {
                            const f = formatArabicFollowupDate(lead.nextFollowupAt);
                            return `${f.dayName} • ${f.formattedTime}`;
                          })()
                        : 'متابعة مرنة'}
                    </span>
                  </div>
                </div>

                {/* Direct Action Buttons */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mt-4 pt-3 border-t border-outline-variant/40">
                  <div className="flex items-center gap-2 flex-wrap">
                    <a
                      href={`tel:${lead.phone}`}
                      className="btn-tonal px-3 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 min-h-[40px]"
                    >
                      <Phone className="w-3.5 h-3.5 text-primary" />
                      <span dir="ltr" className="font-mono">{lead.phone}</span>
                    </a>

                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-2 rounded-xl bg-success-container hover:bg-success-container/70 text-on-success-container text-xs font-bold inline-flex items-center justify-center gap-1.5 transition min-h-[40px]"
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-success" />
                        <span>واتساب مباشر</span>
                      </a>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isDone}
                      onClick={() => onMarkDone(lead.id)}
                      className={`btn-primary px-4 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 min-h-[40px] flex-1 sm:flex-initial ${
                        isDone ? 'opacity-60 cursor-default pointer-events-none' : ''
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{isDone ? 'تم التواصل وتحديث المرحلة' : 'تم الاتصال وتحديد موعد'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectCustomer(lead)}
                      className="btn-tonal p-2.5 min-h-[40px] min-w-[40px] flex items-center justify-center"
                      title="فتح ملف العميل الكامل"
                      aria-label="فتح ملف العميل الكامل"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        ) : (
          <div className="empty-state p-8 rounded-2xl bg-surface-container-low border border-dashed border-outline-variant text-center flex flex-col items-center justify-center">
            <div className="empty-state-icon mx-auto w-12 h-12 rounded-2xl bg-success-container text-success flex items-center justify-center mb-3">
              <Sparkles className="w-6 h-6" />
            </div>
            <h3 className="empty-state-title text-sm font-black text-on-surface">رائع! لا توجد متابعات متأخرة حالياً</h3>
            <p className="empty-state-hint text-xs text-on-surface-variant max-w-sm mt-1">
              أتممت مواعيد الاتصال بنجاح، يمكنك تسجيل عميل جديد أو مشاركة العروض المتاحة مع المشترين.
            </p>
            <button
              type="button"
              onClick={onNewCustomer}
              className="btn-primary mt-4 px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 min-h-[40px]"
            >
              <UserPlus className="w-4 h-4" />
              <span>+ تسجيل عميل جديد الآن</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
