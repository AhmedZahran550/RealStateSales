import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, handleApiError } from '@/lib/server/auth';
import { serverSupabase } from '@/lib/server/supabase';
import {
  CampaignLead,
  CampaignLeadStatus,
  LEAD_STATUS_ORDER,
  LeadStatusCounts,
} from '@/lib/types';
import { createEmptyLeadStatusCounts } from '@/lib/lead-utils';

const MAX_LIMIT = 200;
const DEFAULT_LIMIT = 50;
const STATUS_SCAN_PAGE_SIZE = 1000;
const STATUS_SCAN_MAX_ROWS = 50000;

function sanitizeSearchTerm(raw: string): string {
  // منع حقن فواصل أو أقواس تكسر صيغة .or() في PostgREST
  return raw.replace(/[,()*%\\]/g, ' ').replace(/\s+/g, ' ').trim();
}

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

function isAdminRole(role: string): boolean {
  return role === 'super_admin' || role === 'company_admin' || role === 'admin';
}

interface LeadDbRow {
  id: string;
  company_id: string;
  batch_id: string | null;
  assigned_to: string | null;
  name: string;
  phone: string;
  phone_normalized: string;
  email: string | null;
  source_platform: string;
  source_label: string | null;
  campaign_name: string | null;
  status: CampaignLeadStatus;
  crm_stage: CampaignLead['crmStage'] | null;
  next_followup_at: string | null;
  other_location: string | null;
  notes: string | null;
  extra_data: Record<string, string> | null;
  last_contacted_at: string | null;
  status_updated_at: string | null;
  created_at: string;
  updated_at: string;
  profiles?: { id: string; full_name: string } | null;
  lead_import_batches?: { id: string; file_name: string | null } | null;
}

interface FilterableLeadQuery {
  is(column: string, value: null): FilterableLeadQuery;
  eq(column: string, value: string): FilterableLeadQuery;
  neq(column: string, value: string): FilterableLeadQuery;
  gte(column: string, value: string): FilterableLeadQuery;
  lte(column: string, value: string): FilterableLeadQuery;
  lt(column: string, value: string): FilterableLeadQuery;
  or(filters: string): FilterableLeadQuery;
}

function mapLeadRow(row: LeadDbRow): CampaignLead {
  return {
    id: row.id,
    companyId: row.company_id,
    batchId: row.batch_id || undefined,
    assignedTo: row.assigned_to || undefined,
    assignedToName: row.profiles?.full_name || undefined,
    name: row.name,
    phone: row.phone,
    phoneNormalized: row.phone_normalized,
    email: row.email || undefined,
    sourcePlatform: row.source_platform,
    sourceLabel: row.source_label || undefined,
    campaignName: row.campaign_name || undefined,
    batchFileName: row.lead_import_batches?.file_name || undefined,
    status: row.status as CampaignLeadStatus,
    crmStage: row.crm_stage || 'lead',
    nextFollowupAt: row.next_followup_at || undefined,
    otherLocation: row.other_location || undefined,
    notes: row.notes || undefined,
    extraData:
      row.extra_data && typeof row.extra_data === 'object' && !Array.isArray(row.extra_data)
        ? row.extra_data
        : {},
    lastContactedAt: row.last_contacted_at || undefined,
    statusUpdatedAt: row.status_updated_at || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function GET(request: NextRequest) {
  try {
    const authUser = await requireAuth(request, ['super_admin', 'company_admin', 'admin', 'user']);
    const { searchParams } = new URL(request.url);
    const admin = isAdminRole(authUser.role);

    // تحديد الشركة بصرامة: لا يُقبل companyId من المتصفح إلا لمدير المنصة
    let targetCompanyId: string | undefined;
    if (authUser.role === 'super_admin') {
      targetCompanyId = searchParams.get('companyId')?.trim() || undefined;
    } else {
      targetCompanyId = authUser.companyId || undefined;
      if (!targetCompanyId) {
        return NextResponse.json({
          success: true,
          data: {
            leads: [],
            total: 0,
            page: 1,
            limit: DEFAULT_LIMIT,
            totalPages: 1,
            statusCounts: createEmptyLeadStatusCounts(),
          },
        });
      }
    }

    const statusParam = searchParams.get('status')?.trim() || '';
    const platformParam = searchParams.get('platform')?.trim() || '';
    const batchIdParam = searchParams.get('batchId')?.trim() || '';
    const assignedToParam = searchParams.get('assignedTo')?.trim() || '';
    const followupParam = searchParams.get('followup')?.trim() || '';
    const searchParam = sanitizeSearchTerm(searchParams.get('search') || '');
    const dateFrom = parseDateBound(searchParams.get('dateFrom'), false);
    const dateTo = parseDateBound(searchParams.get('dateTo'), true);
    const sortParam = searchParams.get('sort')?.trim() || 'newest';

    const page = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);
    const rawLimit = Number.parseInt(searchParams.get('limit') || String(DEFAULT_LIMIT), 10) || DEFAULT_LIMIT;
    const limit = Math.min(MAX_LIMIT, Math.max(1, rawLimit));
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    const startOfTomorrow = new Date(startOfToday.getTime() + 24 * 60 * 60 * 1000);

    const applyCommonFilters = <T,>(q: T, includeStatus: boolean): T => {
      let query = q as unknown as FilterableLeadQuery;
      query = query.is('deleted_at', null);

      if (targetCompanyId) {
        query = query.eq('company_id', targetCompanyId);
      }

      // عزل الوسطاء بصرامة: الوسيط يرى الليدز المسندة إليه فقط مهما أرسل في الاستعلام
      if (!admin) {
        query = query.eq('assigned_to', authUser.sub);
      } else if (assignedToParam && assignedToParam !== 'all') {
        if (assignedToParam === 'unassigned') {
          query = query.is('assigned_to', null);
        } else {
          query = query.eq('assigned_to', assignedToParam);
        }
      }

      if (includeStatus && statusParam && statusParam !== 'all') {
        if (LEAD_STATUS_ORDER.includes(statusParam as CampaignLeadStatus)) {
          query = query.eq('status', statusParam);
        }
      }

      if (platformParam && platformParam !== 'all') {
        query = query.eq('source_platform', platformParam);
      }

      if (batchIdParam && batchIdParam !== 'all') {
        query = query.eq('batch_id', batchIdParam);
      }

      if (dateFrom) {
        query = query.gte('created_at', dateFrom);
      }

      if (dateTo) {
        query = query.lte('created_at', dateTo);
      }

      if (followupParam === 'overdue') {
        query = query
          .neq('status', 'not_interested')
          .lt('next_followup_at', startOfToday.toISOString());
      } else if (followupParam === 'today') {
        query = query
          .neq('status', 'not_interested')
          .gte('next_followup_at', startOfToday.toISOString())
          .lt('next_followup_at', startOfTomorrow.toISOString());
      } else if (followupParam === 'upcoming') {
        query = query.gte('next_followup_at', startOfTomorrow.toISOString());
      } else if (followupParam === 'none') {
        query = query.is('next_followup_at', null);
      }

      if (searchParam) {
        const pattern = `%${searchParam}%`;
        query = query.or(
          `name.ilike.${pattern},phone.ilike.${pattern},phone_normalized.ilike.${pattern},email.ilike.${pattern},campaign_name.ilike.${pattern},source_label.ilike.${pattern},notes.ilike.${pattern},other_location.ilike.${pattern}`
        );
      }

      return query as unknown as T;
    };

    // استعلام البيانات مع الفرز والصفحات
    let dataQuery = applyCommonFilters(
      serverSupabase.from('campaign_leads').select(
        `
        *,
        profiles:assigned_to (id, full_name),
        lead_import_batches:batch_id (id, file_name)
        `,
        { count: 'exact' }
      ),
      true
    );

    switch (sortParam) {
      case 'oldest':
        dataQuery = dataQuery
          .order('created_at', { ascending: true })
          .order('id', { ascending: true });
        break;
      case 'followup_asc':
        dataQuery = dataQuery
          .order('next_followup_at', { ascending: true, nullsFirst: false })
          .order('created_at', { ascending: false })
          .order('id', { ascending: true });
        break;
      case 'status':
        dataQuery = dataQuery
          .order('status', { ascending: true })
          .order('created_at', { ascending: false })
          .order('id', { ascending: true });
        break;
      case 'platform':
        dataQuery = dataQuery
          .order('source_platform', { ascending: true })
          .order('created_at', { ascending: false })
          .order('id', { ascending: true });
        break;
      case 'newest':
      default:
        dataQuery = dataQuery
          .order('created_at', { ascending: false })
          .order('id', { ascending: true });
        break;
    }

    const { data: rows, error, count } = await dataQuery.range(from, to);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    // حساب ملخص أعداد الحالات على كامل النطاق (بغض النظر عن فلتر الحالة المختار حالياً)
    const statusCounts: LeadStatusCounts = createEmptyLeadStatusCounts();
    let offset = 0;
    while (offset < STATUS_SCAN_MAX_ROWS) {
      const scanQuery = applyCommonFilters(
        serverSupabase.from('campaign_leads').select('status'),
        false
      )
        .order('id', { ascending: true })
        .range(offset, offset + STATUS_SCAN_PAGE_SIZE - 1);

      const { data: scanRows, error: scanError } = await scanQuery;
      if (scanError) {
        console.error('[leads] statusCounts scan failed:', scanError.message);
        return NextResponse.json({ success: false, error: scanError.message }, { status: 500 });
      }
      if (!scanRows || scanRows.length === 0) break;

      for (const item of scanRows as Array<{ status: CampaignLeadStatus }>) {
        if (item.status in statusCounts) {
          statusCounts[item.status] += 1;
        }
      }

      if (scanRows.length < STATUS_SCAN_PAGE_SIZE) break;
      offset += STATUS_SCAN_PAGE_SIZE;
    }

    const total = count ?? (rows?.length || 0);
    const totalPages = Math.max(1, Math.ceil(total / limit));

    return NextResponse.json({
      success: true,
      data: {
        leads: ((rows || []) as unknown as LeadDbRow[]).map(mapLeadRow),
        total,
        page,
        limit,
        totalPages,
        statusCounts,
      },
    });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
