import type { Metadata } from 'next';
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { getPublicPageData, firstImageUrl } from '@/lib/server/public-data';
import { absoluteMediaUrl, siteOrigin } from '@/lib/public-utils';
import PublicClient from '@/components/public/PublicClient';
import PublicUnavailable from '@/components/public/PublicUnavailable';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const result = await getPublicPageData(slug);
  const company = result.data?.company ?? result.company;
  const name = company?.name ?? (company as { commercialName?: string } | undefined)?.commercialName;
  const units = result.data?.units ?? [];
  const count = units.length;
  const firstPhoto = units.map((u) => firstImageUrl(u.media)).find((url) => Boolean(url));
  const coverImage = absoluteMediaUrl(
    firstPhoto || (company as { logoUrl?: string } | undefined)?.logoUrl,
    siteOrigin()
  );

  const title = name
    ? `${name} | ${count > 0 ? `${count} وحدة سكنية متاحة` : 'الوحدات المتاحة للعرض'}`
    : 'الصفحة غير متاحة';
  const description = name
    ? `استعرض ${count > 0 ? `${count} وحدة سكنية متاحة` : 'الوحدات المتاحة'} من ${name} مع المساحات والأسعار وصور المعاينة، واحجز موعد زيارة.`
    : undefined;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: 'website',
      siteName: name,
      images: coverImage
        ? [{ url: coverImage, width: 1200, height: 630, alt: name || 'الوحدات المتاحة' }]
        : undefined,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: coverImage ? [coverImage] : undefined,
    },
  };
}

export default async function PublicCompanySlugPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-surface">
          <p className="text-sm font-bold text-on-surface-variant animate-pulse">
            جاري تحميل صفحة الشركة...
          </p>
        </div>
      }
    >
      <PublicSlugPageContent slug={slug} />
    </Suspense>
  );
}

async function PublicSlugPageContent({ slug }: { slug: string }) {
  const result = await getPublicPageData(slug);

  if (!result.data) {
    if (result.reason === 'disabled') {
      return <PublicUnavailable company={result.company} />;
    }
    notFound();
  }

  return <PublicClient data={result.data} siteOrigin={siteOrigin()} />;
}

