import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, handleApiError } from '@/lib/server/auth';
import { serverSupabase } from '@/lib/server/supabase';
import {
  CampaignLead,
  CampaignLeadStatus,
  CustomerStage,
  LEAD_STATUS_CONFIG,
  LEAD_STATUS_ORDER,
  LeadActivity,
  STAGE_CONFIG,
} from '@/lib/types';

const VALID_CRM_STAGES: CustomerStage[] = [
  'lead',
  'asking',
  'viewed',
  'negotiating',
  'reserved',
  'closed',
  'lost',
];

function isAdminRole(role: string): boolean {
  return role === 'super_admin' || role === 'company_admin' || role === 'admin';
}

interface LeadActivityDbRow {
  id: string;
  lead_id: string;
  company_id: string;
  actor_id: string | null;
  actor_name: string | null;
  type: LeadActivity['type'];
  old_status: CampaignLeadStatus | null;
  new_status: CampaignLeadStatus | null;
  note: string;
  created_at: string;
}

interface FullLeadDbRow {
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
  crm_stage: CustomerStage | null;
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
  lead_activities?: LeadActivityDbRow[] | null;
}

function mapActivity(act: LeadActivityDbRow): LeadActivity {
  return {
    id: act.id,
    leadId: act.lead_id,
    companyId: act.company_id,
    actorId: act.actor_id || undefined,
    actorName: act.actor_name || undefined,
    type: act.type,
    oldStatus: act.old_status || undefined,
    newStatus: act.new_status || undefined,
    note: act.note,
    createdAt: act.created_at,
  };
}

function mapFullLead(row: FullLeadDbRow): CampaignLead {
  const activities = Array.isArray(row.lead_activities)
    ? [...row.lead_activities]
        .map(mapActivity)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    : [];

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
    activities,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function fetchLeadById(id: string) {
  return serverSupabase
    .from('campaign_leads')
    .select(
      `
      *,
      profiles:assigned_to (id, full_name),
      lead_import_batches:batch_id (id, file_name),
      lead_activities (*)
      `
    )
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle();
}

function canAccessLead(
  authUser: { sub: string; role: string; companyId?: string | null },
  lead: { company_id: string; assigned_to: string | null }
): boolean {
  if (authUser.role === 'super_admin') return true;
  if (!authUser.companyId || lead.company_id !== authUser.companyId) return false;
  if (isAdminRole(authUser.role)) return true;
  return lead.assigned_to === authUser.sub;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const authUser = await requireAuth(request, ['super_admin', 'company_admin', 'admin', 'user']);

    const { data: row, error } = await fetchLeadById(id);
    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
    if (!row) {
      return NextResponse.json(
        { success: false, error: 'الليد غير موجود' },
        { status: 404 }
      );
    }

    if (!canAccessLead(authUser, row)) {
      return NextResponse.json(
        { success: false, error: 'غير مصرح لك بالوصول إلى هذا الليد' },
        { status: 403 }
      );
    }

    return NextResponse.json({ success: true, data: mapFullLead(row as unknown as FullLeadDbRow) });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const authUser = await requireAuth(request, ['super_admin', 'company_admin', 'admin', 'user']);
    const admin = isAdminRole(authUser.role);
    const body = await request.json().catch(() => ({}));

    const { data: existing, error: fetchErr } = await serverSupabase
      .from('campaign_leads')
      .select(
        'id, company_id, assigned_to, status, crm_stage, next_followup_at, other_location, notes'
      )
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ success: false, error: fetchErr.message }, { status: 500 });
    }
    if (!existing) {
      return NextResponse.json(
        { success: false, error: 'الليد غير موجود' },
        { status: 404 }
      );
    }

    if (!canAccessLead(authUser, existing)) {
      return NextResponse.json(
        { success: false, error: 'غير مصرح لك بتعديل هذا الليد' },
        { status: 403 }
      );
    }

    // التحقق من عدم قيام الوسيط بتغيير الوسيط المسؤول
    if (body.assignedTo !== undefined && !admin) {
      const incomingAssignee = body.assignedTo || null;
      if (incomingAssignee !== existing.assigned_to) {
        return NextResponse.json(
          { success: false, error: 'إعادة تعيين الليد متاحة لمدير الشركة فقط' },
          { status: 403 }
        );
      }
    }

    // التحقق من صحة الحالة
    let nextStatus = existing.status as CampaignLeadStatus;
    if (body.status !== undefined) {
      if (!LEAD_STATUS_ORDER.includes(body.status as CampaignLeadStatus)) {
        return NextResponse.json(
          { success: false, error: 'قيمة الحالة غير صالحة' },
          { status: 400 }
        );
      }
      nextStatus = body.status as CampaignLeadStatus;
    }

    // التحقق من صحة مرحلة الـ CRM للوحة الكانبان
    let nextCrmStage = (existing.crm_stage || 'lead') as CustomerStage;
    if (body.crmStage !== undefined) {
      if (!VALID_CRM_STAGES.includes(body.crmStage as CustomerStage)) {
        return NextResponse.json(
          { success: false, error: 'قيمة مرحلة المتابعة غير صالحة' },
          { status: 400 }
        );
      }
      nextCrmStage = body.crmStage as CustomerStage;
    }

    // حساب القيم الفعلية بعد التعديل للتحقق من الحقول المشروطة
    let nextFollowupAt: string | null = existing.next_followup_at || null;
    if (body.nextFollowupAt !== undefined) {
      if (body.nextFollowupAt === null || body.nextFollowupAt === '') {
        nextFollowupAt = null;
      } else {
        const parsed = new Date(body.nextFollowupAt);
        if (Number.isNaN(parsed.getTime())) {
          return NextResponse.json(
            { success: false, error: 'تاريخ المتابعة القادمة غير صالح' },
            { status: 400 }
          );
        }
        nextFollowupAt = parsed.toISOString();
      }
    }

    const nextNotes: string | null =
      body.notes !== undefined
        ? (typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim() : null)
        : (existing.notes || null);

    const nextOtherLocation: string | null =
      body.otherLocation !== undefined
        ? (typeof body.otherLocation === 'string' && body.otherLocation.trim()
            ? body.otherLocation.trim()
            : null)
        : (existing.other_location || null);

    // قواعد الحقول المشروطة حسب الحالة
    const statusChanged = nextStatus !== existing.status;
    if (nextStatus === 'interested') {
      const checkingFollowup =
        statusChanged || body.nextFollowupAt !== undefined || body.status === 'interested';
      const checkingNotes =
        statusChanged || body.notes !== undefined || body.status === 'interested';

      if (checkingFollowup && !nextFollowupAt) {
        return NextResponse.json(
          { success: false, error: 'حالة "مهتم" تتطلب تحديد موعد المتابعة القادمة' },
          { status: 400 }
        );
      }
      if (checkingNotes && !nextNotes) {
        return NextResponse.json(
          { success: false, error: 'حالة "مهتم" تتطلب كتابة ملاحظة توضح تفاصيل اهتمام العميل' },
          { status: 400 }
        );
      }
    }

    if (nextStatus === 'interested_elsewhere') {
      const checkingLocation =
        statusChanged ||
        body.otherLocation !== undefined ||
        body.status === 'interested_elsewhere';
      if (checkingLocation && !nextOtherLocation) {
        return NextResponse.json(
          { success: false, error: 'حالة "مهتم في مكان آخر" تتطلب تحديد المكان أو المشروع الآخر' },
          { status: 400 }
        );
      }
    }

    const nowIso = new Date().toISOString();
    const dbUpdate: Record<string, unknown> = {
      updated_at: nowIso,
    };

    const activitiesToInsert: Array<Record<string, unknown>> = [];

    if (body.status !== undefined && statusChanged) {
      dbUpdate.status = nextStatus;
      dbUpdate.status_updated_at = nowIso;
      if (nextStatus !== 'not_contacted') {
        dbUpdate.last_contacted_at = nowIso;
      }

      const oldLabel = LEAD_STATUS_CONFIG[existing.status as CampaignLeadStatus]?.label || existing.status;
      const newLabel = LEAD_STATUS_CONFIG[nextStatus]?.label || nextStatus;
      const detailParts = [`تم تغيير الحالة من "${oldLabel}" إلى "${newLabel}"`];
      if (nextStatus === 'interested_elsewhere' && nextOtherLocation) {
        detailParts.push(`— المكان: ${nextOtherLocation}`);
      }
      if (body.activityNote && typeof body.activityNote === 'string' && body.activityNote.trim()) {
        detailParts.push(`— ${body.activityNote.trim()}`);
      } else if (body.notes !== undefined && nextNotes && nextNotes !== existing.notes) {
        detailParts.push(`— ${nextNotes}`);
      }

      activitiesToInsert.push({
        lead_id: id,
        company_id: existing.company_id,
        actor_id: authUser.sub,
        actor_name: authUser.fullName,
        type: 'status_change',
        old_status: existing.status,
        new_status: nextStatus,
        note: detailParts.join(' '),
        created_at: nowIso,
      });
    }

    const existingFollowupMs = existing.next_followup_at
      ? Date.parse(existing.next_followup_at)
      : NaN;
    const nextFollowupMs = nextFollowupAt ? Date.parse(nextFollowupAt) : NaN;
    const followupChanged =
      Boolean(existing.next_followup_at) !== Boolean(nextFollowupAt) ||
      (Boolean(existing.next_followup_at) &&
        Boolean(nextFollowupAt) &&
        (Number.isNaN(existingFollowupMs) || Number.isNaN(nextFollowupMs)
          ? nextFollowupAt !== existing.next_followup_at
          : existingFollowupMs !== nextFollowupMs));

    if (body.nextFollowupAt !== undefined && followupChanged) {
      dbUpdate.next_followup_at = nextFollowupAt;
      if (nextFollowupAt) {
        const formatted = new Date(nextFollowupAt).toLocaleString('ar-EG', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        });
        activitiesToInsert.push({
          lead_id: id,
          company_id: existing.company_id,
          actor_id: authUser.sub,
          actor_name: authUser.fullName,
          type: 'followup_scheduled',
          old_status: null,
          new_status: null,
          note: `تم جدولة متابعة قادمة بتاريخ ${formatted}`,
          created_at: nowIso,
        });
      }
    }

    if (body.otherLocation !== undefined && nextOtherLocation !== (existing.other_location || null)) {
      dbUpdate.other_location = nextOtherLocation;
    }

    if (body.notes !== undefined && nextNotes !== (existing.notes || null)) {
      dbUpdate.notes = nextNotes;
      if (!statusChanged && nextNotes) {
        activitiesToInsert.push({
          lead_id: id,
          company_id: existing.company_id,
          actor_id: authUser.sub,
          actor_name: authUser.fullName,
          type: 'note',
          old_status: null,
          new_status: null,
          note: nextNotes,
          created_at: nowIso,
        });
      }
    }

    if (body.crmStage !== undefined && nextCrmStage !== (existing.crm_stage || 'lead')) {
      dbUpdate.crm_stage = nextCrmStage;
      const stageLabel = STAGE_CONFIG[nextCrmStage]?.label || nextCrmStage;
      activitiesToInsert.push({
        lead_id: id,
        company_id: existing.company_id,
        actor_id: authUser.sub,
        actor_name: authUser.fullName,
        type: 'note',
        old_status: null,
        new_status: null,
        note: `تم تحديث مرحلة المتابعة إلى "${stageLabel}"`,
        created_at: nowIso,
      });
    }

    // إعادة تعيين الوسيط (للمدير فقط)
    if (body.assignedTo !== undefined && admin) {
      const targetUserId =
        typeof body.assignedTo === 'string' && body.assignedTo.trim()
          ? body.assignedTo.trim()
          : null;

      if (targetUserId !== existing.assigned_to) {
        let targetName = 'غير موزع';
        if (targetUserId) {
          const { data: targetUser, error: userErr } = await serverSupabase
            .from('profiles')
            .select('id, full_name, role, company_id')
            .eq('id', targetUserId)
            .eq('company_id', existing.company_id)
            .eq('role', 'user')
            .maybeSingle();

          if (userErr || !targetUser) {
            return NextResponse.json(
              { success: false, error: 'الوسيط المختار غير موجود أو لا ينتمي لهذه الشركة' },
              { status: 400 }
            );
          }
          targetName = targetUser.full_name;
        }

        dbUpdate.assigned_to = targetUserId;
        activitiesToInsert.push({
          lead_id: id,
          company_id: existing.company_id,
          actor_id: authUser.sub,
          actor_name: authUser.fullName,
          type: 'reassigned',
          old_status: null,
          new_status: null,
          note: targetUserId
            ? `تم إعادة تعيين الليد إلى ${targetName} بواسطة ${authUser.fullName}`
            : `تم إلغاء تعيين الليد بواسطة ${authUser.fullName}`,
          created_at: nowIso,
        });
      }
    }

    const { error: updateErr } = await serverSupabase
      .from('campaign_leads')
      .update(dbUpdate)
      .eq('id', id);

    if (updateErr) {
      return NextResponse.json({ success: false, error: updateErr.message }, { status: 500 });
    }

    if (activitiesToInsert.length > 0) {
      const { error: actErr } = await serverSupabase
        .from('lead_activities')
        .insert(activitiesToInsert);
      if (actErr) {
        console.error('[leads/[id]] failed inserting activity:', actErr.message);
      }
    }

    const { data: updatedRow, error: reloadErr } = await fetchLeadById(id);
    if (reloadErr || !updatedRow) {
      return NextResponse.json(
        { success: false, error: reloadErr?.message || 'تم التحديث لكن تعذر إعادة قراءة السجل' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      data: mapFullLead(updatedRow as unknown as FullLeadDbRow),
      message: 'تم تحديث بيانات الليد بنجاح',
    });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const authUser = await requireAuth(request, ['super_admin', 'company_admin', 'admin']);

    const { data: existing, error: fetchErr } = await serverSupabase
      .from('campaign_leads')
      .select('id, company_id')
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ success: false, error: fetchErr.message }, { status: 500 });
    }
    if (!existing) {
      return NextResponse.json(
        { success: false, error: 'الليد غير موجود' },
        { status: 404 }
      );
    }

    if (authUser.role !== 'super_admin' && existing.company_id !== authUser.companyId) {
      return NextResponse.json(
        { success: false, error: 'غير مصرح لك بحذف هذا الليد' },
        { status: 403 }
      );
    }

    const { error: deleteErr } = await serverSupabase
      .from('campaign_leads')
      .update({
        deleted_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);

    if (deleteErr) {
      return NextResponse.json({ success: false, error: deleteErr.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      data: { id },
      message: 'تم حذف الليد بنجاح',
    });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
