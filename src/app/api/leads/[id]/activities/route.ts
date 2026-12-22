import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, handleApiError } from '@/lib/server/auth';
import { serverSupabase } from '@/lib/server/supabase';
import { LeadActivity } from '@/lib/types';

const ALLOWED_MANUAL_TYPES = ['call', 'whatsapp', 'note', 'followup_scheduled'] as const;
type ManualActivityType = (typeof ALLOWED_MANUAL_TYPES)[number];

function isAdminRole(role: string): boolean {
  return role === 'super_admin' || role === 'company_admin' || role === 'admin';
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const authUser = await requireAuth(request, ['super_admin', 'company_admin', 'admin', 'user']);
    const body = await request.json().catch(() => ({}));

    const type = typeof body.type === 'string' ? body.type.trim() : '';
    const note = typeof body.note === 'string' ? body.note.trim() : '';

    if (!ALLOWED_MANUAL_TYPES.includes(type as ManualActivityType)) {
      return NextResponse.json(
        { success: false, error: 'نوع النشاط غير صالح' },
        { status: 400 }
      );
    }

    if (!note) {
      return NextResponse.json(
        { success: false, error: 'يرجى كتابة تفاصيل النشاط أو الملاحظة' },
        { status: 400 }
      );
    }

    const { data: lead, error: leadErr } = await serverSupabase
      .from('campaign_leads')
      .select('id, company_id, assigned_to')
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();

    if (leadErr) {
      return NextResponse.json({ success: false, error: leadErr.message }, { status: 500 });
    }
    if (!lead) {
      return NextResponse.json(
        { success: false, error: 'الليد غير موجود' },
        { status: 404 }
      );
    }

    const hasCompanyAccess =
      authUser.role === 'super_admin' ||
      (authUser.companyId && lead.company_id === authUser.companyId);
    const hasOwnerAccess = isAdminRole(authUser.role) || lead.assigned_to === authUser.sub;

    if (!hasCompanyAccess || !hasOwnerAccess) {
      return NextResponse.json(
        { success: false, error: 'غير مصرح لك بإضافة نشاط لهذا الليد' },
        { status: 403 }
      );
    }

    const nowIso = new Date().toISOString();
    const { data: inserted, error: insertErr } = await serverSupabase
      .from('lead_activities')
      .insert({
        lead_id: id,
        company_id: lead.company_id,
        actor_id: authUser.sub,
        actor_name: authUser.fullName,
        type,
        note,
        created_at: nowIso,
      })
      .select()
      .single();

    if (insertErr) {
      return NextResponse.json({ success: false, error: insertErr.message }, { status: 500 });
    }

    // تحديث وقت آخر تواصل عند تسجيل مكالمة أو واتساب
    const leadUpdate: Record<string, unknown> = { updated_at: nowIso };
    if (type === 'call' || type === 'whatsapp') {
      leadUpdate.last_contacted_at = nowIso;
    }
    await serverSupabase.from('campaign_leads').update(leadUpdate).eq('id', id);

    const activity: LeadActivity = {
      id: inserted.id,
      leadId: inserted.lead_id,
      companyId: inserted.company_id,
      actorId: inserted.actor_id || undefined,
      actorName: inserted.actor_name || authUser.fullName,
      type: inserted.type,
      oldStatus: inserted.old_status || undefined,
      newStatus: inserted.new_status || undefined,
      note: inserted.note,
      createdAt: inserted.created_at,
    };

    return NextResponse.json({
      success: true,
      data: activity,
      message: 'تم تسجيل النشاط بنجاح',
    });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
