import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, handleApiError } from '@/lib/server/auth';
import { serverSupabase } from '@/lib/server/supabase';
import {
  CampaignLeadStatus,
  LeadBatchReportRow,
  LeadBrokerReportRow,
  LeadDailyTrendPoint,
  LeadPlatformReportRow,
  LeadReportData,
  LeadStatusCounts,
  getLeadPlatformLabel,
} from '@/lib/types';
import { createEmptyLeadStatusCounts } from '@/lib/lead-utils';

const SCAN_PAGE_SIZE = 1000;
const SCAN_MAX_ROWS = 50000;

function parseDateBound(raw: string | null, endOfDay: boolean): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return `${trimmed}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`;
  }
  const d = new Date(trimmed);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function calcRate(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 1000) / 10;
}

interface RawLeadReportRow {
  id: string;
  assigned_to: string | null;
  batch_id: string | null;
  source_platform: string;
  source_label: string | null;
  status: CampaignLeadStatus;
  next_followup_at: string | null;
  last_contacted_at: string | null;
  status_updated_at: string | null;
  created_at: string;
}

export async function GET(request: NextRequest) {
  try {
    const authUser = await requireAuth(request, ['super_admin', 'company_admin', 'admin']);
    const { searchParams } = new URL(request.url);

    let targetCompanyId: string | undefined;
    if (authUser.role === 'super_admin') {
      targetCompanyId = searchParams.get('companyId')?.trim() || undefined;
    } else {
      targetCompanyId = authUser.companyId || undefined;
      if (!targetCompanyId) {
        const empty: LeadReportData = {
          totalLeads: 0,
          unassignedCount: 0,
          contactedCount: 0,
          interestedCount: 0,
          overdueFollowupsCount: 0,
          dueTodayFollowupsCount: 0,
          contactedRate: 0,
          interestedRate: 0,
          statusCounts: createEmptyLeadStatusCounts(),
          byPlatform: [],
          byBroker: [],
          byBatch: [],
          dailyTrend: [],
          generatedAt: new Date().toISOString(),
        };
        return NextResponse.json({ success: true, data: empty });
      }
    }

    const dateFrom = parseDateBound(searchParams.get('dateFrom'), false);
    const dateTo = parseDateBound(searchParams.get('dateTo'), true);
    const platformParam = searchParams.get('platform')?.trim() || '';
    const batchIdParam = searchParams.get('batchId')?.trim() || '';
    const assignedToParam = searchParams.get('assignedTo')?.trim() || '';

    // جلب كل الليدز ضمن الفلاتر (مع تخطي سقف 1000 صف عبر .range)
    const leads: RawLeadReportRow[] = [];
    let offset = 0;
    while (offset < SCAN_MAX_ROWS) {
      let query = serverSupabase
        .from('campaign_leads')
        .select(
          'id, assigned_to, batch_id, source_platform, source_label, status, next_followup_at, last_contacted_at, status_updated_at, created_at'
        )
        .is('deleted_at', null);

      if (targetCompanyId) {
        query = query.eq('company_id', targetCompanyId);
      }
      if (dateFrom) {
        query = query.gte('created_at', dateFrom);
      }
      if (dateTo) {
        query = query.lte('created_at', dateTo);
      }
      if (platformParam && platformParam !== 'all') {
        query = query.eq('source_platform', platformParam);
      }
      if (batchIdParam && batchIdParam !== 'all') {
        query = query.eq('batch_id', batchIdParam);
      }
      if (assignedToParam && assignedToParam !== 'all') {
        if (assignedToParam === 'unassigned') {
          query = query.is('assigned_to', null);
        } else {
          query = query.eq('assigned_to', assignedToParam);
        }
      }

      const { data, error } = await query
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(offset, offset + SCAN_PAGE_SIZE - 1);

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }
      if (!data || data.length === 0) break;

      leads.push(...(data as RawLeadReportRow[]));
      if (data.length < SCAN_PAGE_SIZE) break;
      offset += SCAN_PAGE_SIZE;
    }

    // جلب أسماء الوسطاء في الشركة
    let brokersQuery = serverSupabase
      .from('profiles')
      .select('id, full_name, role')
      .eq('role', 'user');
    if (targetCompanyId) {
      brokersQuery = brokersQuery.eq('company_id', targetCompanyId);
    }
    const { data: brokersData } = await brokersQuery;
    const brokerNameMap = new Map<string, string>();
    for (const b of brokersData || []) {
      brokerNameMap.set(b.id, b.full_name);
    }

    // جلب بيانات الدفعات لعرض العناوين والتواريخ
    let batchesQuery = serverSupabase
      .from('lead_import_batches')
      .select('id, campaign_name, file_name, source_platform, source_label, created_at')
      .is('deleted_at', null);
    if (targetCompanyId) {
      batchesQuery = batchesQuery.eq('company_id', targetCompanyId);
    }
    const { data: batchesData } = await batchesQuery;
    const batchMetaMap = new Map<
      string,
      {
        id: string;
        campaign_name: string | null;
        file_name: string | null;
        source_platform: string;
        source_label: string | null;
        created_at: string;
      }
    >();
    for (const b of batchesData || []) {
      batchMetaMap.set(b.id, b);
    }

    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    const startOfTodayMs = startOfToday.getTime();
    const startOfTomorrowMs = startOfTodayMs + 24 * 60 * 60 * 1000;

    const statusCounts: LeadStatusCounts = createEmptyLeadStatusCounts();
    let unassignedCount = 0;
    let contactedCount = 0;
    let interestedCount = 0;
    let overdueFollowupsCount = 0;
    let dueTodayFollowupsCount = 0;

    const platformMap = new Map<
      string,
      { platform: string; platformLabel: string; total: number; statusCounts: LeadStatusCounts }
    >();

    const brokerMap = new Map<
      string,
      {
        userId: string | null;
        fullName: string;
        total: number;
        statusCounts: LeadStatusCounts;
        overdueFollowups: number;
        lastActivityAt?: string;
      }
    >();

    // إظهار كل الوسطاء حتى لو كان رصيدهم صفر عندما لا يوجد فلتر وسيط محدد
    if (!assignedToParam || assignedToParam === 'all') {
      for (const [bId, fullName] of brokerNameMap.entries()) {
        brokerMap.set(bId, {
          userId: bId,
          fullName,
          total: 0,
          statusCounts: createEmptyLeadStatusCounts(),
          overdueFollowups: 0,
        });
      }
    }

    const batchAggMap = new Map<
      string,
      {
        batchId: string;
        total: number;
        statusCounts: LeadStatusCounts;
      }
    >();

    const dailyMap = new Map<string, { date: string; count: number; interested: number }>();

    for (const lead of leads) {
      const status = lead.status in statusCounts ? lead.status : 'not_contacted';
      statusCounts[status] += 1;

      const isContacted = status !== 'not_contacted';
      if (isContacted) contactedCount += 1;
      if (status === 'interested') interestedCount += 1;
      if (!lead.assigned_to) unassignedCount += 1;

      let isOverdue = false;
      if (lead.next_followup_at && status !== 'not_interested') {
        const dueMs = new Date(lead.next_followup_at).getTime();
        if (!Number.isNaN(dueMs)) {
          if (dueMs < startOfTodayMs) {
            isOverdue = true;
            overdueFollowupsCount += 1;
          } else if (dueMs >= startOfTodayMs && dueMs < startOfTomorrowMs) {
            dueTodayFollowupsCount += 1;
          }
        }
      }

      // تجميع حسب المنصة
      const platformKey =
        lead.source_platform === 'other' && lead.source_label?.trim()
          ? `other:${lead.source_label.trim()}`
          : lead.source_platform;
      let pEntry = platformMap.get(platformKey);
      if (!pEntry) {
        pEntry = {
          platform: lead.source_platform,
          platformLabel: getLeadPlatformLabel(lead.source_platform, lead.source_label),
          total: 0,
          statusCounts: createEmptyLeadStatusCounts(),
        };
        platformMap.set(platformKey, pEntry);
      }
      pEntry.total += 1;
      pEntry.statusCounts[status] += 1;

      // تجميع حسب الوسيط
      const bKey = lead.assigned_to || '__unassigned__';
      let bEntry = brokerMap.get(bKey);
      if (!bEntry) {
        bEntry = {
          userId: lead.assigned_to,
          fullName: lead.assigned_to
            ? brokerNameMap.get(lead.assigned_to) || 'وسيط غير معروف'
            : 'غير موزع',
          total: 0,
          statusCounts: createEmptyLeadStatusCounts(),
          overdueFollowups: 0,
        };
        brokerMap.set(bKey, bEntry);
      }
      bEntry.total += 1;
      bEntry.statusCounts[status] += 1;
      if (isOverdue) bEntry.overdueFollowups += 1;

      const candidateActivity = lead.last_contacted_at || lead.status_updated_at || undefined;
      if (candidateActivity) {
        if (
          !bEntry.lastActivityAt ||
          new Date(candidateActivity).getTime() > new Date(bEntry.lastActivityAt).getTime()
        ) {
          bEntry.lastActivityAt = candidateActivity;
        }
      }

      // تجميع حسب الدفعة
      if (lead.batch_id) {
        let batchEntry = batchAggMap.get(lead.batch_id);
        if (!batchEntry) {
          batchEntry = {
            batchId: lead.batch_id,
            total: 0,
            statusCounts: createEmptyLeadStatusCounts(),
          };
          batchAggMap.set(lead.batch_id, batchEntry);
        }
        batchEntry.total += 1;
        batchEntry.statusCounts[status] += 1;
      }

      // الاتجاه اليومي حسب تاريخ الاستيراد
      const dayKey = (lead.created_at || '').slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) {
        let dayEntry = dailyMap.get(dayKey);
        if (!dayEntry) {
          dayEntry = { date: dayKey, count: 0, interested: 0 };
          dailyMap.set(dayKey, dayEntry);
        }
        dayEntry.count += 1;
        if (status === 'interested') dayEntry.interested += 1;
      }
    }

    const totalLeads = leads.length;

    const byPlatform: LeadPlatformReportRow[] = Array.from(platformMap.values())
      .map((entry) => {
        const pContacted = entry.total - entry.statusCounts.not_contacted;
        return {
          platform: entry.platform,
          platformLabel: entry.platformLabel,
          total: entry.total,
          contactedRate: calcRate(pContacted, entry.total),
          interestedRate: calcRate(entry.statusCounts.interested, entry.total),
          statusCounts: entry.statusCounts,
        };
      })
      .sort((a, b) => b.total - a.total);

    const byBroker: LeadBrokerReportRow[] = Array.from(brokerMap.values())
      .map((entry) => {
        const bContacted = entry.total - entry.statusCounts.not_contacted;
        return {
          userId: entry.userId,
          fullName: entry.fullName,
          total: entry.total,
          pending: entry.statusCounts.not_contacted,
          contacted: entry.statusCounts.contacted,
          interested: entry.statusCounts.interested,
          followUpLater: entry.statusCounts.follow_up_later,
          interestedElsewhere: entry.statusCounts.interested_elsewhere,
          noAnswer: entry.statusCounts.no_answer,
          notInterested: entry.statusCounts.not_interested,
          contactedRate: calcRate(bContacted, entry.total),
          interestedRate: calcRate(entry.statusCounts.interested, entry.total),
          overdueFollowups: entry.overdueFollowups,
          lastActivityAt: entry.lastActivityAt,
        };
      })
      .sort((a, b) => b.interested - a.interested || b.total - a.total);

    const byBatch: LeadBatchReportRow[] = Array.from(batchAggMap.values())
      .map((entry) => {
        const meta = batchMetaMap.get(entry.batchId);
        const bContacted = entry.total - entry.statusCounts.not_contacted;
        return {
          batchId: entry.batchId,
          campaignName: meta?.campaign_name || undefined,
          fileName: meta?.file_name || undefined,
          sourcePlatform: meta?.source_platform || 'other',
          platformLabel: meta
            ? getLeadPlatformLabel(meta.source_platform, meta.source_label)
            : 'غير محدد',
          createdAt: meta?.created_at || '',
          total: entry.total,
          contactedRate: calcRate(bContacted, entry.total),
          interestedRate: calcRate(entry.statusCounts.interested, entry.total),
          statusCounts: entry.statusCounts,
        };
      })
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    const dailyTrend: LeadDailyTrendPoint[] = Array.from(dailyMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-60);

    const report: LeadReportData = {
      totalLeads,
      unassignedCount,
      contactedCount,
      interestedCount,
      overdueFollowupsCount,
      dueTodayFollowupsCount,
      contactedRate: calcRate(contactedCount, totalLeads),
      interestedRate: calcRate(interestedCount, totalLeads),
      statusCounts,
      byPlatform,
      byBroker,
      byBatch,
      dailyTrend,
      generatedAt: now.toISOString(),
    };

    return NextResponse.json({ success: true, data: report });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
