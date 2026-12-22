import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, handleApiError } from '@/lib/server/auth';
import { serverSupabase } from '@/lib/server/supabase';
import {
  CampaignLeadStatus,
  LeadDistributionEntry,
  LeadImportBatch,
  LeadStatusCounts,
} from '@/lib/types';
import { createEmptyLeadStatusCounts } from '@/lib/lead-utils';

const BATCH_IN_CHUNK_SIZE = 100;
const SCAN_PAGE_SIZE = 1000;
const SCAN_MAX_ROWS = 50000;

interface BatchDbRow {
  id: string;
  company_id: string;
  uploaded_by: string | null;
  source_platform: string;
  source_label: string | null;
  campaign_name: string | null;
  file_name: string | null;
  default_notes: string | null;
  total_rows: number;
  imported_count: number;
  skipped_duplicates_count: number;
  skipped_invalid_count: number;
  distribution_summary: LeadDistributionEntry[] | null;
  created_at: string;
  profiles?: { full_name: string } | null;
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
        return NextResponse.json({ success: true, data: [] });
      }
    }

    let query = serverSupabase
      .from('lead_import_batches')
      .select(
        `
        *,
        profiles:uploaded_by (full_name)
        `
      )
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (targetCompanyId) {
      query = query.eq('company_id', targetCompanyId);
    }

    const { data: rows, error } = await query;
    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    const batchRows = (rows || []) as unknown as BatchDbRow[];
    const batchIds = batchRows.map((b) => b.id);
    const countsByBatch = new Map<string, LeadStatusCounts>();

    for (const batchId of batchIds) {
      countsByBatch.set(batchId, createEmptyLeadStatusCounts());
    }

    // جلب عدادات الحالات الحية لكل دفعة على دفعات دون الوقوع في حد 1000 صف
    for (let i = 0; i < batchIds.length; i += BATCH_IN_CHUNK_SIZE) {
      const chunk = batchIds.slice(i, i + BATCH_IN_CHUNK_SIZE);
      let offset = 0;
      while (offset < SCAN_MAX_ROWS) {
        let leadsQuery = serverSupabase
          .from('campaign_leads')
          .select('batch_id, status')
          .is('deleted_at', null)
          .in('batch_id', chunk);

        if (targetCompanyId) {
          leadsQuery = leadsQuery.eq('company_id', targetCompanyId);
        }

        const { data: leadRows, error: leadsErr } = await leadsQuery
          .order('id', { ascending: true })
          .range(offset, offset + SCAN_PAGE_SIZE - 1);

        if (leadsErr) {
          console.error('[leads/batches] status scan failed:', leadsErr.message);
          return NextResponse.json({ success: false, error: leadsErr.message }, { status: 500 });
        }
        if (!leadRows || leadRows.length === 0) break;

        for (const lr of leadRows as Array<{ batch_id: string | null; status: CampaignLeadStatus }>) {
          if (!lr.batch_id) continue;
          const counts = countsByBatch.get(lr.batch_id);
          if (counts && lr.status in counts) {
            counts[lr.status] += 1;
          }
        }

        if (leadRows.length < SCAN_PAGE_SIZE) break;
        offset += SCAN_PAGE_SIZE;
      }
    }

    const batches: LeadImportBatch[] = batchRows.map((b) => {
      const statusCounts = countsByBatch.get(b.id) || createEmptyLeadStatusCounts();
      const activeLeadsCount = Object.values(statusCounts).reduce((sum, n) => sum + n, 0);
      const summary: LeadDistributionEntry[] = Array.isArray(b.distribution_summary)
        ? b.distribution_summary
        : [];

      return {
        id: b.id,
        companyId: b.company_id,
        uploadedBy: b.uploaded_by || undefined,
        uploadedByName: b.profiles?.full_name || undefined,
        sourcePlatform: b.source_platform,
        sourceLabel: b.source_label || undefined,
        campaignName: b.campaign_name || undefined,
        fileName: b.file_name || undefined,
        defaultNotes: b.default_notes || undefined,
        totalRows: b.total_rows,
        importedCount: b.imported_count,
        skippedDuplicatesCount: b.skipped_duplicates_count,
        skippedInvalidCount: b.skipped_invalid_count,
        distributionSummary: summary,
        statusCounts,
        activeLeadsCount,
        createdAt: b.created_at,
      };
    });

    return NextResponse.json({ success: true, data: batches });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
