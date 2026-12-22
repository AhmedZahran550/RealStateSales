'use client';

import React from 'react';
import {
  ThumbsUp,
  Camera,
  Music2,
  MousePointerClick,
  PlayCircle,
  MessageCircle,
  Zap,
  Globe,
  Users,
  Megaphone,
  type LucideIcon,
} from 'lucide-react';
import {
  CampaignLeadStatus,
  LEAD_STATUS_CONFIG,
  LeadPlatformKey,
  getLeadPlatformLabel,
} from '@/lib/types';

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

export function LeadStatusBadge({
  status,
  className = '',
}: {
  status: CampaignLeadStatus;
  className?: string;
}) {
  const config = LEAD_STATUS_CONFIG[status] ?? LEAD_STATUS_CONFIG.not_contacted;

  return (
    <span
      className={`badge ${config.badgeClass} whitespace-nowrap leading-snug ${className}`}
    >
      <span
        aria-hidden="true"
        className="w-1.5 h-1.5 rounded-full bg-current shrink-0"
      />
      <span>{config.label}</span>
    </span>
  );
}

export function LeadPlatformChip({
  platform,
  sourceLabel,
  className = '',
}: {
  platform: LeadPlatformKey | string;
  sourceLabel?: string;
  className?: string;
}) {
  const Icon = PLATFORM_ICONS[platform as LeadPlatformKey] ?? Megaphone;
  const label = getLeadPlatformLabel(platform, sourceLabel);

  return (
    <span className={`chip whitespace-nowrap ${className}`}>
      <Icon className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
      <span className="truncate max-w-[160px]">{label}</span>
    </span>
  );
}

export function LeadOriginBadge({
  origin,
  className = '',
}: {
  origin: 'private' | 'company_lead';
  className?: string;
}) {
  if (origin === 'company_lead') {
    return (
      <span className={`badge badge-accent-teal whitespace-nowrap leading-snug ${className}`}>
        ليد الشركة
      </span>
    );
  }

  return (
    <span className={`badge badge-neutral whitespace-nowrap leading-snug ${className}`}>
      خاص
    </span>
  );
}
