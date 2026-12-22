import {
  CampaignLead,
  CampaignLeadStatus,
  CustomerStage,
  LeadActivity,
  LeadActivityType,
  LeadDistributionEntry,
  LeadImportBatch,
  LeadPlatformKey,
  LeadReportData,
  LeadStatusCounts,
} from '@/lib/types';
import { apiClient, ServiceResult } from './apiClient';

export type LeadFollowupFilter = 'all' | 'overdue' | 'today' | 'upcoming' | 'none';
export type LeadSortOption = 'newest' | 'oldest' | 'followup_asc' | 'status' | 'platform';

export interface LeadQueryFilters {
  companyId?: string;
  status?: CampaignLeadStatus | 'all';
  platform?: LeadPlatformKey | string | 'all';
  batchId?: string;
  assignedTo?: string; // UUID or 'unassigned' or 'all'
  followup?: LeadFollowupFilter;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  sort?: LeadSortOption;
  page?: number;
  limit?: number;
}

export interface LeadsListResponse {
  leads: CampaignLead[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  statusCounts: LeadStatusCounts;
}

export interface CheckDuplicatesResponse {
  existingPhones: string[];
  checkedCount: number;
}

export interface LeadImportRowInput {
  name: string;
  phone: string;
  email?: string;
  notes?: string;
  extraData?: Record<string, string>;
}

export interface ImportLeadsPayload {
  companyId?: string;
  sourcePlatform: LeadPlatformKey;
  sourceLabel?: string;
  campaignName?: string;
  fileName?: string;
  defaultNotes?: string;
  skipDuplicates?: boolean;
  allowUnassigned?: boolean;
  rows: LeadImportRowInput[];
}

export interface ImportLeadsResponse {
  batch: LeadImportBatch;
  distribution: LeadDistributionEntry[];
  summary: {
    totalRows: number;
    importedCount: number;
    skippedDuplicatesCount: number;
    skippedInvalidCount: number;
    unassignedCount: number;
  };
}

export interface UpdateLeadPayload {
  status?: CampaignLeadStatus;
  crmStage?: CustomerStage;
  nextFollowupAt?: string | null;
  otherLocation?: string | null;
  notes?: string | null;
  assignedTo?: string | null;
  activityNote?: string;
}

export interface BulkReassignPayload {
  companyId?: string;
  leadIds: string[];
  mode: 'single' | 'random_equal';
  targetUserId?: string;
}

export interface BulkReassignResponse {
  updatedCount: number;
  distribution: LeadDistributionEntry[];
}

export interface LeadReportFilters {
  companyId?: string;
  dateFrom?: string;
  dateTo?: string;
  platform?: string;
  batchId?: string;
  assignedTo?: string;
}

function buildQueryString(params: Record<string, string | number | undefined>): string {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([key, val]) => {
    if (val === undefined || val === '' || val === 'all') return;
    qs.set(key, String(val));
  });
  const str = qs.toString();
  return str ? `?${str}` : '';
}

export const leadService = {
  /**
   * جلب ليدز الحملات مع التصفية والفرز والصفحات وملخص الحالات
   */
  async fetchLeads(filters: LeadQueryFilters = {}): Promise<ServiceResult<LeadsListResponse>> {
    const query = buildQueryString({
      companyId: filters.companyId,
      status: filters.status,
      platform: filters.platform,
      batchId: filters.batchId,
      assignedTo: filters.assignedTo,
      followup: filters.followup,
      search: filters.search?.trim(),
      dateFrom: filters.dateFrom,
      dateTo: filters.dateTo,
      sort: filters.sort,
      page: filters.page,
      limit: filters.limit,
    });
    return apiClient.get<LeadsListResponse>(`/leads${query}`);
  },

  /**
   * فحص أرقام الهواتف المكررة في الشركة قبل الاستيراد
   */
  async checkDuplicates(
    phones: string[],
    companyId?: string
  ): Promise<ServiceResult<CheckDuplicatesResponse>> {
    return apiClient.post<CheckDuplicatesResponse>('/leads/check-duplicates', {
      phones,
      companyId,
    });
  },

  /**
   * رفع وتوزيع ليدز حملة جديدة بالتساوي وبشكل عشوائي على الوسطاء
   */
  async importLeads(payload: ImportLeadsPayload): Promise<ServiceResult<ImportLeadsResponse>> {
    return apiClient.post<ImportLeadsResponse>('/leads/import', payload);
  },

  /**
   * جلب تفاصيل ليد واحد مع سجل الأنشطة الكامل
   */
  async getLeadById(id: string): Promise<ServiceResult<CampaignLead>> {
    return apiClient.get<CampaignLead>(`/leads/${encodeURIComponent(id)}`);
  },

  /**
   * تحديث حالة أو متابعة أو ملاحظات أو تعيين ليد
   */
  async updateLead(
    id: string,
    updates: UpdateLeadPayload
  ): Promise<ServiceResult<CampaignLead>> {
    return apiClient.patch<CampaignLead>(`/leads/${encodeURIComponent(id)}`, updates);
  },

  /**
   * حذف ناعم لليد (متاح لمدير الشركة والمدير العام فقط)
   */
  async deleteLead(id: string): Promise<ServiceResult<{ id: string }>> {
    return apiClient.delete<{ id: string }>(`/leads/${encodeURIComponent(id)}`);
  },

  /**
   * تسجيل نشاط (مكالمة، واتساب، ملاحظة، جدولة متابعة)
   */
  async addLeadActivity(
    id: string,
    type: Extract<LeadActivityType, 'call' | 'whatsapp' | 'note' | 'followup_scheduled'>,
    note: string
  ): Promise<ServiceResult<LeadActivity>> {
    return apiClient.post<LeadActivity>(`/leads/${encodeURIComponent(id)}/activities`, {
      type,
      note,
    });
  },

  /**
   * إعادة تعيين مجموعة ليدز لوسيط محدد أو توزيع عشوائي متساوٍ
   */
  async bulkReassign(
    payload: BulkReassignPayload
  ): Promise<ServiceResult<BulkReassignResponse>> {
    return apiClient.post<BulkReassignResponse>('/leads/bulk-reassign', payload);
  },

  /**
   * جلب سجل دفعات الرفع مع عدادات الحالات الحية
   */
  async fetchBatches(companyId?: string): Promise<ServiceResult<LeadImportBatch[]>> {
    const query = buildQueryString({ companyId });
    return apiClient.get<LeadImportBatch[]>(`/leads/batches${query}`);
  },

  /**
   * حذف ناعم لدفعة رفع وكافة ليداتها
   */
  async deleteBatch(
    id: string
  ): Promise<ServiceResult<{ id: string; deletedLeadsCount: number }>> {
    return apiClient.delete<{ id: string; deletedLeadsCount: number }>(
      `/leads/batches/${encodeURIComponent(id)}`
    );
  },

  /**
   * جلب تقارير وتحليلات ليدز الحملات
   */
  async fetchReport(
    filters: LeadReportFilters = {}
  ): Promise<ServiceResult<LeadReportData>> {
    const query = buildQueryString({
      companyId: filters.companyId,
      dateFrom: filters.dateFrom,
      dateTo: filters.dateTo,
      platform: filters.platform,
      batchId: filters.batchId,
      assignedTo: filters.assignedTo,
    });
    return apiClient.get<LeadReportData>(`/leads/reports${query}`);
  },
};
