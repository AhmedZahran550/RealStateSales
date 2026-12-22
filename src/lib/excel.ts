import * as XLSX from 'xlsx';
import {
  CampaignLead,
  LEAD_STATUS_CONFIG,
  LEAD_STATUS_ORDER,
  LeadReportData,
  Unit,
  UNIT_KIND_LABELS,
  UNIT_STATUS_CONFIG,
  getLeadPlatformLabel,
} from './types';

export const exportUnitsToExcel = (units: Unit[], filename = 'وحدات_الحي_المتميز_الواحة.xlsx') => {
  const data = units.map((u, index) => ({
    'م': index + 1,
    'المنطقة': `المنطقة ${u.zoneId}`,
    'رقم القطعة': u.plotNo,
    'نوع الوحدة': UNIT_KIND_LABELS[u.unitKind] || u.unitKind,
    'الدور': u.floor === 0 ? 'أرضي' : u.floor ? `دور ${u.floor}` : 'غير محدد',
    'الواجهة / الاتجاه': u.side || '-',
    'المساحة (م²)': u.area,
    'الحديقة (م²)': u.gardenArea || 0,
    'السعر الإجمالي (ج.م)': u.price,
    'سعر المتر التقريبي (ج.م)': Math.round(u.price / (u.area || 1)),
    'قابل للتفاوض': u.negotiable ? 'نعم' : 'لا',
    'موعد التسليم': u.deliveryNote,
    'نظام السداد': u.paymentTerms,
    'الحالة': UNIT_STATUS_CONFIG[u.status]?.label || u.status,
    'خاص بـ / الجهة التابعة': u.belongTo || u.companyName || 'محفظة الشركة',
    'أضاف بواسطة': u.createdByName || '-',
    'الشركة المسؤولة': u.companyName || '-',
    'المميزات والمواصفات': (u.features || []).join('، '),
    'تاريخ الإضافة': new Date(u.createdAt).toLocaleDateString('ar-EG'),
  }));

  const worksheet = XLSX.utils.json_to_sheet(data);

  // Set Right-To-Left direction on worksheet
  worksheet['!views'] = [{ RTL: true }];

  // Column widths
  worksheet['!cols'] = [
    { wch: 5 }, // index
    { wch: 15 }, // zone
    { wch: 12 }, // plot
    { wch: 28 }, // kind
    { wch: 12 }, // floor
    { wch: 20 }, // side
    { wch: 14 }, // area
    { wch: 14 }, // garden
    { wch: 20 }, // price
    { wch: 22 }, // price/m
    { wch: 14 }, // neg
    { wch: 25 }, // delivery
    { wch: 30 }, // terms
    { wch: 16 }, // status
    { wch: 24 }, // belongTo
    { wch: 20 }, // createdBy
    { wch: 22 }, // broker
    { wch: 35 }, // services
    { wch: 16 }, // date
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'الوحدات المتاحة');

  XLSX.writeFile(workbook, filename);
};

function formatDateTimeAr(iso?: string | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('ar-EG', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function setRtlView(worksheet: XLSX.WorkSheet, colWidths: number[]) {
  worksheet['!views'] = [{ RTL: true }];
  worksheet['!cols'] = colWidths.map((wch) => ({ wch }));
}

/**
 * تحميل قالب Excel جاهز لرفع ليدز الحملات مع الحفاظ على تنسيق رقم الهاتف كنص
 */
export const downloadLeadsTemplate = (filename = 'قالب_ليدز_الحملات.xlsx') => {
  const rows = [
    ['الاسم', 'رقم الهاتف', 'البريد الإلكتروني', 'ملاحظات'],
    ['أحمد محمد علي', '01012345678', 'ahmed@example.com', 'مهتم بشقة أرضي بحديقة'],
    ['سارة حسن محمود', '+201198765432', 'sara@example.com', 'تفضل التواصل مساءً'],
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(rows);

  // إجبار عمود الهاتف على أن يكون نصاً حتى لا يسقط الصفر الأول في Excel
  ['B2', 'B3'].forEach((addr) => {
    const cell = worksheet[addr];
    if (cell) {
      cell.t = 's';
      cell.z = '@';
    }
  });

  setRtlView(worksheet, [26, 20, 28, 36]);

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'نموذج الليدز');
  XLSX.writeFile(workbook, filename);
};

/**
 * تصدير قائمة ليدز الحملات إلى ملف Excel RTL
 */
export const exportLeadsToExcel = (
  leads: CampaignLead[],
  filename = 'ليدز_الحملات.xlsx'
) => {
  const data = leads.map((lead, index) => ({
    'م': index + 1,
    'الاسم': lead.name,
    'رقم الهاتف': lead.phone,
    'البريد الإلكتروني': lead.email || '-',
    'الحالة': LEAD_STATUS_CONFIG[lead.status]?.label || lead.status,
    'المنصة / المصدر': getLeadPlatformLabel(lead.sourcePlatform, lead.sourceLabel),
    'اسم الحملة': lead.campaignName || '-',
    'الوسيط المسؤول': lead.assignedToName || 'غير موزع',
    'موعد المتابعة القادمة': formatDateTimeAr(lead.nextFollowupAt),
    'المكان / المشروع الآخر': lead.otherLocation || '-',
    'ملاحظات': lead.notes || '-',
    'آخر تواصل': formatDateTimeAr(lead.lastContactedAt),
    'تاريخ الإضافة': formatDateTimeAr(lead.createdAt),
  }));

  const worksheet = XLSX.utils.json_to_sheet(data);
  setRtlView(worksheet, [6, 24, 18, 26, 20, 18, 22, 22, 22, 24, 34, 22, 22]);

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'ليدز الحملات');
  XLSX.writeFile(workbook, filename);
};

/**
 * تصدير تقرير ليدز الحملات متعدد الأوراق إلى Excel RTL
 */
export const exportLeadReportToExcel = (
  report: LeadReportData,
  filename = 'تقرير_ليدز_الحملات.xlsx'
) => {
  const workbook = XLSX.utils.book_new();

  // الورقة 1: ملخص
  const summaryRows: Array<{ 'المؤشر': string; 'القيمة': string | number }> = [
    { 'المؤشر': 'إجمالي الليدز', 'القيمة': report.totalLeads },
    { 'المؤشر': 'غير موزع', 'القيمة': report.unassignedCount },
    { 'المؤشر': 'تم التواصل معهم', 'القيمة': report.contactedCount },
    { 'المؤشر': 'نسبة التواصل %', 'القيمة': `${report.contactedRate}%` },
    { 'المؤشر': 'العملاء المهتمون', 'القيمة': report.interestedCount },
    { 'المؤشر': 'نسبة الاهتمام %', 'القيمة': `${report.interestedRate}%` },
    { 'المؤشر': 'متابعات متأخرة', 'القيمة': report.overdueFollowupsCount },
    { 'المؤشر': 'متابعات اليوم', 'القيمة': report.dueTodayFollowupsCount },
    { 'المؤشر': 'تاريخ إنشاء التقرير', 'القيمة': formatDateTimeAr(report.generatedAt) },
  ];

  LEAD_STATUS_ORDER.forEach((status) => {
    summaryRows.push({
      'المؤشر': `حالة: ${LEAD_STATUS_CONFIG[status].label}`,
      'القيمة': report.statusCounts[status] || 0,
    });
  });

  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  setRtlView(summarySheet, [32, 24]);
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'ملخص');

  // الورقة 2: حسب المنصة
  const platformRows = report.byPlatform.map((row) => ({
    'المنصة / المصدر': row.platformLabel,
    'الإجمالي': row.total,
    'نسبة التواصل %': `${row.contactedRate}%`,
    'نسبة الاهتمام %': `${row.interestedRate}%`,
    'لم يتم التواصل': row.statusCounts.not_contacted,
    'تم التواصل': row.statusCounts.contacted,
    'مهتم': row.statusCounts.interested,
    'المتابعة بعد فترة': row.statusCounts.follow_up_later,
    'مهتم في مكان آخر': row.statusCounts.interested_elsewhere,
    'لا يرد / مغلق': row.statusCounts.no_answer,
    'غير مهتم': row.statusCounts.not_interested,
  }));
  const platformSheet = XLSX.utils.json_to_sheet(
    platformRows.length > 0 ? platformRows : [{ 'المنصة / المصدر': 'لا توجد بيانات' }]
  );
  setRtlView(platformSheet, [22, 12, 15, 15, 15, 14, 10, 16, 18, 15, 12]);
  XLSX.utils.book_append_sheet(workbook, platformSheet, 'حسب المنصة');

  // الورقة 3: حسب الوسيط
  const brokerRows = report.byBroker.map((row) => ({
    'الوسيط': row.fullName,
    'المسند': row.total,
    'بانتظار التواصل': row.pending,
    'تم التواصل': row.contacted,
    'مهتم': row.interested,
    'المتابعة بعد فترة': row.followUpLater,
    'مهتم في مكان آخر': row.interestedElsewhere,
    'لا يرد / مغلق': row.noAnswer,
    'غير مهتم': row.notInterested,
    'نسبة التواصل %': `${row.contactedRate}%`,
    'نسبة الاهتمام %': `${row.interestedRate}%`,
    'متابعات متأخرة': row.overdueFollowups,
    'آخر نشاط': formatDateTimeAr(row.lastActivityAt),
  }));
  const brokerSheet = XLSX.utils.json_to_sheet(
    brokerRows.length > 0 ? brokerRows : [{ 'الوسيط': 'لا توجد بيانات' }]
  );
  setRtlView(brokerSheet, [24, 12, 15, 14, 10, 16, 18, 15, 12, 15, 15, 15, 22]);
  XLSX.utils.book_append_sheet(workbook, brokerSheet, 'حسب الوسيط');

  // الورقة 4: حسب الدفعة
  const batchRows = report.byBatch.map((row) => ({
    'اسم الحملة': row.campaignName || '-',
    'اسم الملف': row.fileName || '-',
    'المنصة / المصدر': row.platformLabel,
    'تاريخ الرفع': formatDateTimeAr(row.createdAt),
    'الإجمالي': row.total,
    'نسبة التواصل %': `${row.contactedRate}%`,
    'نسبة الاهتمام %': `${row.interestedRate}%`,
    'لم يتم التواصل': row.statusCounts.not_contacted,
    'مهتم': row.statusCounts.interested,
    'غير مهتم': row.statusCounts.not_interested,
  }));
  const batchSheet = XLSX.utils.json_to_sheet(
    batchRows.length > 0 ? batchRows : [{ 'اسم الحملة': 'لا توجد بيانات' }]
  );
  setRtlView(batchSheet, [24, 24, 18, 22, 12, 15, 15, 15, 10, 12]);
  XLSX.utils.book_append_sheet(workbook, batchSheet, 'حسب الدفعة');

  XLSX.writeFile(workbook, filename);
};
