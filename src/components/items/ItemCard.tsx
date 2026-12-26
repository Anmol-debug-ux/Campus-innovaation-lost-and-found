import Link from 'next/link';
import { ArrowUpRight, ImageOff, MapPin } from 'lucide-react';
import { Badge } from '@/components/ui';
import type { PublicItemReport } from '@/types';

export function ItemCard({ item }: { item: PublicItemReport }) {
  const thumb = item.photoUrls?.[0]?.url;

  return (
    <Link
      href={`/item/${item.id}`}
      className="group flex min-w-0 max-w-full gap-3 overflow-hidden rounded-[1.5rem] border border-navy/[0.06] bg-white p-3.5 shadow-bento transition duration-200 hover:-translate-y-0.5 hover:border-navy/[0.12] hover:shadow-lift active:scale-[0.99] sm:gap-4 sm:rounded-3xl sm:p-4"
    >
      <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-navy/[0.06] bg-paper sm:h-20 sm:w-20">
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element -- served from cached immutable photo API
          <img
            src={thumb}
            alt={item.photoUrls[0]?.alt || item.name}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
            loading="lazy"
            decoding="async"
          />
        ) : (
          <ImageOff size={20} className="text-slate-400" />
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge text={item.kind} />
            <Badge text={item.category} tone="neutral" />
            {item.status !== 'approved' && <Badge text={item.status} tone="warning" />}
          </div>
          <ArrowUpRight
            size={15}
            className="shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-amber-600"
          />
        </div>
        <h3 className="truncate font-display text-base font-semibold text-navy group-hover:text-amber-600">
          {item.name}
        </h3>
        <p className="line-clamp-2 break-words [overflow-wrap:anywhere] text-xs text-slate-600">
          {item.publicDescription}
        </p>
        <p className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1">
            <MapPin size={11} className="text-amber-500" />
            {item.locationLabel}
          </span>
          <span>·</span>
          <span>{item.eventDate}</span>
        </p>
      </div>
    </Link>
  );
}
