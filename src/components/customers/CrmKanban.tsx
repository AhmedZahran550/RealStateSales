'use client';

import React from 'react';
import { Customer, CustomerStage, STAGE_CONFIG } from '@/lib/types';
import { buildLeadWhatsAppUrl } from '@/lib/lead-utils';
import { LeadOriginBadge, LeadPlatformChip } from '@/components/leads/LeadStatusBadge';
import {
  MessageCircle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
} from 'lucide-react';
import { formatArabicFollowupDate } from '@/lib/date-utils';

export interface CrmKanbanMeta {
  origin: 'private' | 'company_lead';
  platform?: string;
  sourceLabel?: string;
}

export interface CrmKanbanProps {
  customers: Customer[];
  onSelectCustomer: (customer: Customer) => void;
  onMoveStage: (customerId: string, nextStage: CustomerStage) => void;
  metaById?: Record<string, CrmKanbanMeta>;
}

const STAGES_ORDER: CustomerStage[] = [
  'lead',
  'asking',
  'viewed',
  'negotiating',
  'reserved',
  'closed',
  'lost',
];

export default function CrmKanban({
  customers,
  onSelectCustomer,
  onMoveStage,
  metaById,
}: CrmKanbanProps) {
  return (
    <div className="flex gap-3 sm:gap-4 overflow-x-auto pb-6 pt-2 select-none min-h-[520px] snap-x snap-mandatory scroll-smooth">
      {STAGES_ORDER.map((stageKey, stageIdx) => {
        const stageConfig = STAGE_CONFIG[stageKey];
        const stageCustomers = customers.filter((c) => c.stage === stageKey);

        const prevStage = stageIdx > 0 ? STAGES_ORDER[stageIdx - 1] : null;
        const nextStage = stageIdx < STAGES_ORDER.length - 1 ? STAGES_ORDER[stageIdx + 1] : null;

        return (
          <div
            key={stageKey}
            className="w-[85vw] max-w-xs sm:w-80 snap-center sm:snap-align-none flex-shrink-0 flex flex-col bg-surface-container/70 rounded-3xl p-3.5 border border-outline-variant/80"
          >
            {/* Column Header */}
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-outline-variant px-1">
              <div className="flex items-center gap-2 min-w-0">
                <span className={`w-3 h-3 rounded-full shrink-0 ${stageConfig.bg} border-2 ${stageConfig.border}`} />
                <h4 className="font-extrabold text-sm text-on-surface truncate">
                  {stageConfig.label}
                </h4>
              </div>
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-surface-container-lowest text-on-surface-variant border border-outline-variant shrink-0">
                {stageCustomers.length}
              </span>
            </div>

            {/* Cards List */}
            <div className="flex-1 space-y-3 overflow-y-auto max-h-[680px] pr-0.5">
              {stageCustomers.length === 0 ? (
                <div className="text-center py-10 px-4 border border-dashed border-outline-variant rounded-2xl">
                  <p className="text-xs text-on-surface-variant">لا يوجد عملاء في هذه المرحلة</p>
                </div>
              ) : (
                stageCustomers.map((cust) => {
                  const meta = metaById?.[cust.id];
                  const origin = meta?.origin ?? 'private';
                  const waUrl = buildLeadWhatsAppUrl(cust.whatsapp || cust.phone, cust.name);

                  return (
                    <div
                      key={`${origin}-${cust.id}`}
                      onClick={() => onSelectCustomer(cust)}
                      className="bg-surface-container-lowest rounded-2xl p-4 border border-outline-variant shadow-sm hover:shadow-md hover:border-primary/40 transition-all cursor-pointer group"
                    >
                      {/* Origin & Platform Badges */}
                      <div className="flex items-center flex-wrap gap-1.5 mb-2">
                        <LeadOriginBadge origin={origin} />
                        {origin === 'company_lead' && meta?.platform && (
                          <LeadPlatformChip
                            platform={meta.platform}
                            sourceLabel={meta.sourceLabel}
                          />
                        )}
                      </div>

                      {/* Customer Name & Budget */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h5 className="font-bold text-sm text-on-surface group-hover:text-primary transition truncate">
                            {cust.name}
                          </h5>
                          {origin !== 'company_lead' && (
                            <span className="text-[11px] text-on-surface-variant block mt-0.5 truncate">
                              {cust.source || 'إعلان'}
                            </span>
                          )}
                          {origin === 'company_lead' && cust.source && (
                            <span className="text-[11px] text-on-surface-variant block mt-0.5 truncate">
                              {cust.source}
                            </span>
                          )}
                        </div>
                        {cust.budget && (
                          <span className="text-xs font-black text-on-warning-container bg-warning-container px-2 py-0.5 rounded-lg border border-warning/30 shrink-0">
                            {(cust.budget / 1000000).toFixed(1)} م
                          </span>
                        )}
                      </div>

                      {/* Phone & WhatsApp */}
                      <div className="mt-3 flex items-center justify-between text-xs text-on-surface-variant">
                        <span className="font-mono text-[11px]" dir="ltr">{cust.phone}</span>
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="p-2 -m-1 rounded-lg text-success hover:bg-success-container transition min-w-[36px] min-h-[36px] flex items-center justify-center"
                            title="واتساب مباشر"
                            aria-label="واتساب مباشر"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </a>
                        )}
                      </div>

                      {/* Followup notice with Arabic Day Name */}
                      {cust.nextFollowupAt ? (
                        (() => {
                          const followup = formatArabicFollowupDate(cust.nextFollowupAt);
                          return (
                            <div
                              className={`mt-2.5 flex items-center justify-between gap-1 text-[10px] font-bold px-2 py-1.5 rounded-lg ${
                                followup.isOverdue
                                  ? 'bg-error-container text-on-error-container'
                                  : followup.isToday
                                  ? 'bg-warning-container text-on-warning-container'
                                  : 'bg-success-container text-on-success-container'
                              }`}
                            >
                              <div className="flex items-center gap-1 min-w-0">
                                <Calendar className="w-3 h-3 shrink-0" />
                                <span className="truncate">
                                  <strong>{followup.dayName}</strong> ({followup.formattedDate}) • {followup.formattedTime}
                                </span>
                              </div>
                              <span className="shrink-0">
                                {followup.isOverdue ? 'متأخرة' : followup.isToday ? 'اليوم' : 'مجدولة'}
                              </span>
                            </div>
                          );
                        })()
                      ) : (
                        <div className="mt-2 text-[10px] text-on-surface-variant font-medium px-1 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>بدون موعد متابعة</span>
                        </div>
                      )}

                      {/* Stage Shift Buttons */}
                      <div className="mt-3 pt-2.5 border-t border-outline-variant flex items-center justify-between">
                        {prevStage ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onMoveStage(cust.id, prevStage);
                            }}
                            className="text-[11px] text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low px-2 py-1 rounded-lg min-h-[34px] flex items-center gap-0.5 font-semibold cursor-pointer"
                            title={`رجوع إلى ${STAGE_CONFIG[prevStage].label}`}
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                            السابق
                          </button>
                        ) : (
                          <span />
                        )}

                        {nextStage && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onMoveStage(cust.id, nextStage);
                            }}
                            className="text-[11px] text-primary hover:bg-surface-container-low px-2 py-1 rounded-lg min-h-[34px] font-bold flex items-center gap-0.5 cursor-pointer"
                            title={`نقل إلى ${STAGE_CONFIG[nextStage].label}`}
                          >
                            التالي
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
