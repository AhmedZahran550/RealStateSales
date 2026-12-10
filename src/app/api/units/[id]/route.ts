import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, handleApiError } from '@/lib/server/auth';
import { serverSupabase } from '@/lib/server/supabase';
import {
  parseRoomCount,
  ROOM_COLUMNS_MISSING_MESSAGE,
  unitRoomColumnsAvailable,
} from '@/lib/server/units-schema';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const authUser = await requireAuth(request);

    let query = serverSupabase
      .from('units')
      .select(`
        *,
        companies (name, slug),
        buildings (zone_id, plot_no, features),
        unit_media (*),
        creator:profiles!units_created_by_fkey (id, full_name)
      `)
      .eq('id', id);

    if (authUser.role !== 'super_admin' && authUser.companyId) {
      query = query.eq('company_id', authUser.companyId);
    }

    const { data: dbUnit, error } = await query.single();

    if (error || !dbUnit) {
      return NextResponse.json({ success: false, error: 'الوحدة غير موجودة أو غير مصرح بالوصول إليها' }, { status: 404 });
    }

    const creatorObj = Array.isArray(dbUnit.creator) ? dbUnit.creator[0] : dbUnit.creator;
    const unit = {
      id: dbUnit.id,
      companyId: dbUnit.company_id || undefined,
      companyName: dbUnit.companies?.name || undefined,
      companySlug: dbUnit.companies?.slug || undefined,
      belongTo: dbUnit.belong_to || dbUnit.companies?.name || undefined,
      createdBy: dbUnit.created_by || creatorObj?.id || undefined,
      createdByName: creatorObj?.full_name || undefined,
      buildingId: Number(dbUnit.building_id),
      zoneId: dbUnit.buildings?.zone_id || 1,
      plotNo: dbUnit.buildings?.plot_no || 1,
      unitKind: dbUnit.unit_kind,
      floor: dbUnit.floor !== null && dbUnit.floor !== undefined ? Number(dbUnit.floor) : undefined,
      side: dbUnit.side || undefined,
      area: Number(dbUnit.area),
      gardenArea: dbUnit.garden_area ? Number(dbUnit.garden_area) : undefined,
      rooms: dbUnit.rooms != null ? Number(dbUnit.rooms) : undefined,
      bathrooms: dbUnit.bathrooms != null ? Number(dbUnit.bathrooms) : undefined,
      price: Number(dbUnit.price),
      negotiable: Boolean(dbUnit.negotiable),
      deliveryNote: dbUnit.delivery_note || '',
      paymentTerms: dbUnit.payment_terms || '',
      paymentType: dbUnit.payment_type || undefined,
      downPayment: dbUnit.down_payment ? Number(dbUnit.down_payment) : 0,
      installmentMonths: dbUnit.installment_months ? Number(dbUnit.installment_months) : 0,
      description: dbUnit.description || '',
      status: dbUnit.status || 'available',
      lat: dbUnit.lat ? Number(dbUnit.lat) : undefined,
      lng: dbUnit.lng ? Number(dbUnit.lng) : undefined,
      media: (dbUnit.unit_media || [])
        .sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
        .map((m: any) => ({
          id: m.id,
          unitId: m.unit_id,
          ownerId: m.owner_id,
          kind: m.kind || 'image',
          storagePath: m.storage_path || undefined,
          externalUrl: m.external_url || undefined,
          caption: m.caption || '',
          sortOrder: m.sort_order ?? 0,
          createdAt: m.created_at,
        })),
      features: dbUnit.features || [],
      createdAt: dbUnit.created_at,
      updatedAt: dbUnit.updated_at,
    };

    return NextResponse.json({ success: true, data: unit });
  } catch (err: any) {
    return handleApiError(err);
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const authUser = await requireAuth(request);
    const body = await request.json();

    const isSuper = authUser.role === 'super_admin';
    const isCompanyAdmin = authUser.role === 'company_admin' || authUser.role === 'admin';
    const isEmployee = authUser.role === 'user' && !!authUser.companyId;

    if (!isSuper && !isCompanyAdmin && !isEmployee) {
      return NextResponse.json(
        { success: false, error: 'غير مصرح بتعديل الوحدة العقارية' },
        { status: 403 }
      );
    }

    // للمستخدمين غير السوبر أدمن، نتحقق أن الوحدة تنتمي لشركة المستخدم
    if (!isSuper) {
      const { data: targetUnit } = await serverSupabase
        .from('units')
        .select('id, company_id')
        .eq('id', id)
        .maybeSingle();

      if (!targetUnit || targetUnit.company_id !== authUser.companyId) {
        return NextResponse.json(
          { success: false, error: 'الوحدة غير موجودة أو لا تنتمي لشركتك' },
          { status: 403 }
        );
      }
    }

    const dbUpdates: any = { updated_at: new Date().toISOString() };    if (body.belongTo !== undefined) {
      dbUpdates.belong_to = (typeof body.belongTo === 'string' && body.belongTo.trim()) ? body.belongTo.trim() : null;
    }
    if (body.unitKind !== undefined) dbUpdates.unit_kind = body.unitKind;
    if (body.floor !== undefined) dbUpdates.floor = body.floor;
    if (body.side !== undefined) dbUpdates.side = body.side;
    if (body.area !== undefined) dbUpdates.area = body.area;
    if (body.gardenArea !== undefined) dbUpdates.garden_area = body.gardenArea;
    if (body.price !== undefined) dbUpdates.price = body.price;
    if (body.negotiable !== undefined) dbUpdates.negotiable = body.negotiable;
    if (body.deliveryNote !== undefined) dbUpdates.delivery_note = body.deliveryNote;
    if (body.paymentTerms !== undefined) dbUpdates.payment_terms = body.paymentTerms;
    if (body.paymentType !== undefined) dbUpdates.payment_type = body.paymentType;
    if (body.downPayment !== undefined) dbUpdates.down_payment = body.downPayment;
    if (body.installmentMonths !== undefined) dbUpdates.installment_months = body.installmentMonths;
    if (body.description !== undefined) dbUpdates.description = body.description;
    if (body.status !== undefined) dbUpdates.status = body.status;
    if (body.features !== undefined) dbUpdates.features = body.features;
    if (body.lat !== undefined) dbUpdates.lat = body.lat;
    if (body.lng !== undefined) dbUpdates.lng = body.lng;

    // عدد الغرف/الحمامات: لو الأعمدة لسه مش موجودة في قاعدة البيانات و المستخدم
    // دخّل رقم، بنرفض الحفظ كله برسالة واضحة بدل ما القيمة تضيع في صمت.
    const roomsValue = parseRoomCount(body.rooms);
    const bathroomsValue = parseRoomCount(body.bathrooms);
    const wantsRoomValues = (roomsValue ?? null) !== null || (bathroomsValue ?? null) !== null;
    const roomColumns = await unitRoomColumnsAvailable();
    if (wantsRoomValues && !roomColumns) {
      return NextResponse.json(
        { success: false, error: ROOM_COLUMNS_MISSING_MESSAGE },
        { status: 409 }
      );
    }
    if (roomColumns) {
      if (roomsValue !== undefined) dbUpdates.rooms = roomsValue;
      if (bathroomsValue !== undefined) dbUpdates.bathrooms = bathroomsValue;
    }

    const { error: updateErr } = await serverSupabase
      .from('units')
      .update(dbUpdates)
      .eq('id', id);

    if (updateErr) {
      return NextResponse.json({ success: false, error: updateErr.message }, { status: 500 });
    }

    // تحديث الوسائط إن وردت
    if (body.media !== undefined) {
      await serverSupabase.from('unit_media').delete().eq('unit_id', id);
      if (body.media.length > 0) {
        const mediaRows = body.media.map((m: any, index: number) => ({
          unit_id: id,
          owner_id: authUser.sub,
          kind: m.kind || 'image',
          storage_path: m.storagePath || null,
          external_url: m.externalUrl || null,
          caption: m.caption || '',
          sort_order: typeof m.sortOrder === 'number' ? m.sortOrder : index,
        }));
        await serverSupabase.from('unit_media').insert(mediaRows);
      }
    }

    // تسجيل سجل التعديل
    await serverSupabase.from('unit_history').insert({
      unit_id: id,
      changed_by: authUser.sub,
      change_type: 'details_update',
      details: `تم تحديث تفاصيل الوحدة بواسطة ${authUser.fullName}`,
    });

    return NextResponse.json({ success: true, message: 'تم تحديث الوحدة بنجاح' });
  } catch (err: any) {
    return handleApiError(err);
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const authUser = await requireAuth(request);

    const isSuper = authUser.role === 'super_admin';
    const isCompanyAdmin = authUser.role === 'company_admin' || authUser.role === 'admin';
    const isEmployee = authUser.role === 'user' && !!authUser.companyId;

    if (!isSuper && !isCompanyAdmin && !isEmployee) {
      return NextResponse.json(
        { success: false, error: 'غير مصرح بحذف الوحدة العقارية' },
        { status: 403 }
      );
    }

    if (!isSuper) {
      const { data: targetUnit } = await serverSupabase
        .from('units')
        .select('id, company_id')
        .eq('id', id)
        .maybeSingle();

      if (!targetUnit || targetUnit.company_id !== authUser.companyId) {
        return NextResponse.json(
          { success: false, error: 'الوحدة غير موجودة أو لا تنتمي لشركتك' },
          { status: 403 }
        );
      }
    }

    const { error } = await serverSupabase.from('units').delete().eq('id', id);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, message: 'تم حذف الوحدة بنجاح' });
  } catch (err: any) {
    return handleApiError(err);
  }
}
