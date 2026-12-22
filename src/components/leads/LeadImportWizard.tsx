'use client';

import React, { useMemo, useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  UploadCloud,
  Download,
  FileSpreadsheet,
  X,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Users,
  UserPlus,
  RefreshCw,
  ShieldAlert,
  Shuffle,
  BarChart3,
  ListChecks,
  ThumbsUp,
  Camera,
  Music2,
  MousePointerClick,
  PlayCircle,
  MessageCircle,
  Zap,
  Globe,
  Megaphone,
  type LucideIcon,
} from 'lucide-react';
import {
  LEAD_PLATFORMS,
  LEAD_PLATFORM_ORDER,
  LeadColumnMapping,
  LeadPlatformKey,
  UserProfile,
  getLeadPlatformLabel,
} from '@/lib/types';
import {
  autoDetectColumnMapping,
  computeBalancedCounts,
  isValidPhone,
  normalizePhone,
} from '@/lib/lead-utils';
import {
  MAX_LEAD_FILE_SIZE_BYTES,
  MAX_LEAD_ROWS,
  ParsedLeadFile,
  parseLeadFile,
} from '@/lib/lead-parser';
import { downloadLeadsTemplate } from '@/lib/excel';
import {
  ImportLeadsResponse,
  LeadImportRowInput,
  leadService,
} from '@/services/leadService';
import { LeadPlatformChip } from './LeadStatusBadge';

export interface LeadImportWizardProps {
  companyId?: string;
  companyUsers: UserProfile[];
  onImportComplete?: (result: ImportLeadsResponse) => void;
  onNavigateTab?: (tab: 'all' | 'reports' | 'batches', batchId?: string) => void;
}

const PLATFORM_ICONS: Record<LeadPlatformKey, LucideIcon> = {
  facebook: ThumbsUp,
  instagram: Camera,
  tiktok: Music2,
  google_ads: MousePointerClick,
  youtube: PlayCircle,
  whatsapp: MessageCircle,
  snapchat: Zap,
  website: Globe,
  referral: Users,
  other: Megaphone,
};

const STEPS: Array<{ id: 1 | 2 | 3; label: string }> = [
  { id: 1, label: 'المصدر والملف' },
  { id: 2, label: 'مطابقة الأعمدة وفحص التكرار' },
  { id: 3, label: 'معاينة التوزيع والتأكيد' },
];

export function LeadImportWizard({
  companyId,
  companyUsers,
  onImportComplete,
  onNavigateTab,
}: LeadImportWizardProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // خطوة المعالج
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // الخطوة 1: المصدر والملف
  const [sourcePlatform, setSourcePlatform] = useState<LeadPlatformKey | ''>('');
  const [sourceLabel, setSourceLabel] = useState('');
  const [campaignName, setCampaignName] = useState('');
  const [defaultNotes, setDefaultNotes] = useState('');
  const [parsedFile, setParsedFile] = useState<ParsedLeadFile | null>(null);
  const [parsing, setParsing] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  // الخطوة 2: مطابقة الأعمدة وفحص التكرار
  const [mapping, setMapping] = useState<LeadColumnMapping>({
    name: null,
    phone: null,
    email: null,
    notes: null,
  });
  const [dbDuplicates, setDbDuplicates] = useState<Set<string>>(new Set());
  const [checkingDuplicates, setCheckingDuplicates] = useState(false);
  const [duplicateCheckError, setDuplicateCheckError] = useState<string | null>(null);
  const [skipDuplicates, setSkipDuplicates] = useState(true);

  // الخطوة 3: التوزيع والتأكيد
  const [allowUnassigned, setAllowUnassigned] = useState(false);
  const [importing, setImporting] = useState(false);
  const [receipt, setReceipt] = useState<ImportLeadsResponse | null>(null);

  // رسائل خطأ عامة للخطوة الحالية
  const [error, setError] = useState<string | null>(null);

  const eligibleBrokers = useMemo(
    () => companyUsers.filter((u) => u.role === 'user'),
    [companyUsers]
  );
  const excludedAdminsCount = useMemo(
    () =>
      companyUsers.filter(
        (u) => u.role === 'company_admin' || u.role === 'admin' || u.role === 'super_admin'
      ).length,
    [companyUsers]
  );

  // الأعمدة الإضافية المحفوظة في extraData
  const extraHeaders = useMemo(() => {
    if (!parsedFile) return [];
    const mapped = new Set(
      [mapping.name, mapping.phone, mapping.email, mapping.notes].filter(
        Boolean
      ) as string[]
    );
    return parsedFile.headers.filter((h) => !mapped.has(h));
  }, [parsedFile, mapping]);

  // تحليل الصفوف بناءً على المطابقة الحالية
  const analyzedRows = useMemo(() => {
    if (!parsedFile || !mapping.phone) {
      return {
        items: [] as Array<{
          rowIndex: number;
          name: string;
          rawPhone: string;
          normalizedPhone: string;
          email: string;
          notes: string;
          extraData: Record<string, string>;
          status: 'valid' | 'invalid' | 'dup_file' | 'dup_db';
        }>,
        uniqueValidPhones: [] as string[],
        validCount: 0,
        invalidCount: 0,
        dupFileCount: 0,
        dupDbCount: 0,
      };
    }

    const seenPhones = new Set<string>();
    const uniqueValidSet = new Set<string>();
    let validCount = 0;
    let invalidCount = 0;
    let dupFileCount = 0;
    let dupDbCount = 0;

    const items = parsedFile.rows.map((row, idx) => {
      const rawPhone = mapping.phone ? row[mapping.phone] || '' : '';
      const normalized = normalizePhone(rawPhone);
      const valid = isValidPhone(normalized);
      const rawName = mapping.name ? (row[mapping.name] || '').trim() : '';
      const email = mapping.email ? (row[mapping.email] || '').trim() : '';
      const notes = mapping.notes ? (row[mapping.notes] || '').trim() : '';

      const extraData: Record<string, string> = {};
      for (const h of extraHeaders) {
        const val = (row[h] || '').trim();
        if (val) extraData[h] = val;
      }

      let status: 'valid' | 'invalid' | 'dup_file' | 'dup_db' = 'valid';
      if (!valid) {
        status = 'invalid';
        invalidCount++;
      } else {
        uniqueValidSet.add(normalized);
        if (seenPhones.has(normalized)) {
          status = 'dup_file';
          dupFileCount++;
        } else if (dbDuplicates.has(normalized)) {
          status = 'dup_db';
          dupDbCount++;
        } else {
          validCount++;
        }
        seenPhones.add(normalized);
      }

      return {
        rowIndex: idx + 1,
        name: rawName || normalized || `ليد ${idx + 1}`,
        rawPhone,
        normalizedPhone: normalized,
        email,
        notes,
        extraData,
        status,
      };
    });

    return {
      items,
      uniqueValidPhones: Array.from(uniqueValidSet),
      validCount,
      invalidCount,
      dupFileCount,
      dupDbCount,
    };
  }, [parsedFile, mapping, extraHeaders, dbDuplicates]);

  // الصفوف النهائية التي سيتم استيرادها
  const rowsToImport = useMemo<LeadImportRowInput[]>(() => {
    return analyzedRows.items
      .filter((item) => {
        if (item.status === 'invalid') return false;
        if (skipDuplicates && (item.status === 'dup_file' || item.status === 'dup_db')) {
          return false;
        }
        return true;
      })
      .map((item) => ({
        name: item.name,
        phone: item.rawPhone || item.normalizedPhone,
        email: item.email || undefined,
        notes: item.notes || undefined,
        extraData: Object.keys(item.extraData).length > 0 ? item.extraData : undefined,
      }));
  }, [analyzedRows.items, skipDuplicates]);

  const balancedPreview = useMemo(() => {
    const counts = computeBalancedCounts(rowsToImport.length, eligibleBrokers.length);
    return eligibleBrokers.map((broker, idx) => ({
      broker,
      count: counts[idx] ?? 0,
    }));
  }, [rowsToImport.length, eligibleBrokers]);

  // فحص التكرار التلقائي في الخطوة 2
  const runDuplicateCheck = useCallback(
    async (phones: string[]) => {
      if (phones.length === 0) {
        setDbDuplicates(new Set());
        setDuplicateCheckError(null);
        return;
      }
      setCheckingDuplicates(true);
      setDuplicateCheckError(null);
      const res = await leadService.checkDuplicates(phones, companyId);
      setCheckingDuplicates(false);
      if (!res.success || !res.data) {
        setDuplicateCheckError(res.error || 'تعذر فحص التكرار في قاعدة البيانات حالياً');
        return;
      }
      setDbDuplicates(new Set(res.data.existingPhones));
    },
    [companyId]
  );

  // تشغيل فحص التكرار عند الدخول للخطوة 2 أو تغيير عمود الهاتف
  const phonesSignature = analyzedRows.uniqueValidPhones.join(',');
  useEffect(() => {
    if (step !== 2 || !mapping.phone) return;
    const phones = phonesSignature ? phonesSignature.split(',') : [];
    const timer = setTimeout(() => {
      runDuplicateCheck(phones);
    }, 200);
    return () => clearTimeout(timer);
  }, [step, mapping.phone, phonesSignature, runDuplicateCheck]);

  // معالجة قراءة الملف
  const handleFileSelected = async (file: File | null) => {
    if (!file) return;
    setError(null);
    setParsing(true);
    try {
      const parsed = await parseLeadFile(file);
      setParsedFile(parsed);
      setMapping(autoDetectColumnMapping(parsed.headers));
      setDbDuplicates(new Set());
      setDuplicateCheckError(null);
    } catch (err) {
      setParsedFile(null);
      setError(err instanceof Error ? err.message : 'تعذر قراءة الملف');
    } finally {
      setParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0] || null;
    handleFileSelected(file);
  };

  const goToStep2 = () => {
    setError(null);
    if (!sourcePlatform) {
      setError('يرجى اختيار منصة أو مصدر الحملة أولاً');
      return;
    }
    if (sourcePlatform === 'other' && !sourceLabel.trim()) {
      setError('يرجى كتابة اسم المصدر المخصص');
      return;
    }
    if (!parsedFile) {
      setError('يرجى رفع ملف CSV أو Excel يحتوي على بيانات الليدز');
      return;
    }
    setStep(2);
  };

  const goToStep3 = () => {
    setError(null);
    if (!mapping.phone) {
      setError('يرجى تحديد عمود رقم الهاتف للمتابعة');
      return;
    }
    if (rowsToImport.length === 0) {
      setError('لا توجد صفوف صالحة للاستيراد وفق الإعدادات الحالية');
      return;
    }
    setStep(3);
  };

  const handleConfirmImport = async () => {
    if (!sourcePlatform || !parsedFile) return;
    setError(null);

    if (eligibleBrokers.length === 0 && !allowUnassigned) {
      setError('لا يوجد وسطاء متاحون للتوزيع. فعّل خيار الحفظ بدون توزيع أو أضف وسطاء أولاً.');
      return;
    }

    setImporting(true);
    const res = await leadService.importLeads({
      companyId,
      sourcePlatform,
      sourceLabel: sourcePlatform === 'other' ? sourceLabel.trim() : undefined,
      campaignName: campaignName.trim() || undefined,
      fileName: parsedFile.fileName,
      defaultNotes: defaultNotes.trim() || undefined,
      skipDuplicates,
      allowUnassigned: eligibleBrokers.length === 0 ? allowUnassigned : false,
      rows: rowsToImport,
    });
    setImporting(false);

    if (!res.success || !res.data) {
      setError(res.error || 'تعذر تنفيذ الاستيراد، يرجى المحاولة مرة أخرى');
      return;
    }

    setReceipt(res.data);
    onImportComplete?.(res.data);
  };

  const handleReset = () => {
    setStep(1);
    setSourcePlatform('');
    setSourceLabel('');
    setCampaignName('');
    setDefaultNotes('');
    setParsedFile(null);
    setMapping({ name: null, phone: null, email: null, notes: null });
    setDbDuplicates(new Set());
    setDuplicateCheckError(null);
    setSkipDuplicates(true);
    setAllowUnassigned(false);
    setReceipt(null);
    setError(null);
  };

  const updateMappingField = (field: keyof LeadColumnMapping, value: string) => {
    setError(null);
    const nextVal = value || null;
    setMapping((prev) => {
      const updated = { ...prev };
      if (nextVal) {
        (Object.keys(updated) as Array<keyof LeadColumnMapping>).forEach((k) => {
          if (k !== field && updated[k] === nextVal) {
            updated[k] = null;
          }
        });
      }
      updated[field] = nextVal;
      return updated;
    });
  };

  // إيصال إتمام الاستيراد
  if (receipt) {
    return (
      <div className="card card-bordered p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 pb-4 border-b border-outline-variant">
          <div className="w-12 h-12 rounded-2xl bg-success-container text-on-success-container flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div className="min-w-0 space-y-1">
            <h2 className="text-lg font-black text-on-surface">
              تم استيراد الليدز وتوزيعها بنجاح
            </h2>
            <div className="flex flex-wrap items-center gap-1.5">
              <LeadPlatformChip
                platform={receipt.batch.sourcePlatform}
                sourceLabel={receipt.batch.sourceLabel}
              />
              {receipt.batch.campaignName && (
                <span className="chip">{receipt.batch.campaignName}</span>
              )}
              {receipt.batch.fileName && (
                <span className="badge badge-neutral break-all">
                  {receipt.batch.fileName}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* ملخص الأرقام */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="panel-section p-3.5">
            <span className="text-[11px] font-bold text-on-surface-variant block">
              تم استيرادها
            </span>
            <span className="text-2xl font-black text-primary tabular-nums">
              {receipt.summary.importedCount.toLocaleString('ar-EG')}
            </span>
          </div>
          <div className="panel-section p-3.5">
            <span className="text-[11px] font-bold text-on-surface-variant block">
              مكرر تم تخطيه
            </span>
            <span className="text-2xl font-black text-on-surface-variant tabular-nums">
              {receipt.summary.skippedDuplicatesCount.toLocaleString('ar-EG')}
            </span>
          </div>
          <div className="panel-section p-3.5">
            <span className="text-[11px] font-bold text-on-surface-variant block">
              صفوف غير صالحة
            </span>
            <span className="text-2xl font-black text-on-surface-variant tabular-nums">
              {receipt.summary.skippedInvalidCount.toLocaleString('ar-EG')}
            </span>
          </div>
          <div className="panel-section p-3.5">
            <span className="text-[11px] font-bold text-on-surface-variant block">
              غير موزع
            </span>
            <span className="text-2xl font-black text-warning tabular-nums">
              {receipt.summary.unassignedCount.toLocaleString('ar-EG')}
            </span>
          </div>
        </div>

        {/* تفاصيل التوزيع الفعلي */}
        {receipt.distribution.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="text-xs font-black text-on-surface flex items-center gap-1.5">
              <Shuffle className="w-4 h-4 text-primary" />
              <span>التوزيع العشوائي الفعلي على الوسطاء</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {receipt.distribution.map((entry) => (
                <div
                  key={entry.userId}
                  className="panel-section px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-bold text-on-surface truncate">
                    {entry.fullName}
                  </span>
                  <span className="badge badge-success shrink-0 tabular-nums">
                    {entry.count.toLocaleString('ar-EG')} ليد
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* أزرار المتابعة */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => onNavigateTab?.('all', receipt.batch.id)}
            className="btn-primary min-h-[44px] px-5 text-xs flex-1 sm:flex-none"
          >
            <ListChecks className="w-4 h-4" />
            <span>عرض ليدز الدفعة</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab?.('reports')}
            className="btn-tonal min-h-[44px] px-4 text-xs flex-1 sm:flex-none"
          >
            <BarChart3 className="w-4 h-4" />
            <span>عرض التقارير</span>
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="min-h-[44px] px-4 rounded-2xl border border-outline-variant bg-surface-container-lowest text-on-surface font-bold text-xs hover:bg-surface-container-low cursor-pointer transition-colors"
          >
            رفع دفعة جديدة
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="card card-bordered p-4 sm:p-6 space-y-5">
      {/* مؤشر الخطوات */}
      <ol className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {STEPS.map((s) => {
          const isActive = step === s.id;
          const isDone = step > s.id;
          return (
            <li
              key={s.id}
              className={`rounded-xl border px-3 py-2.5 flex items-center gap-2.5 text-xs font-bold ${
                isActive
                  ? 'bg-primary text-on-primary border-primary'
                  : isDone
                  ? 'bg-success-container text-on-success-container border-success/40'
                  : 'bg-surface-container-low text-on-surface-variant border-outline-variant'
              }`}
            >
              <span
                className={`w-6 h-6 rounded-lg flex items-center justify-center text-[11px] font-black shrink-0 ${
                  isActive
                    ? 'bg-surface-container-lowest text-primary'
                    : isDone
                    ? 'bg-success text-on-success'
                    : 'bg-surface-container text-on-surface-variant'
                }`}
              >
                {isDone ? <CheckCircle2 className="w-3.5 h-3.5" /> : s.id}
              </span>
              <span className="truncate">{s.label}</span>
            </li>
          );
        })}
      </ol>

      {error && (
        <div className="flex items-start gap-2 rounded-xl bg-error-container text-on-error-container px-4 py-3 text-xs font-bold border border-error/30">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* الخطوة 1: المصدر والملف */}
      {step === 1 && (
        <div className="space-y-5">
          {/* اختيار المنصة */}
          <div className="space-y-2.5">
            <label className="text-xs font-black text-on-surface block">
              منصة / مصدر الحملة <span className="text-error">*</span>
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
              {LEAD_PLATFORM_ORDER.map((key) => {
                const Icon = PLATFORM_ICONS[key];
                const active = sourcePlatform === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setSourcePlatform(key);
                      setError(null);
                    }}
                    aria-pressed={active}
                    className={`min-h-[52px] px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 cursor-pointer transition-all active:scale-[0.98] ${
                      active
                        ? 'bg-primary text-on-primary border-primary shadow-xs'
                        : 'bg-surface-container-lowest text-on-surface border-outline-variant hover:bg-surface-container-low'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{LEAD_PLATFORMS[key].label}</span>
                  </button>
                );
              })}
            </div>

            {sourcePlatform === 'other' && (
              <div className="pt-1 max-w-md space-y-1">
                <label
                  htmlFor="lead-source-label"
                  className="text-xs font-bold text-on-surface-variant block"
                >
                  اسم المصدر المخصص <span className="text-error">*</span>
                </label>
                <input
                  id="lead-source-label"
                  type="text"
                  value={sourceLabel}
                  onChange={(e) => {
                    setSourceLabel(e.target.value);
                    setError(null);
                  }}
                  placeholder="مثال: معرض سيتي سكيب، لافتة طريق السويس"
                  className="input-base w-full min-h-[44px]"
                  required
                />
              </div>
            )}
          </div>

          {/* بيانات الحملة الاختيارية */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="lead-campaign-name"
                className="text-xs font-bold text-on-surface-variant block"
              >
                اسم الحملة أو الدفعة (اختياري)
              </label>
              <input
                id="lead-campaign-name"
                type="text"
                value={campaignName}
                onChange={(e) => setCampaignName(e.target.value)}
                placeholder="مثال: حملة شقق بيت الوطن - ديسمبر"
                className="input-base w-full min-h-[44px]"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="lead-default-notes"
                className="text-xs font-bold text-on-surface-variant block"
              >
                ملاحظات افتراضية لكل الليدز (اختياري)
              </label>
              <input
                id="lead-default-notes"
                type="text"
                value={defaultNotes}
                onChange={(e) => setDefaultNotes(e.target.value)}
                placeholder="تُضاف عند عدم وجود ملاحظة في الملف"
                className="input-base w-full min-h-[44px]"
              />
            </div>
          </div>

          {/* رفع الملف */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-black text-on-surface">
                ملف الليدز (CSV أو Excel) <span className="text-error">*</span>
              </label>
              <button
                type="button"
                onClick={() => downloadLeadsTemplate()}
                className="btn-tonal min-h-[40px] px-3.5 text-xs"
              >
                <Download className="w-4 h-4" />
                <span>تحميل قالب Excel جاهز</span>
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={(e) => handleFileSelected(e.target.files?.[0] || null)}
              className="sr-only"
              id="lead-file-upload-input"
            />

            {!parsedFile ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                onClick={() => !parsing && fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`rounded-2xl border-2 border-dashed p-6 sm:p-10 text-center cursor-pointer transition-colors ${
                  dragActive
                    ? 'border-primary bg-surface-container'
                    : 'border-outline-variant bg-surface-container-low hover:border-primary hover:bg-surface-container'
                }`}
              >
                {parsing ? (
                  <div className="flex flex-col items-center gap-2 text-primary">
                    <Loader2 className="w-8 h-8 animate-spin" />
                    <span className="text-sm font-black">جارٍ قراءة وتحليل الملف...</span>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2.5">
                    <div className="w-12 h-12 rounded-2xl bg-surface-container-lowest border border-outline-variant text-primary flex items-center justify-center">
                      <UploadCloud className="w-6 h-6" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-black text-on-surface">
                        اضغط لاختيار ملف أو اسحبه وأفلته هنا
                      </p>
                      <p className="text-xs font-semibold text-on-surface-variant">
                        يدعم CSV (UTF-8)، XLSX، XLS — بحد أقصى{' '}
                        {Math.round(MAX_LEAD_FILE_SIZE_BYTES / (1024 * 1024))} ميجابايت و{' '}
                        {MAX_LEAD_ROWS.toLocaleString('ar-EG')} صف
                      </p>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="panel-section p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-success-container text-on-success-container flex items-center justify-center shrink-0">
                    <FileSpreadsheet className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-black text-on-surface break-all">
                      {parsedFile.fileName}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <span className="badge badge-success tabular-nums">
                        {parsedFile.totalRows.toLocaleString('ar-EG')} صف
                      </span>
                      <span className="badge badge-neutral tabular-nums">
                        {parsedFile.headers.length.toLocaleString('ar-EG')} عمود
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="btn-tonal min-h-[40px] px-3 text-xs"
                  >
                    استبدال الملف
                  </button>
                  <button
                    type="button"
                    onClick={() => setParsedFile(null)}
                    className="min-h-[40px] min-w-[40px] rounded-xl text-error hover:bg-error-container flex items-center justify-center cursor-pointer transition-colors"
                    aria-label="إزالة الملف"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end pt-2 border-t border-outline-variant">
            <button
              type="button"
              onClick={goToStep2}
              className="btn-primary min-h-[44px] px-6 text-xs w-full sm:w-auto"
            >
              <span>التالي: مطابقة الأعمدة وفحص التكرار</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* الخطوة 2: مطابقة الأعمدة وفحص التكرار */}
      {step === 2 && parsedFile && (
        <div className="space-y-5">
          {/* اختيار الأعمدة */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-black text-on-surface">
                مطابقة أعمدة الملف
              </h3>
              {extraHeaders.length > 0 && (
                <span className="badge badge-info">
                  سيتم حفظ {extraHeaders.length.toLocaleString('ar-EG')} عمود إضافي تلقائياً
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {(
                [
                  { key: 'phone', label: 'رقم الهاتف', required: true },
                  { key: 'name', label: 'اسم العميل', required: false },
                  { key: 'email', label: 'البريد الإلكتروني', required: false },
                  { key: 'notes', label: 'ملاحظات', required: false },
                ] as const
              ).map((field) => (
                <div key={field.key} className="space-y-1">
                  <label
                    htmlFor={`map-${field.key}`}
                    className="text-xs font-bold text-on-surface-variant block"
                  >
                    {field.label}{' '}
                    {field.required && <span className="text-error">*</span>}
                  </label>
                  <select
                    id={`map-${field.key}`}
                    value={mapping[field.key] || ''}
                    onChange={(e) => updateMappingField(field.key, e.target.value)}
                    className="input-base w-full min-h-[44px]"
                  >
                    <option value="">
                      {field.required ? 'اختر عمود الهاتف...' : 'غير محدد'}
                    </option>
                    {parsedFile.headers.map((header) => (
                      <option key={header} value={header}>
                        {header}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            {extraHeaders.length > 0 && (
              <div className="panel-section px-3.5 py-2.5 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-bold text-on-surface-variant">
                  أعمدة محفوظة كبيانات إضافية:
                </span>
                {extraHeaders.slice(0, 8).map((h) => (
                  <span key={h} className="chip">
                    {h}
                  </span>
                ))}
                {extraHeaders.length > 8 && (
                  <span className="text-on-surface-variant font-bold">
                    +{extraHeaders.length - 8} أخرى
                  </span>
                )}
              </div>
            )}
          </div>

          {/* ملخص فحص الصلاحية والتكرار */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-black text-on-surface">
                  نتائج الفحص والتكرار
                </h3>
                {checkingDuplicates && (
                  <span className="badge badge-info">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>جارٍ الفحص...</span>
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => runDuplicateCheck(analyzedRows.uniqueValidPhones)}
                disabled={checkingDuplicates || !mapping.phone}
                className="btn-tonal min-h-[38px] px-3 text-xs"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${checkingDuplicates ? 'animate-spin' : ''}`}
                />
                <span>إعادة الفحص</span>
              </button>
            </div>

            {duplicateCheckError && (
              <div className="flex items-start gap-2 rounded-xl bg-warning-container text-on-warning-container px-3.5 py-2.5 text-xs font-bold border border-warning/40">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{duplicateCheckError}</span>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              <div className="panel-section p-3">
                <span className="text-[11px] font-bold text-on-surface-variant block">
                  إجمالي الصفوف
                </span>
                <span className="text-lg font-black text-on-surface tabular-nums">
                  {parsedFile.totalRows.toLocaleString('ar-EG')}
                </span>
              </div>
              <div className="panel-section p-3">
                <span className="text-[11px] font-bold text-on-surface-variant block">
                  صالحة وجديدة
                </span>
                <span className="text-lg font-black text-success tabular-nums">
                  {analyzedRows.validCount.toLocaleString('ar-EG')}
                </span>
              </div>
              <div className="panel-section p-3">
                <span className="text-[11px] font-bold text-on-surface-variant block">
                  أرقام غير صالحة
                </span>
                <span className="text-lg font-black text-error tabular-nums">
                  {analyzedRows.invalidCount.toLocaleString('ar-EG')}
                </span>
              </div>
              <div className="panel-section p-3">
                <span className="text-[11px] font-bold text-on-surface-variant block">
                  مكرر داخل الملف
                </span>
                <span className="text-lg font-black text-warning tabular-nums">
                  {analyzedRows.dupFileCount.toLocaleString('ar-EG')}
                </span>
              </div>
              <div className="panel-section p-3">
                <span className="text-[11px] font-bold text-on-surface-variant block">
                  مكرر في النظام
                </span>
                <span className="text-lg font-black text-warning tabular-nums">
                  {analyzedRows.dupDbCount.toLocaleString('ar-EG')}
                </span>
              </div>
            </div>

            {/* خيار تخطي المكررات */}
            <label
              htmlFor="skip-duplicates-switch"
              className="panel-section px-4 py-3 flex items-center justify-between gap-3 cursor-pointer min-h-[52px]"
            >
              <div className="min-w-0">
                <span className="text-xs font-black text-on-surface block">
                  تخطي الأرقام المكررة تلقائياً
                </span>
                <span className="text-[11px] font-semibold text-on-surface-variant block">
                  {skipDuplicates
                    ? `سيتم استيراد ${rowsToImport.length.toLocaleString('ar-EG')} ليد جديد فقط`
                    : `سيتم استيراد جميع الأرقام الصالحة (${rowsToImport.length.toLocaleString('ar-EG')} ليد) بما في ذلك المكررة`}
                </span>
              </div>

              <button
                id="skip-duplicates-switch"
                type="button"
                role="switch"
                aria-checked={skipDuplicates}
                aria-label="تخطي الأرقام المكررة تلقائياً"
                onClick={() => setSkipDuplicates((v) => !v)}
                className="switch-track w-10 h-6 shrink-0 cursor-pointer"
                data-on={skipDuplicates ? 'true' : 'false'}
              >
                <span
                  className={`switch-knob top-1 ${skipDuplicates ? 'right-1' : 'right-5'}`}
                />
              </button>
            </label>
          </div>

          {/* عينة بيانات */}
          <div className="space-y-2">
            <h3 className="text-xs font-black text-on-surface-variant">
              معاينة أول 8 صفوف بعد المطابقة
            </h3>
            <div className="overflow-x-auto rounded-2xl border border-outline-variant">
              <table className="w-full text-right text-xs">
                <thead className="bg-surface-container-low text-on-surface-variant font-black">
                  <tr>
                    <th className="px-3 py-2.5 whitespace-nowrap">#</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">الاسم</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">الهاتف المطبع</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">الحالة</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">البريد</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">ملاحظات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/60 bg-surface-container-lowest">
                  {analyzedRows.items.slice(0, 8).map((item) => (
                    <tr key={item.rowIndex}>
                      <td className="px-3 py-2.5 font-bold text-on-surface-variant tabular-nums">
                        {item.rowIndex}
                      </td>
                      <td className="px-3 py-2.5 font-bold text-on-surface whitespace-nowrap">
                        {item.name}
                      </td>
                      <td
                        dir="ltr"
                        className="px-3 py-2.5 font-bold text-on-surface whitespace-nowrap text-right tabular-nums"
                      >
                        {item.normalizedPhone || item.rawPhone || '-'}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {item.status === 'valid' && (
                          <span className="badge badge-success">صالح</span>
                        )}
                        {item.status === 'invalid' && (
                          <span className="badge badge-error">غير صالح</span>
                        )}
                        {item.status === 'dup_file' && (
                          <span className="badge badge-warning">مكرر بالملف</span>
                        )}
                        {item.status === 'dup_db' && (
                          <span className="badge badge-warning">مكرر بالنظام</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-on-surface-variant max-w-[160px] truncate">
                        {item.email || '-'}
                      </td>
                      <td className="px-3 py-2.5 text-on-surface-variant max-w-[180px] truncate">
                        {item.notes || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-variant">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="btn-tonal min-h-[44px] px-4 text-xs"
            >
              <ArrowRight className="w-4 h-4" />
              <span>رجوع</span>
            </button>

            <button
              type="button"
              onClick={goToStep3}
              disabled={checkingDuplicates || !mapping.phone || rowsToImport.length === 0}
              className="btn-primary min-h-[44px] px-6 text-xs flex-1 sm:flex-none"
            >
              <span>التالي: معاينة التوزيع</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* الخطوة 3: معاينة التوزيع والتأكيد */}
      {step === 3 && parsedFile && sourcePlatform && (
        <div className="space-y-5">
          {/* ملخص الدفعة */}
          <div className="panel-section p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <span className="text-on-surface-variant font-bold block">المصدر</span>
              <span className="font-black text-on-surface block mt-0.5">
                {getLeadPlatformLabel(sourcePlatform, sourceLabel)}
              </span>
            </div>
            <div>
              <span className="text-on-surface-variant font-bold block">اسم الحملة</span>
              <span className="font-black text-on-surface block mt-0.5 break-words">
                {campaignName.trim() || 'بدون اسم حملة'}
              </span>
            </div>
            <div>
              <span className="text-on-surface-variant font-bold block">
                سيتم استيرادها
              </span>
              <span className="font-black text-primary text-base tabular-nums block mt-0.5">
                {rowsToImport.length.toLocaleString('ar-EG')} ليد
              </span>
            </div>
            <div>
              <span className="text-on-surface-variant font-bold block">
                مرفوض / متخطى
              </span>
              <span className="font-black text-on-surface-variant block mt-0.5 tabular-nums">
                {(
                  analyzedRows.invalidCount +
                  (skipDuplicates
                    ? analyzedRows.dupFileCount + analyzedRows.dupDbCount
                    : 0)
                ).toLocaleString('ar-EG')}{' '}
                صف
              </span>
            </div>
          </div>

          {/* تنبيه استبعاد المديرين */}
          {excludedAdminsCount > 0 && (
            <div className="rounded-xl bg-info-container text-on-info-container border border-info/30 px-3.5 py-2.5 flex items-start gap-2 text-xs font-bold">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                تم استبعاد {excludedAdminsCount.toLocaleString('ar-EG')} حساب مدير من
                التوزيع التلقائي — يتم التوزيع العشوائي المتساوي فقط على حسابات الوسطاء
                (user).
              </span>
            </div>
          )}

          {/* قائمة الوسطاء المؤهلين أو حالة عدم وجود وسطاء */}
          {eligibleBrokers.length === 0 ? (
            <div className="panel-section p-5 space-y-4">
              <div className="empty-state py-6">
                <div className="empty-state-icon">
                  <Users className="w-7 h-7" />
                </div>
                <p className="empty-state-title">لا يوجد وسطاء مسجلون للتوزيع</p>
                <p className="empty-state-hint max-w-md mx-auto">
                  أضف حساب وسيط واحد على الأقل لتوزيع الليدز بالتساوي وبشكل عشوائي، أو
                  فعّل خيار الحفظ بدون توزيع الآن لإسنادها لاحقاً.
                </p>
                <div className="pt-4">
                  <Link
                    href="/admin/users"
                    className="btn-primary min-h-[44px] px-5 text-xs"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>إضافة وسطاء الآن</span>
                  </Link>
                </div>
              </div>

              <label className="rounded-xl border border-warning/40 bg-warning-container text-on-warning-container px-4 py-3 flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowUnassigned}
                  onChange={(e) => {
                    setAllowUnassigned(e.target.checked);
                    setError(null);
                  }}
                  className="mt-0.5 w-4 h-4 shrink-0 cursor-pointer"
                />
                <span className="text-xs font-bold leading-relaxed">
                  أوافق على حفظ الليدز ({rowsToImport.length.toLocaleString('ar-EG')} ليد)
                  كـ «غير موزعة» وتوزيعها يدوياً أو تلقائياً لاحقاً.
                </span>
              </label>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-black text-on-surface flex items-center gap-1.5">
                  <Shuffle className="w-4 h-4 text-primary" />
                  <span>معاينة التوزيع المتوازن ({eligibleBrokers.length} وسيط)</span>
                </h3>
                <span className="text-[11px] font-bold text-on-surface-variant">
                  يتم خلط الليدز وترتيب الوسطاء عشوائياً عند الحفظ (فارق ±1 بحد أقصى)
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {balancedPreview.map(({ broker, count }) => (
                  <div
                    key={broker.id}
                    className="panel-section p-3 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="text-xs font-black text-on-surface block truncate">
                        {broker.fullName}
                      </span>
                      <span className="text-[11px] font-semibold text-on-surface-variant block truncate">
                        @{broker.username}
                      </span>
                    </div>
                    <span className="badge badge-accent-teal shrink-0 tabular-nums">
                      ~ {count.toLocaleString('ar-EG')} ليد
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-variant">
            <button
              type="button"
              onClick={() => setStep(2)}
              disabled={importing}
              className="btn-tonal min-h-[44px] px-4 text-xs"
            >
              <ArrowRight className="w-4 h-4" />
              <span>رجوع</span>
            </button>

            <button
              type="button"
              onClick={handleConfirmImport}
              disabled={
                importing ||
                rowsToImport.length === 0 ||
                (eligibleBrokers.length === 0 && !allowUnassigned)
              }
              className="btn-primary min-h-[44px] px-6 text-xs flex-1 sm:flex-none"
            >
              {importing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جارٍ الاستيراد والتوزيع...</span>
                </>
              ) : (
                <>
                  <Shuffle className="w-4 h-4" />
                  <span>
                    تأكيد الاستيراد والتوزيع (
                    {rowsToImport.length.toLocaleString('ar-EG')})
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
