import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, handleApiError } from '@/lib/server/auth';
import { serverSupabase } from '@/lib/server/supabase';
import { normalizePhone, isValidPhone } from '@/lib/lead-utils';

const PHONE_IN_CHUNK_SIZE = 150;

export async function POST(request: NextRequest) {
  try {
    const authUser = await requireAuth(request, ['super_admin', 'company_admin', 'admin']);
    const body = await request.json().catch(() => ({}));

    let targetCompanyId: string | undefined;
    if (authUser.role === 'super_admin') {
      targetCompanyId =
        typeof body.companyId === 'string' && body.companyId.trim()
          ? body.companyId.trim()
          : undefined;
    } else {
      targetCompanyId = authUser.companyId || undefined;
    }

    if (!targetCompanyId) {
      return NextResponse.json(
        { success: false, error: 'يجب تحديد الشركة قبل فحص الأرقام المكررة' },
        { status: 400 }
      );
    }

    const rawPhones = Array.isArray(body.phones) ? body.phones : [];
    const normalizedSet = new Set<string>();

    for (const raw of rawPhones) {
      const normalized = normalizePhone(raw);
      if (isValidPhone(normalized)) {
        normalizedSet.add(normalized);
      }
    }

    const uniquePhones = Array.from(normalizedSet);
    if (uniquePhones.length === 0) {
      return NextResponse.json({
        success: true,
        data: {
          existingPhones: [],
          checkedCount: 0,
        },
      });
    }

    const existingSet = new Set<string>();

    for (let i = 0; i < uniquePhones.length; i += PHONE_IN_CHUNK_SIZE) {
      const chunk = uniquePhones.slice(i, i + PHONE_IN_CHUNK_SIZE);
      const { data, error } = await serverSupabase
        .from('campaign_leads')
        .select('phone_normalized')
        .eq('company_id', targetCompanyId)
        .is('deleted_at', null)
        .in('phone_normalized', chunk);

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }

      for (const row of data || []) {
        if (row.phone_normalized) {
          existingSet.add(row.phone_normalized);
        }
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        existingPhones: Array.from(existingSet),
        checkedCount: uniquePhones.length,
      },
    });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
