import Link from 'next/link';
import { Badge } from '@/components/ui';
import type { PublicItemReport } from '@/types';

export function ItemCard({ item }: { item: PublicItemReport }) {
  return (
    <Link href={`/item/${item.id}`} className="tag hover:border-blue">
      <div className="flex flex-wrap items-center gap-2">
        <Badge text={item.kind} />
        <Badge text={item.category} tone="neutral" />
        {item.status !== 'approved' && <Badge text={item.status} tone="warning" />}
      </div>
      <h3 className="mt-2 text-lg font-semibold text-navy">{item.name}</h3>
      <p className="mt-1 line-clamp-2 text-sm text-navy/75">{item.publicDescription}</p>
      <p className="mt-2 text-xs text-navy/60">
        {item.locationLabel} · {item.eventDate}
      </p>
    </Link>
  );
}
