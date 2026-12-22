import { randomInt } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, handleApiError } from '@/lib/server/auth';
import { serverSupabase } from '@/lib/server/supabase';
import { LeadDistributionEntry } from '@/lib/types';

const ID_IN_CHUNK_SIZE = 100;
const INSERT_CHUNK_SIZE = 500;
const MAX_BULK_LEADS = 5000;

function cryptoShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export async function POST(request: NextRequest) {
  try {
    const authUser = await requireAuth(request, ['super_admin', 'company_admin', 'admin']);
    const body = await request.json().catch(() => ({}));

    const mode = body.mode === 'random_equal' ? 'random_equal' : 'single';
    const rawIds: unknown[] = Array.isArray(body.leadIds) ? body.leadIds : [];
    const leadIds = Array.from(
      new Set(
        rawIds
          .filter((id): id is string => typeof id === 'string')
          .map((id) => id.trim())
          .filter(Boolean)
      )
    );

    if (leadIds.length === 0) {
      return NextResponse.json(
        { success: false, error: 'يرجى تحديد ليد واحد على الأقل لإعادة التعيين' },
        { status: 400 }
      );
    }

    if (leadIds.length > MAX_BULK_LEADS) {
      return NextResponse.json(
        { success: false, error: `الحد الأقصى للعملية الواحدة هو ${MAX_BULK_LEADS} ليد` },
        { status: 400 }
      );
    }

    let scopedCompanyId: string | undefined;
    if (authUser.role === 'super_admin') {
      scopedCompanyId =
        typeof body.companyId === 'string' && body.companyId.trim()
          ? body.companyId.trim()
          : undefined;
    } else {
      scopedCompanyId = authUser.companyId || undefined;
      if (!scopedCompanyId) {
        return NextResponse.json(
          { success: false, error: 'الحساب غير مرتبط بشركة' },
          { status: 400 }
        );
      }
    }

    // جلب الليدز والتحقق من ملكيتها للشركة
    const matchedLeads: Array<{ id: string; company_id: string }> = [];
    for (let i = 0; i < leadIds.length; i += ID_IN_CHUNK_SIZE) {
      const chunk = leadIds.slice(i, i + ID_IN_CHUNK_SIZE);
      let query = serverSupabase
        .from('campaign_leads')
        .select('id, company_id')
        .is('deleted_at', null)
        .in('id', chunk);

      if (scopedCompanyId) {
        query = query.eq('company_id', scopedCompanyId);
      }

      const { data, error } = await query;
      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }
      matchedLeads.push(...(data || []));
    }

    if (matchedLeads.length === 0) {
      return NextResponse.json(
        { success: false, error: 'لم يتم العثور على أي ليدز صالحة لإعادة تعيينها' },
        { status: 404 }
      );
    }

    const companyIds = new Set(matchedLeads.map((l) => l.company_id));
    if (companyIds.size > 1) {
      return NextResponse.json(
        { success: false, error: 'لا يمكن إعادة توزيع ليدز تابعة لأكثر من شركة في عملية واحدة' },
        { status: 400 }
      );
    }

    const targetCompanyId = Array.from(companyIds)[0];
    const nowIso = new Date().toISOString();
    const activitiesToInsert: Array<Record<string, unknown>> = [];
    const distribution: LeadDistributionEntry[] = [];

    if (mode === 'single') {
      const targetUserId =
        typeof body.targetUserId === 'string' && body.targetUserId.trim()
          ? body.targetUserId.trim()
          : '';

      if (!targetUserId) {
        return NextResponse.json(
          { success: false, error: 'يرجى اختيار الوسيط المطلوب تعيين الليدز إليه' },
          { status: 400 }
        );
      }

      const { data: targetUser, error: userErr } = await serverSupabase
        .from('profiles')
        .select('id, full_name, role, company_id')
        .eq('id', targetUserId)
        .eq('company_id', targetCompanyId)
        .eq('role', 'user')
        .maybeSingle();

      if (userErr || !targetUser) {
        return NextResponse.json(
          { success: false, error: 'الوسيط المختار غير موجود أو لا ينتمي لهذه الشركة' },
          { status: 400 }
        );
      }

      const matchedIds = matchedLeads.map((l) => l.id);
      for (let i = 0; i < matchedIds.length; i += ID_IN_CHUNK_SIZE) {
        const chunk = matchedIds.slice(i, i + ID_IN_CHUNK_SIZE);
        const { error: updErr } = await serverSupabase
          .from('campaign_leads')
          .update({ assigned_to: targetUser.id, updated_at: nowIso })
          .eq('company_id', targetCompanyId)
          .in('id', chunk);

        if (updErr) {
          return NextResponse.json({ success: false, error: updErr.message }, { status: 500 });
        }
      }

      for (const lead of matchedLeads) {
        activitiesToInsert.push({
          lead_id: lead.id,
          company_id: targetCompanyId,
          actor_id: authUser.sub,
          actor_name: authUser.fullName,
          type: 'reassigned',
          old_status: null,
          new_status: null,
          note: `تم إعادة تعيين الليد إلى ${targetUser.full_name} بواسطة ${authUser.fullName}`,
          created_at: nowIso,
        });
      }

      distribution.push({
        userId: targetUser.id,
        fullName: targetUser.full_name,
        count: matchedLeads.length,
      });
    } else {
      // توزيع عشوائي متساوٍ عبر جميع الوسطاء (role = 'user') في الشركة
      const { data: brokersData, error: brokersErr } = await serverSupabase
        .from('profiles')
        .select('id, full_name')
        .eq('company_id', targetCompanyId)
        .eq('role', 'user');

      if (brokersErr) {
        return NextResponse.json({ success: false, error: brokersErr.message }, { status: 500 });
      }

      const brokers = brokersData || [];
      if (brokers.length === 0) {
        return NextResponse.json(
          {
            success: false,
            error: 'لا يوجد وسطاء عقاريون (مستخدمون) مسجلون في هذه الشركة لإعادة التوزيع عليهم',
          },
          { status: 400 }
        );
      }

      const shuffledLeads = cryptoShuffle(matchedLeads);
      const shuffledBrokers = cryptoShuffle(brokers);

      const groupedIds = new Map<string, string[]>();
      const brokerNames = new Map<string, string>();
      for (const broker of shuffledBrokers) {
        groupedIds.set(broker.id, []);
        brokerNames.set(broker.id, broker.full_name);
      }

      shuffledLeads.forEach((lead, idx) => {
        const broker = shuffledBrokers[idx % shuffledBrokers.length];
        groupedIds.get(broker.id)!.push(lead.id);
        activitiesToInsert.push({
          lead_id: lead.id,
          company_id: targetCompanyId,
          actor_id: authUser.sub,
          actor_name: authUser.fullName,
          type: 'reassigned',
          old_status: null,
          new_status: null,
          note: `تم إعادة التوزيع العشوائي وإسناد الليد إلى ${broker.full_name} بواسطة ${authUser.fullName}`,
          created_at: nowIso,
        });
      });

      for (const [brokerId, ids] of groupedIds.entries()) {
        if (ids.length === 0) continue;

        for (let i = 0; i < ids.length; i += ID_IN_CHUNK_SIZE) {
          const chunk = ids.slice(i, i + ID_IN_CHUNK_SIZE);
          const { error: updErr } = await serverSupabase
            .from('campaign_leads')
            .update({ assigned_to: brokerId, updated_at: nowIso })
            .eq('company_id', targetCompanyId)
            .in('id', chunk);

          if (updErr) {
            return NextResponse.json({ success: false, error: updErr.message }, { status: 500 });
          }
        }

        distribution.push({
          userId: brokerId,
          fullName: brokerNames.get(brokerId) || '',
          count: ids.length,
        });
      }
    }

    for (let i = 0; i < activitiesToInsert.length; i += INSERT_CHUNK_SIZE) {
      const chunk = activitiesToInsert.slice(i, i + INSERT_CHUNK_SIZE);
      const { error: actErr } = await serverSupabase.from('lead_activities').insert(chunk);
      if (actErr) {
        console.error('[leads/bulk-reassign] failed inserting activities:', actErr.message);
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        updatedCount: matchedLeads.length,
        distribution,
      },
      message:
        mode === 'random_equal'
          ? `تم إعادة توزيع ${matchedLeads.length.toLocaleString('ar-EG')} ليد عشوائياً بالتساوي على ${distribution.length} وسيط`
          : `تم إعادة تعيين ${matchedLeads.length.toLocaleString('ar-EG')} ليد بنجاح`,
    });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
