import Link from 'next/link';
import type { PublicItemReport } from '@/types';
import { formatStatusLabel } from '@/lib/workflows/status';

interface ItemCardProps {
  item: PublicItemReport;
}

/**
 * Luggage-tag styled item card preserving LostLink's Navy/Paper/Cyan/Blue tokens.
 * Displays strictly public fields from `PublicItemReport`.
 */
export function ItemCard({ item }: ItemCardProps) {
  const isLost = item.kind === 'lost';
  const primaryPhoto = item.photoUrls[0];

  return (
    <Link
      href={`/item/${encodeURIComponent(item.id)}`}
      className="group relative flex flex-col justify-between overflow-hidden rounded-r-xl rounded-l-[2rem] border border-[#0B1730]/15 bg-[#F7F5EF] p-5 pl-8 shadow-sm transition hover:border-[#2457D6] hover:shadow-md focus:outline-none focus:ring-2 focus:ring-[#35C3E8]"
    >
      {/* Punched luggage-tag eyelet */}
      <span
        aria-hidden="true"
        className="absolute left-3 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border border-[#0B1730]/25 bg-white"
      />

      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
                isLost ? 'bg-rose-100 text-rose-800' : 'bg-[#35C3E8]/25 text-[#0B1730]'
              }`}
            >
              {isLost ? 'Lost' : 'Found'}
            </span>
            <span className="rounded-full border border-[#0B1730]/15 bg-white px-2 py-0.5 text-[11px] font-medium text-[#0B1730]">
              {item.category}
            </span>
            {item.isHighValue && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                High value
              </span>
            )}
          </div>
          <span className="text-[11px] font-medium text-[#0B1730]/60">
            {formatStatusLabel(item.status)}
          </span>
        </div>

        <div className="flex gap-3">
          {primaryPhoto && (
            <img
              src={primaryPhoto.url}
              alt={primaryPhoto.alt}
              className="h-16 w-16 shrink-0 rounded-lg border border-[#0B1730]/10 object-cover"
            />
          )}
          <div className="min-w-0">
            <h3 className="truncate text-base font-semibold text-[#0B1730] group-hover:text-[#2457D6]">
              {item.name}
            </h3>
            <p className="mt-1 line-clamp-2 text-xs leading-5 text-[#0B1730]/75">
              {item.publicDescription}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#0B1730]/10 pt-3 text-xs text-[#0B1730]/70">
        <span className="truncate font-medium">{item.locationLabel}</span>
        <span className="shrink-0 font-mono text-[11px]">
          {item.eventDate}
          {item.approxTimeSlot !== 'unknown' ? ` · ${item.approxTimeSlot}` : ''}
        </span>
      </div>
    </Link>
  );
}
