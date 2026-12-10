import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, handleApiError } from '@/lib/server/auth';
import { serverSupabase } from '@/lib/server/supabase';
import {
  parseRoomCount,
  ROOM_COLUMNS_MISSING_MESSAGE,
  unitRoomColumnsAvailable,
} from '@/lib/server/units-schema';
import { Unit } from '@/lib/types';

export async function GET(request: NextRequest) {
  try {
    const authUser = await requireAuth(request);

    let query = serverSupabase.from('units').select(`
      *,
      companies (name, slug),
      buildings (zone_id, plot_no, features),
      unit_media (*),
      creator:profiles!units_created_by_fkey (id, full_name)
    `);

    // غير Super Admin يرى فقط وحدات شركته
    if (authUser.role !== 'super_admin' && authUser.companyId) {
      query = query.eq('company_id', authUser.companyId);
    }

    const { data: dbUnits, error } = await query.order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    const units: Unit[] = (dbUnits || []).map((u: any) => {
      const creatorObj = Array.isArray(u.creator) ? u.creator[0] : u.creator;
      return {
        id: u.id,
        companyId: u.company_id || undefined,
        companyName: u.companies?.name || undefined,
        companySlug: u.companies?.slug || undefined,
        belongTo: u.belong_to || u.companies?.name || undefined,
        createdBy: u.created_by || creatorObj?.id || undefined,
        createdByName: creatorObj?.full_name || undefined,
        buildingId: Number(u.building_id),
        zoneId: u.buildings?.zone_id || 1,
        plotNo: u.buildings?.plot_no || 1,
        unitKind: u.unit_kind,
        floor: u.floor !== null && u.floor !== undefined ? Number(u.floor) : undefined,
        side: u.side || undefined,
        area: Number(u.area),
        gardenArea: u.garden_area ? Number(u.garden_area) : undefined,
        rooms: u.rooms != null ? Number(u.rooms) : undefined,
        bathrooms: u.bathrooms != null ? Number(u.bathrooms) : undefined,
        price: Number(u.price),
        negotiable: Boolean(u.negotiable),
        deliveryNote: u.delivery_note || '',
        paymentTerms: u.payment_terms || '',
        paymentType: u.payment_type || undefined,
        downPayment: u.down_payment ? Number(u.down_payment) : 0,
        installmentMonths: u.installment_months ? Number(u.installment_months) : 0,
        description: u.description || '',
        status: u.status || 'available',
        lat: u.lat ? Number(u.lat) : undefined,
        lng: u.lng ? Number(u.lng) : undefined,
        media: (u.unit_media || [])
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
        features: u.features || [],
        createdAt: u.created_at,
        updatedAt: u.updated_at,
      };
    });

    return NextResponse.json({ success: true, data: units });
  } catch (err: any) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const authUser = await requireAuth(request);

    const isSuper = authUser.role === 'super_admin';
    const isCompanyAdmin = authUser.role === 'company_admin' || authUser.role === 'admin';
    const isEmployee = authUser.role === 'user' && !!authUser.companyId;

    if (!isSuper && !isCompanyAdmin && !isEmployee) {
      return NextResponse.json(
        { success: false, error: 'غير مصرح لك بإضافة وحدات عقارية' },
        { status: 403 }
      );
    }

    const body = await request.json();

    // عدد الغرف/الحمامات: العمود ممكن يكون لسه مش موجود في قاعدة البيانات.
    // لو المستخدم دخّل رقم في الحالة دي بنرفض الحفظ برسالة واضحة بدل ما القيمة تضيع في صمت.
    const roomsValue = parseRoomCount(body.rooms);
    const bathroomsValue = parseRoomCount(body.bathrooms);
    const wantsRoomValues = (roomsValue ?? null) !== null || (bathroomsValue ?? null) !== null;
    const roomColumns = await unitRoomColumnsAvailable();

    if (!roomColumns && wantsRoomValues) {
      return NextResponse.json(
        { success: false, error: ROOM_COLUMNS_MISSING_MESSAGE },
        { status: 409 }
      );
    }

    const targetCompanyId = isSuper ? (body.companyId || authUser.companyId) : authUser.companyId;
    if (!targetCompanyId) {
      return NextResponse.json(
        { success: false, error: 'يجب تحديد الشركة التابعة لها الوحدة' },
        { status: 400 }
      );
    }

    const insertData: any = {
      company_id: targetCompanyId,
      created_by: authUser.sub,
      belong_to: (body.belongTo && typeof body.belongTo === 'string' && body.belongTo.trim())
        ? body.belongTo.trim()
        : null,
      building_id: body.buildingId,
      unit_kind: body.unitKind,
      floor: body.floor !== undefined ? body.floor : null,
      side: body.side || null,
      area: body.area,
      garden_area: body.gardenArea || null,
      price: body.price,
      negotiable: body.negotiable || false,
      delivery_note: body.deliveryNote || null,
      payment_terms: body.paymentTerms || null,
      payment_type: body.paymentType || 'cash',
      down_payment: body.downPayment || 0,
      installment_months: body.installmentMonths || 0,
      description: body.description || null,
      status: body.status || 'available',
      lat: body.lat || null,
      lng: body.lng || null,
      features: body.features || [],
    };

    if (body.id) {
      insertData.id = body.id;
    }

    if (roomColumns) {
      if (roomsValue !== undefined) insertData.rooms = roomsValue;
      if (bathroomsValue !== undefined) insertData.bathrooms = bathroomsValue;
    }

    const { data: newUnit, error: unitErr } = await serverSupabase
      .from('units')
      .insert(insertData)
      .select('*, companies(name), buildings(zone_id, plot_no, features), creator:profiles!units_created_by_fkey (id, full_name)')
      .single();

    if (unitErr) {
      return NextResponse.json({ success: false, error: unitErr.message }, { status: 500 });
    }

    // إدراج وسائط الوحدة إن وجدت
    if (body.media && body.media.length > 0) {
      const mediaRows = body.media.map((m: any, index: number) => ({
        unit_id: newUnit.id,
        owner_id: authUser.sub,
        kind: m.kind || 'image',
        storage_path: m.storagePath || null,
        external_url: m.externalUrl || null,
        caption: m.caption || '',
        sort_order: typeof m.sortOrder === 'number' ? m.sortOrder : index,
      }));
      await serverSupabase.from('unit_media').insert(mediaRows);
    }

    // تسجيل سجل التعديلات unit_history
    await serverSupabase.from('unit_history').insert({
      unit_id: newUnit.id,
      changed_by: authUser.sub,
      change_type: 'created',
      new_status: newUnit.status,
      details: `تمت إضافة الوحدة إلى محفظة الشركة بواسطة ${authUser.fullName}`,
    });

    return NextResponse.json({
      success: true,
      data: newUnit,
      message: 'تم إضافة الوحدة العقارية بنجاح',
    });
  } catch (err: any) {
    return handleApiError(err);
  }
}
