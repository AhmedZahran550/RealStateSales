'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PublicUnit, CompanyPublicSettings } from '@/lib/types';
import {
  firstImageUrl,
  absoluteUnitUrl,
  isRealUnitDirection,
  unitKindTitle,
  roomsLabel,
} from '@/lib/public-utils';
import {
  MapPin,
  Camera,
  Video,
  Maximize2,
  Trees,
  Layers,
  Compass,
  MessageCircle,
  ArrowUpLeft,
  BedDouble,
} from 'lucide-react';

export interface PublicUnitCardProps {
  unit: PublicUnit;
  settings: CompanyPublicSettings;
  companyPhone?: string;
  companyName?: string;
  companyId?: string;
  companySlug?: string;
  siteOrigin?: string;
  onView?: (unit: PublicUnit) => void;
}

export default function PublicUnitCard({
  unit,
  settings,
  companyPhone,
  companyName,
  companyId,
  companySlug,
  siteOrigin,
  onView,
}: PublicUnitCardProps) {
  const router = useRouter();
  const primaryImage = firstImageUrl(unit.media);
  const imagesCount = unit.media.filter((m) => m.kind === 'image').length;
  const hasVideo = unit.media.some((m) => m.kind === 'video');

  const companyIdentifier = companySlug || companyId;
  const unitHref = companyIdentifier
    ? `/c/${companyIdentifier}/u/${unit.id}`
    : `/u/${unit.id}`;

  // تجهيز رابط واتساب المخصص لهذه الوحدة
  const waUrl = React.useMemo(() => {
    if (!companyPhone) return '';
    let clean = companyPhone.replace(/[^0-9]/g, '');
    if (clean.startsWith('01')) {
      clean = '2' + clean;
    }
    const unitTitle = unitKindTitle(unit.unitKind);
    const zoneStr = unit.zoneName ? ` في ${unit.zoneName}` : '';
    const plotStr = unit.plotNo ? ` (قطعة ${unit.plotNo})` : '';
    const unitUrl = absoluteUnitUrl(companyIdentifier, unit.id, siteOrigin);
    const message = `مرحباً${companyName ? ` ${companyName}` : ''}، أود الاستفسار عن ${unitTitle}${zoneStr}${plotStr} المعروضة في صفحتكم.\nرابط الوحدة: ${unitUrl}`;
    return `https://wa.me/${clean}?text=${encodeURIComponent(message)}`;
  }, [companyPhone, companyName, unit, companyIdentifier, siteOrigin]);

  // وصف الدور بلغة العميل — بيتخفي لو الشركة مخفية خانة الدور
  const floorLabel =
    settings.showFloor && unit.floor !== undefined && unit.floor !== null
      ? unit.floor === 0
        ? 'أرضي'
        : `دور ${unit.floor}`
      : null;

  // المساحة والدور بيتكتبوا في بطاقة المواصفات الكبيرة لما الوحدة ملهاش صورة،
  // فبنشيل الشريطين المكررين من تحت في الحالة دي بس. كارت بصورة زي ما هو.
  const hasPhoto = Boolean(primaryImage);
  const showAreaChip = settings.showArea && hasPhoto;
  const showFloorChip =
    settings.showFloor && unit.floor !== undefined && unit.floor !== null && hasPhoto;
  // عدد الغرف يظهر فقط لو مسجل فعلاً في الوحدة (null = مش مسجل، مش صفر)
  const roomsText = roomsLabel(unit.rooms);
  const hasSpecChips =
    showAreaChip ||
    showFloorChip ||
    isRealUnitDirection(unit.side) ||
    (settings.showGarden && Boolean(unit.gardenArea)) ||
    (hasPhoto && Boolean(roomsText));

  const handleCardClick = () => {
    if (onView) {
      onView(unit);
    } else {
      router.push(unitHref);
    }
  };

  return (
    <div
      onClick={handleCardClick}
      className="card card-bordered rounded-3xl overflow-hidden shadow-xs hover:shadow-xl hover:border-primary transition-all duration-300 flex flex-col cursor-pointer group bg-surface-container-lowest"
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && handleCardClick()}
    >
      {/* قسم الوسائط والحالات */}
      <Link
        href={unitHref}
        className="relative aspect-[16/10] w-full overflow-hidden bg-black block"
        onClick={(e) => e.stopPropagation()}
      >
        {primaryImage ? (
          <img
            src={primaryImage}
            alt={unitKindTitle(unit.unitKind)}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
            loading="lazy"
          />
        ) : (
          // بطاقة مواصفات مقصودة للوحدات اللي لسه من غير صور — بدل المربع الأخضر الفاضي
          <div className="w-full h-full hero-gradient relative overflow-hidden">
            {/* خطوط مخطط خفيفة تدّي إحساس الرسم الهندسي بدل الفراغ */}
            <div aria-hidden className="absolute inset-0 pointer-events-none">
              <div className="absolute -top-10 -left-8 w-32 h-28 rounded-[1.75rem] border border-white/10" />
              <div className="absolute top-12 -left-3 w-24 h-20 rounded-2xl border border-white/10" />
              <div className="absolute -bottom-12 -right-6 w-36 h-32 rounded-[2rem] border border-white/10" />
            </div>

            <div className="relative h-full w-full flex flex-col items-center justify-center gap-1 px-4 pt-9 pb-11 text-center">
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white/15 border border-white/20 text-white">
                مواصفات الوحدة
              </span>
              {settings.showArea && (
                <div className="flex items-baseline gap-1 text-white leading-none">
                  <span className="text-[26px] sm:text-3xl font-black">{unit.area}</span>
                  <span className="text-[11px] font-bold text-white/80">م²</span>
                </div>
              )}
              <div className="text-[11px] font-bold text-white/85 leading-snug">
                {[
                  unitKindTitle(unit.unitKind),
                  floorLabel,
                  unit.plotNo ? `قطعة ${unit.plotNo}` : null,
                ]
                  .filter(Boolean)
                  .join(' • ')}
              </div>
              {roomsText && (
                <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-white/15 border border-white/20 text-white">
                  <BedDouble className="w-3 h-3" />
                  {roomsText}
                </span>
              )}
            </div>
          </div>
        )}

        {/* تدرج التباين الداكن المضمون */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent pointer-events-none" />

        {/* شارة المنطقة والقطعة أعلى اليمين مع حماية العرض لمنع التصادم في الشاشات الصغيرة */}
        <div className="absolute top-2.5 right-2.5 sm:top-3 sm:right-3 flex items-center gap-1.5 max-w-[58%]">
          {unit.zoneName && (
            <div className="flex items-center gap-1 bg-black/80 backdrop-blur-md text-white text-[11px] sm:text-xs font-bold px-2.5 py-1 rounded-xl shadow-md border border-white/10 min-w-0">
              <MapPin className="w-3.5 h-3.5 text-primary-fixed shrink-0" />
              <span className="truncate">{unit.zoneName}</span>
            </div>
          )}
          {unit.plotNo && (
            <span className="bg-black/70 backdrop-blur-md text-white text-[10px] sm:text-[11px] font-bold px-2 py-1 rounded-xl shadow-md border border-white/10 shrink-0">
              قطعة {unit.plotNo}
            </span>
          )}
        </div>

        {/* شارات الوسائط أعلى اليسار (الصور والفيديو) */}
        <div className="absolute top-2.5 left-2.5 sm:top-3 sm:left-3 flex items-center gap-1.5 shrink-0">
          {hasVideo && (
            <span className="flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-xl bg-black/80 text-primary-fixed backdrop-blur-md border border-white/10 shadow-sm">
              <Video className="w-3 h-3" />
              <span className="hidden xs:inline">فيديو</span>
            </span>
          )}
          {imagesCount > 1 && (
            <span className="flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-xl bg-black/80 text-white backdrop-blur-md border border-white/10 shadow-sm">
              <Camera className="w-3 h-3 text-primary-fixed" />
              <span>{imagesCount}</span>
            </span>
          )}
        </div>

        {/* السعر وحالة التفاوض أسفل الصورة */}
        {settings.showPrice && (
          <div className="absolute bottom-2.5 right-2.5 left-2.5 sm:bottom-3 sm:right-3 sm:left-3 flex items-end justify-between flex-wrap gap-1.5">
            <div className="price-pill shrink-0">
              <span className="text-base sm:text-lg font-black text-primary">
                {unit.price.toLocaleString('ar-EG')}
              </span>
              <span className="text-[10px] sm:text-[11px] font-bold text-on-surface-variant">ج.م</span>
            </div>
            {unit.negotiable && (
              <span className="text-[10px] font-bold px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg bg-success text-on-success shadow-sm">
                قابل للتفاوض
              </span>
            )}
          </div>
        )}
      </Link>

      {/* المحتوى والتفاصيل المعمارية */}
      <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between space-y-4 min-w-0">
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-2 min-w-0">
            <Link
              href={unitHref}
              onClick={(e) => e.stopPropagation()}
              className="hover:underline min-w-0 flex-1"
            >
              <h4 className="font-black text-sm sm:text-base text-on-surface line-clamp-1 group-hover:text-primary transition-colors min-w-0 break-words">
                {unitKindTitle(unit.unitKind)}
              </h4>
            </Link>
            <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-md bg-primary-container text-on-primary-container">
              متاح للتعاقد
            </span>
          </div>

          {/* شريط المواصفات السريعة بالبطاقة */}
          {hasSpecChips && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-3 pt-3 border-t border-outline-variant/60">
            {showAreaChip && (
              <div className="flex items-center gap-1.5 text-xs text-on-surface font-semibold bg-surface-container-low px-2.5 py-1.5 rounded-xl min-w-0">
                <Maximize2 className="w-3.5 h-3.5 text-primary shrink-0" />
                <span className="truncate">{unit.area} م²</span>
              </div>
            )}
            {showFloorChip && (
              <div className="flex items-center gap-1.5 text-xs text-on-surface font-semibold bg-surface-container-low px-2.5 py-1.5 rounded-xl min-w-0">
                <Layers className="w-3.5 h-3.5 text-primary shrink-0" />
                <span className="truncate">{unit.floor === 0 ? 'أرضي' : `دور ${unit.floor}`}</span>
              </div>
            )}
            {isRealUnitDirection(unit.side) && (
              <div className="flex items-center gap-1.5 text-xs text-on-surface font-semibold bg-surface-container-low px-2.5 py-1.5 rounded-xl min-w-0">
                <Compass className="w-3.5 h-3.5 text-primary shrink-0" />
                <span className="truncate">{unit.side}</span>
              </div>
            )}
            {settings.showGarden && Boolean(unit.gardenArea) && (
              <div className="flex items-center gap-1.5 text-xs text-on-surface font-semibold bg-surface-container-low px-2.5 py-1.5 rounded-xl col-span-2 sm:col-span-1 min-w-0">
                <Trees className="w-3.5 h-3.5 text-primary shrink-0" />
                <span className="truncate">حديقة {unit.gardenArea} م²</span>
              </div>
            )}
            {hasPhoto && roomsText && (
              <div className="flex items-center gap-1.5 text-xs text-on-surface font-semibold bg-surface-container-low px-2.5 py-1.5 rounded-xl min-w-0">
                <BedDouble className="w-3.5 h-3.5 text-primary shrink-0" />
                <span className="truncate">{roomsText}</span>
              </div>
            )}
          </div>
          )}

          {/* المميزات المعمارية */}
          {settings.showFeatures && unit.features && unit.features.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-3">
              {unit.features.slice(0, 3).map((f, i) => (
                <span key={i} className="chip text-[10px] sm:text-[11px] py-0.5 px-2">
                  ✓ {f}
                </span>
              ))}
              {unit.features.length > 3 && (
                <span className="chip text-[10px] sm:text-[11px] py-0.5 px-2 text-primary font-bold">
                  +{unit.features.length - 3} مميزات إضافية
                </span>
              )}
            </div>
          )}
        </div>

        {/* أزرار الإجراء السريع بمقاسات لمس مريحة لا تقل عن 44px */}
        <div className="flex items-center gap-2 pt-2">
          <Link
            href={unitHref}
            onClick={(e) => e.stopPropagation()}
            className="btn-primary flex-1 min-h-[44px] py-2.5 text-xs sm:text-sm font-bold shadow-xs hover:shadow-md transition-all flex items-center justify-center gap-1.5"
          >
            <span>عرض التفاصيل الكاملة والحجز</span>
            <ArrowUpLeft className="w-4 h-4 shrink-0" />
          </Link>

          {waUrl && (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="min-h-[44px] min-w-[44px] p-2.5 rounded-2xl bg-success-container hover:bg-success text-on-success-container hover:text-on-success transition-all duration-200 border border-success/30 flex items-center justify-center shrink-0 shadow-xs"
              title="استفسار مباشر عبر واتساب"
              aria-label="استفسار مباشر عبر واتساب"
            >
              <MessageCircle className="w-4 h-4" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
