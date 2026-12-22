import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, handleApiError } from '@/lib/server/auth';
import { serverSupabase } from '@/lib/server/supabase';

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const authUser = await requireAuth(request, ['super_admin', 'company_admin', 'admin']);

    const { data: batch, error: fetchErr } = await serverSupabase
      .from('lead_import_batches')
      .select('id, company_id')
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ success: false, error: fetchErr.message }, { status: 500 });
    }
    if (!batch) {
      return NextResponse.json(
        { success: false, error: 'الدفعة غير موجودة' },
        { status: 404 }
      );
    }

    if (authUser.role !== 'super_admin' && batch.company_id !== authUser.companyId) {
      return NextResponse.json(
        { success: false, error: 'غير مصرح لك بحذف هذه الدفعة' },
        { status: 403 }
      );
    }

    const nowIso = new Date().toISOString();

    // حذف ناعم للدفعة
    const { error: batchDelErr } = await serverSupabase
      .from('lead_import_batches')
      .update({ deleted_at: nowIso })
      .eq('id', id);

    if (batchDelErr) {
      return NextResponse.json({ success: false, error: batchDelErr.message }, { status: 500 });
    }

    // حذف ناعم لجميع الليدز التابعة لها (استخدام count: exact لتفادي سقف 1000 صف في الرد)
    const { count: deletedLeadsCountExact, error: leadsDelErr } = await serverSupabase
      .from('campaign_leads')
      .update({ deleted_at: nowIso, updated_at: nowIso }, { count: 'exact' })
      .eq('batch_id', id)
      .eq('company_id', batch.company_id)
      .is('deleted_at', null);

    if (leadsDelErr) {
      return NextResponse.json({ success: false, error: leadsDelErr.message }, { status: 500 });
    }

    const deletedLeadsCount = deletedLeadsCountExact ?? 0;

    return NextResponse.json({
      success: true,
      data: { id, deletedLeadsCount },
      message: `تم حذف الدفعة و${deletedLeadsCount.toLocaleString('ar-EG')} ليد تابع لها بنجاح`,
    });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
