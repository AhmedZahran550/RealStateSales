import { randomInt, randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, handleApiError } from '@/lib/server/auth';
import { serverSupabase } from '@/lib/server/supabase';
import {
  LEAD_PLATFORMS,
  LeadDistributionEntry,
  LeadImportBatch,
  LeadPlatformKey,
  getLeadPlatformLabel,
} from '@/lib/types';
import { isValidPhone, normalizePhone } from '@/lib/lead-utils';

const MAX_IMPORT_ROWS = 5000;
const PHONE_IN_CHUNK_SIZE = 150;
const INSERT_CHUNK_SIZE = 500;

interface CleanRow {
  name: string;
  phone: string;
  phoneNormalized: string;
  email: string | null;
  notes: string | null;
  extraData: Record<string, string>;
}

/**
 * خلط عشوائي غير متحيز (Fisher-Yates) باستخدام crypto.randomInt
 */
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

function sanitizeExtraData(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const cleanKey = String(key).trim();
    const cleanVal = val === null || val === undefined ? '' : String(val).trim();
    if (cleanKey && cleanVal) {
      out[cleanKey] = cleanVal;
    }
  }
  return out;
}

export async function POST(request: NextRequest) {
  try {
    const authUser = await requireAuth(request, ['super_admin', 'company_admin', 'admin']);
    const body = await request.json().catch(() => ({}));

    // تحديد الشركة بصرامة: لا يُقبل companyId من الطلب إلا لمدير المنصة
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
        { success: false, error: 'يجب تحديد الشركة لرفع وتوزيع الليدز' },
        { status: 400 }
      );
    }

    // التحقق من المنصة / المصدر
    const sourcePlatform = typeof body.sourcePlatform === 'string' ? body.sourcePlatform.trim() : '';
    if (!sourcePlatform || !(sourcePlatform in LEAD_PLATFORMS)) {
      return NextResponse.json(
        { success: false, error: 'يرجى اختيار منصة / مصدر الحملة بشكل صحيح' },
        { status: 400 }
      );
    }

    const sourceLabel = typeof body.sourceLabel === 'string' ? body.sourceLabel.trim() : '';
    if (sourcePlatform === 'other' && !sourceLabel) {
      return NextResponse.json(
        { success: false, error: 'يرجى كتابة اسم المصدر المخصص عند اختيار "مصدر آخر"' },
        { status: 400 }
      );
    }

    const campaignName = typeof body.campaignName === 'string' ? body.campaignName.trim() : '';
    const fileName = typeof body.fileName === 'string' ? body.fileName.trim() : '';
    const defaultNotes = typeof body.defaultNotes === 'string' ? body.defaultNotes.trim() : '';
    const skipDuplicates = body.skipDuplicates !== false; // الافتراضي: تخطي المكرر
    const allowUnassigned = body.allowUnassigned === true;

    const inputRows = Array.isArray(body.rows) ? body.rows : [];
    if (inputRows.length === 0) {
      return NextResponse.json(
        { success: false, error: 'لا توجد صفوف صالحة للاستيراد' },
        { status: 400 }
      );
    }

    if (inputRows.length > MAX_IMPORT_ROWS) {
      return NextResponse.json(
        {
          success: false,
          error: `الحد الأقصى للدفعة الواحدة هو ${MAX_IMPORT_ROWS.toLocaleString('ar-EG')} ليد`,
        },
        { status: 400 }
      );
    }

    // جلب الوسطاء العقاريين فقط (استبعاد company_admin و admin و super_admin)
    const { data: brokersData, error: brokersError } = await serverSupabase
      .from('profiles')
      .select('id, full_name')
      .eq('company_id', targetCompanyId)
      .eq('role', 'user');

    if (brokersError) {
      return NextResponse.json({ success: false, error: brokersError.message }, { status: 500 });
    }

    const brokers = brokersData || [];
    if (brokers.length === 0 && !allowUnassigned) {
      return NextResponse.json(
        {
          success: false,
          error:
            'لا يوجد وسطاء عقاريون (مستخدمون) مسجلون في هذه الشركة للتوزيع عليهم. أضف وسطاء من صفحة المستخدمين أولاً أو اختر الحفظ بدون توزيع.',
        },
        { status: 400 }
      );
    }

    // تنظيف الصفوف واكتشاف المكرر داخل الملف
    const totalRows = inputRows.length;
    let skippedInvalidCount = 0;
    let skippedDuplicatesCount = 0;
    const seenInFile = new Set<string>();
    const candidateRows: CleanRow[] = [];

    for (const raw of inputRows) {
      const name = typeof raw?.name === 'string' ? raw.name.trim() : String(raw?.name ?? '').trim();
      const rawPhone =
        typeof raw?.phone === 'string' ? raw.phone.trim() : String(raw?.phone ?? '').trim();
      const phoneNormalized = normalizePhone(rawPhone);

      if (!name || !isValidPhone(phoneNormalized)) {
        skippedInvalidCount += 1;
        continue;
      }

      if (skipDuplicates) {
        if (seenInFile.has(phoneNormalized)) {
          skippedDuplicatesCount += 1;
          continue;
        }
        seenInFile.add(phoneNormalized);
      }

      const email =
        typeof raw?.email === 'string' && raw.email.trim() ? raw.email.trim() : null;
      const rowNotes =
        typeof raw?.notes === 'string' && raw.notes.trim() ? raw.notes.trim() : '';

      let combinedNotes: string | null = null;
      if (rowNotes && defaultNotes) {
        combinedNotes = `${rowNotes}\n${defaultNotes}`;
      } else if (rowNotes) {
        combinedNotes = rowNotes;
      } else if (defaultNotes) {
        combinedNotes = defaultNotes;
      }

      candidateRows.push({
        name,
        phone: rawPhone,
        phoneNormalized,
        email,
        notes: combinedNotes,
        extraData: sanitizeExtraData(raw?.extraData),
      });
    }

    // فحص المكرر في قاعدة البيانات (للشركة الحالية فقط)
    let finalRows = candidateRows;
    if (skipDuplicates && candidateRows.length > 0) {
      const uniquePhones = Array.from(new Set(candidateRows.map((r) => r.phoneNormalized)));
      const existingPhones = new Set<string>();

      for (let i = 0; i < uniquePhones.length; i += PHONE_IN_CHUNK_SIZE) {
        const chunk = uniquePhones.slice(i, i + PHONE_IN_CHUNK_SIZE);
        const { data: dupRows, error: dupError } = await serverSupabase
          .from('campaign_leads')
          .select('phone_normalized')
          .eq('company_id', targetCompanyId)
          .is('deleted_at', null)
          .in('phone_normalized', chunk);

        if (dupError) {
          return NextResponse.json({ success: false, error: dupError.message }, { status: 500 });
        }

        for (const r of dupRows || []) {
          if (r.phone_normalized) existingPhones.add(r.phone_normalized);
        }
      }

      if (existingPhones.size > 0) {
        const filtered: CleanRow[] = [];
        for (const row of candidateRows) {
          if (existingPhones.has(row.phoneNormalized)) {
            skippedDuplicatesCount += 1;
          } else {
            filtered.push(row);
          }
        }
        finalRows = filtered;
      }
    }

    if (finalRows.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: `لم يتم استيراد أي ليد جديد (تم تخطي ${skippedDuplicatesCount} مكرر و${skippedInvalidCount} غير صالح).`,
        },
        { status: 400 }
      );
    }

    // خلط عشوائي غير متحيز لكل من الليدز وترتيب الوسطاء (فارق ±1 بحد أقصى)
    const shuffledRows = cryptoShuffle(finalRows);
    const shuffledBrokers = brokers.length > 0 ? cryptoShuffle(brokers) : [];

    const distributionCounts = new Map<string, LeadDistributionEntry>();
    for (const broker of brokers) {
      distributionCounts.set(broker.id, {
        userId: broker.id,
        fullName: broker.full_name,
        count: 0,
      });
    }

    const nowIso = new Date().toISOString();
    const batchId = randomUUID();
    const platformLabel = getLeadPlatformLabel(sourcePlatform as LeadPlatformKey, sourceLabel);

    const leadRecords: Array<Record<string, unknown>> = [];
    const activityRecords: Array<Record<string, unknown>> = [];
    let unassignedCount = 0;

    shuffledRows.forEach((row, idx) => {
      const leadId = randomUUID();
      const broker =
        shuffledBrokers.length > 0 ? shuffledBrokers[idx % shuffledBrokers.length] : null;

      if (broker) {
        const entry = distributionCounts.get(broker.id);
        if (entry) entry.count += 1;
      } else {
        unassignedCount += 1;
      }

      leadRecords.push({
        id: leadId,
        company_id: targetCompanyId,
        batch_id: batchId,
        assigned_to: broker ? broker.id : null,
        name: row.name,
        phone: row.phone,
        phone_normalized: row.phoneNormalized,
        email: row.email,
        source_platform: sourcePlatform,
        source_label: sourceLabel || null,
        campaign_name: campaignName || null,
        status: 'not_contacted',
        crm_stage: 'lead',
        notes: row.notes,
        extra_data: row.extraData,
        created_at: nowIso,
        updated_at: nowIso,
      });

      const sourceDesc = campaignName ? `${platformLabel} — ${campaignName}` : platformLabel;
      activityRecords.push({
        lead_id: leadId,
        company_id: targetCompanyId,
        actor_id: authUser.sub,
        actor_name: authUser.fullName,
        type: broker ? 'assigned' : 'created',
        old_status: null,
        new_status: 'not_contacted',
        note: broker
          ? `تم استيراد الليد (${sourceDesc}) وإسناده تلقائياً إلى ${broker.full_name}`
          : `تم استيراد الليد (${sourceDesc}) بدون توزيع مؤقتاً`,
        created_at: nowIso,
      });
    });

    const distribution: LeadDistributionEntry[] = Array.from(distributionCounts.values()).filter(
      (entry) => entry.count > 0
    );

    // إنشاء سجل الدفعة أولاً
    const { data: batchRow, error: batchError } = await serverSupabase
      .from('lead_import_batches')
      .insert({
        id: batchId,
        company_id: targetCompanyId,
        uploaded_by: authUser.sub,
        source_platform: sourcePlatform,
        source_label: sourceLabel || null,
        campaign_name: campaignName || null,
        file_name: fileName || null,
        default_notes: defaultNotes || null,
        total_rows: totalRows,
        imported_count: leadRecords.length,
        skipped_duplicates_count: skippedDuplicatesCount,
        skipped_invalid_count: skippedInvalidCount,
        distribution_summary: distribution,
        created_at: nowIso,
      })
      .select()
      .single();

    if (batchError) {
      return NextResponse.json({ success: false, error: batchError.message }, { status: 500 });
    }

    // إدراج الليدز على دفعات بحجم 500 صف
    for (let i = 0; i < leadRecords.length; i += INSERT_CHUNK_SIZE) {
      const chunk = leadRecords.slice(i, i + INSERT_CHUNK_SIZE);
      const { error: insertErr } = await serverSupabase.from('campaign_leads').insert(chunk);

      if (insertErr) {
        // تنظيف الدفعة لتفادي بقاء سجل غير مكتمل
        await serverSupabase.from('campaign_leads').delete().eq('batch_id', batchId);
        await serverSupabase.from('lead_import_batches').delete().eq('id', batchId);
        return NextResponse.json(
          { success: false, error: `تعذر حفظ الليدز: ${insertErr.message}` },
          { status: 500 }
        );
      }
    }

    // إدراج الأنشطة الأولية على دفعات بحجم 500 صف
    for (let i = 0; i < activityRecords.length; i += INSERT_CHUNK_SIZE) {
      const chunk = activityRecords.slice(i, i + INSERT_CHUNK_SIZE);
      const { error: actErr } = await serverSupabase.from('lead_activities').insert(chunk);
      if (actErr) {
        console.error('[leads/import] failed inserting initial activities chunk:', actErr.message);
      }
    }

    const batch: LeadImportBatch = {
      id: batchRow.id,
      companyId: batchRow.company_id,
      uploadedBy: batchRow.uploaded_by || undefined,
      uploadedByName: authUser.fullName,
      sourcePlatform: batchRow.source_platform,
      sourceLabel: batchRow.source_label || undefined,
      campaignName: batchRow.campaign_name || undefined,
      fileName: batchRow.file_name || undefined,
      defaultNotes: batchRow.default_notes || undefined,
      totalRows: batchRow.total_rows,
      importedCount: batchRow.imported_count,
      skippedDuplicatesCount: batchRow.skipped_duplicates_count,
      skippedInvalidCount: batchRow.skipped_invalid_count,
      distributionSummary: distribution,
      createdAt: batchRow.created_at,
    };

    const message =
      shuffledBrokers.length > 0
        ? `تم رفع وتوزيع ${leadRecords.length.toLocaleString('ar-EG')} ليد بالتساوي وبشكل عشوائي على ${distribution.length} وسيط`
        : `تم رفع ${leadRecords.length.toLocaleString('ar-EG')} ليد بنجاح (بدون توزيع مؤقتاً)`;

    return NextResponse.json({
      success: true,
      data: {
        batch,
        distribution,
        summary: {
          totalRows,
          importedCount: leadRecords.length,
          skippedDuplicatesCount,
          skippedInvalidCount,
          unassignedCount,
        },
      },
      message,
    });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
