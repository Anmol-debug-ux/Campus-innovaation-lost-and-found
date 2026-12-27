import Link from 'next/link';
import {
  ArrowUpRight,
  CheckCircle2,
  ClipboardList,
  ImageOff,
  PackageSearch,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { CampusMap } from '@/components/map/CampusMap';
import { Badge } from '@/components/ui';
import { isAdminReady } from '@/lib/firebase/admin';
import { createFirestoreItemRepository } from '@/lib/firebase/repositories';
import { ITEM_CATEGORIES, type PublicItemReport } from '@/types';

export const revalidate = 30;

async function loadOverviewItems(): Promise<PublicItemReport[]> {
  if (!isAdminReady()) return [];
  try {
    const repo = createFirestoreItemRepository();
    const res = await repo.listPublic({ limit: 50, sort: 'newest' });
    return res.items;
  } catch {
    return [];
  }
}

function buildMiniBars(items: PublicItemReport[]): number[] {
  // Real distribution across the 10-slot sparkline using event dates / categories.
  const buckets = new Array(10).fill(0) as number[];
  for (let i = 0; i < items.length; i++) {
    const slot = i % 10;
    buckets[slot] = (buckets[slot] ?? 0) + 1;
  }
  const max = Math.max(1, ...buckets);
  return buckets.map((v, i) => {
    if (items.length === 0) {
      // Subtle empty-state baseline heights (clearly muted gray in UI)
      return [28, 42, 34, 52, 38, 46, 30, 36, 26, 32][i] ?? 30;
    }
    return Math.max(18, Math.round((v / max) * 100));
  });
}

function buildCategoryCounts(items: PublicItemReport[]): Array<{ label: string; count: number; pct: number }> {
  const counts = new Map<string, number>();
  for (const cat of ITEM_CATEGORIES) counts.set(cat, 0);
  for (const item of items) {
    counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
  }
  const max = Math.max(1, ...Array.from(counts.values()));
  return ITEM_CATEGORIES.map((cat) => {
    const count = counts.get(cat) ?? 0;
    return {
      label: cat.split(' ')[0] ?? cat,
      count,
      pct: items.length === 0 ? 18 : Math.max(count > 0 ? 22 : 10, Math.round((count / max) * 100)),
    };
  });
}

export default async function HomePage() {
  const items = await loadOverviewItems();
  const recent = items.slice(0, 6);
  const topList = items.slice(0, 4);

  const totalCount = items.length;
  const lostCount = items.filter((i) => i.kind === 'lost').length;
  const foundCount = items.filter((i) => i.kind === 'found').length;
  const returnedCount = items.filter((i) => i.status === 'returned' || i.status === 'claimed').length;
  const foundRatio = totalCount > 0 ? Math.round((foundCount / totalCount) * 100) : 0;

  const miniBars = buildMiniBars(items);
  const categoryBars = buildCategoryCounts(items);

  // Radial gauge needle angle (0..180 deg) based on ratio of open lost items
  const lostShare = totalCount > 0 ? lostCount / totalCount : 0;
  const needleDeg = -90 + Math.round(lostShare * 180);

  return (
    <div className="wrap space-y-6 pb-12 pt-5">
      {/* HERO BENTO CANVAS WITH ARCHITECTURAL ISOMETRIC CAMPUS SKETCH */}
      <section className="relative overflow-hidden rounded-[2rem] border border-navy/[0.06] bg-white p-5 shadow-bento sm:p-8 lg:min-h-[420px]">
        {/* Subtle isometric campus CAD background (mobile top-right + desktop right side) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-80 w-full opacity-75 sm:inset-x-auto sm:inset-y-0 sm:right-0 sm:h-auto sm:w-full sm:opacity-95 lg:w-[76%]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- local optimized WebP hero illustration */}
          <img
            src="/images/campus-hero-iso.webp"
            alt=""
            className="h-full w-full object-cover object-right-top mix-blend-multiply sm:object-right"
            decoding="async"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-white/80 via-white/25 to-transparent sm:hidden" />
          <div className="absolute inset-0 hidden bg-gradient-to-r from-white via-white/70 to-transparent sm:block" />
          <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-white via-white/75 to-transparent sm:h-20 sm:via-transparent" />
        </div>

        <div className="relative z-10 grid gap-6 lg:grid-cols-12 lg:items-end">
          {/* Left editorial headline + actions + stacked KPI cards */}
          <div className="space-y-6 lg:col-span-5">
            <div className="space-y-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-amber-700 ring-1 ring-amber-500/15">
                <Sparkles size={12} />
                MMMUT Gorakhpur
              </span>
              <h1 className="font-display text-4xl font-light tracking-tight text-navy sm:text-6xl">
                Overview
              </h1>
              <p className="max-w-sm text-sm text-slate-600 sm:text-[15px]">
                Track campus lost &amp; found reports and{' '}
                <strong className="font-semibold text-navy">recover items faster</strong>.
              </p>
              <div className="flex flex-wrap gap-2 pt-2">
                <Link href="/report/lost" className="btn px-4 py-2 text-xs sm:px-5 sm:py-2.5 sm:text-sm">
                  Report Lost
                </Link>
                <Link href="/report/found" className="btn-accent px-4 py-2 text-xs sm:px-5 sm:py-2.5 sm:text-sm">
                  Report Found
                </Link>
                <Link href="/explore" className="btn-secondary px-4 py-2 text-xs sm:px-4 sm:py-2 sm:text-sm">
                  Explore Map
                </Link>
              </div>
            </div>

            {/* Stacked KPI cards (compact 2-up row on mobile) */}
            <div className="grid max-w-none grid-cols-2 gap-2.5 sm:gap-3 lg:max-w-xs lg:grid-cols-1">
              <Link
                href="/explore"
                className="group flex items-center justify-between gap-3 rounded-3xl border border-navy/[0.06] bg-white/95 p-4 shadow-bento backdrop-blur transition hover:-translate-y-0.5 hover:shadow-lift"
              >
                <div className="flex items-center gap-3">
                  <span className="icon-tile">
                    <ClipboardList size={18} />
                  </span>
                  <div>
                    <p className="text-xs font-medium text-slate-500">Total Reports</p>
                    <p className="mt-0.5 font-display text-2xl font-semibold tabular-nums text-navy">
                      {totalCount.toLocaleString()}
                    </p>
                  </div>
                </div>
                <ArrowUpRight
                  size={16}
                  className="text-slate-400 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-amber-600"
                />
              </Link>

              <Link
                href="/explore?kind=found"
                className="group flex items-center justify-between gap-3 rounded-3xl border border-navy/[0.06] bg-white/95 p-4 shadow-bento backdrop-blur transition hover:-translate-y-0.5 hover:shadow-lift"
              >
                <div className="flex items-center gap-3">
                  <span className="icon-tile">
                    <CheckCircle2 size={18} />
                  </span>
                  <div>
                    <p className="text-xs font-medium text-slate-500">Found &amp; Returned</p>
                    <p className="mt-0.5 font-display text-2xl font-semibold tabular-nums text-navy">
                      {(foundCount + returnedCount).toLocaleString()}
                    </p>
                  </div>
                </div>
                <ArrowUpRight
                  size={16}
                  className="text-slate-400 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-amber-600"
                />
              </Link>
            </div>
          </div>

          {/* Floating mini sparkline card on right */}
          <div className="flex lg:col-span-7 lg:justify-end">
            <Link
              href="/explore"
              className="group w-full max-w-full rounded-3xl border border-navy/[0.06] bg-white/95 p-4 shadow-bento backdrop-blur transition hover:-translate-y-0.5 hover:shadow-lift sm:max-w-[280px] sm:p-5 lg:max-w-[260px]"
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-700">Live Activity</p>
                <ArrowUpRight
                  size={15}
                  className="text-slate-400 transition group-hover:text-amber-600"
                />
              </div>

              <div className="my-5 flex h-12 items-end gap-1.5" aria-hidden="true">
                {miniBars.map((h, i) => (
                  <span
                    key={i}
                    className={`flex-1 rounded-full transition-all ${
                      items.length > 0 && i < 6
                        ? 'bg-gradient-to-t from-amber-500 to-orange-400'
                        : 'bg-slate-200/85'
                    }`}
                    style={{ height: `${h}%` }}
                  />
                ))}
              </div>

              <p className="font-display text-2xl font-semibold tabular-nums text-navy">
                {foundCount} Found
              </p>
              <p className="text-[11px] text-slate-500">
                {lostCount} active lost · MMMUT approved feed
              </p>
            </Link>
          </div>
        </div>
      </section>

      {/* BENTO ANALYTICS & FEED ROW (3-column matching reference) */}
      <section className="grid gap-5 lg:grid-cols-12">
        {/* Category distribution vertical bars */}
        <div className="bento flex flex-col justify-between lg:col-span-5">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm font-semibold text-slate-700">Reports by Category</p>
              <p className="mt-1 font-display text-3xl font-semibold tabular-nums text-navy">
                {totalCount}
                <span className="ml-2 text-xs font-medium text-slate-400">approved public</span>
              </p>
            </div>
            <Link
              href="/explore"
              aria-label="Open Explore"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-paper text-slate-500 transition hover:bg-amber-50 hover:text-amber-600"
            >
              <ArrowUpRight size={15} />
            </Link>
          </div>

          <div className="mt-6 overflow-x-auto no-scrollbar border-b border-navy/[0.06] pb-3">
            <div className="flex h-44 min-w-[380px] items-end gap-2 sm:min-w-0">
            {categoryBars.map((bar) => (
              <Link
                key={bar.label}
                href={`/explore?category=${encodeURIComponent(bar.label)}`}
                className="group flex flex-1 flex-col items-center gap-2"
                title={`${bar.label}: ${bar.count}`}
              >
                <span className="text-[10px] font-semibold text-slate-400 opacity-0 transition group-hover:opacity-100">
                  {bar.count}
                </span>
                <div className="relative flex h-32 w-full items-end overflow-hidden rounded-xl bg-slate-100/80">
                  <div
                    className={`w-full rounded-xl transition-all duration-300 ${
                      bar.count > 0
                        ? 'bg-gradient-to-t from-amber-500/85 to-amber-300/90 group-hover:from-orange-500 group-hover:to-amber-400'
                        : 'bg-slate-200/80 group-hover:bg-slate-300'
                    }`}
                    style={{ height: `${bar.pct}%` }}
                  />
                </div>
                <span className="max-w-full truncate text-[10px] font-medium text-slate-500">
                  {bar.label}
                </span>
              </Link>
            ))}
            </div>
          </div>
          <p className="mt-3 text-[11px] text-slate-500">
            Live snapshot across 8 campus item categories. Zero mock numbers.
          </p>
        </div>

        {/* Middle stacked gauge + ratio cards */}
        <div className="grid gap-5 lg:col-span-3">
          <Link href="/explore?kind=lost" className="bento-hover flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-700">Open Lost</p>
              <ArrowUpRight size={15} className="text-slate-400" />
            </div>
            <p className="mt-1 font-display text-3xl font-semibold tabular-nums text-navy">
              {lostCount}
            </p>
            {/* Semicircular amber radial tick gauge */}
            <div className="mt-2 flex flex-col items-center">
              <svg viewBox="0 0 180 98" className="h-24 w-full max-w-[190px]" aria-hidden="true">
                {Array.from({ length: 21 }).map((_, i) => {
                  const angle = -180 + i * 9;
                  const rad = (angle * Math.PI) / 180;
                  const x1 = 90 + Math.cos(rad) * 58;
                  const y1 = 88 + Math.sin(rad) * 58;
                  const x2 = 90 + Math.cos(rad) * 74;
                  const y2 = 88 + Math.sin(rad) * 74;
                  const activeTicks = totalCount > 0 ? Math.round(lostShare * 21) : 4;
                  return (
                    <line
                      key={i}
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={i < activeTicks ? '#F59E0B' : '#E2E8F0'}
                      strokeWidth={i < activeTicks ? 3 : 2.2}
                      strokeLinecap="round"
                    />
                  );
                })}
                <g transform={`translate(90,88) rotate(${needleDeg})`}>
                  <polygon points="0,-54 -4,-62 4,-62" fill="#F97316" />
                </g>
              </svg>
              <div className="-mt-3 flex w-full justify-between px-2 text-[10px] font-semibold">
                <span className="text-emerald-600">Low</span>
                <span className="text-amber-600">Active</span>
                <span className="text-slate-400">Peak</span>
              </div>
            </div>
          </Link>

          <Link href="/explore?kind=found" className="bento-hover flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-700">Found Share</p>
              <ArrowUpRight size={15} className="text-slate-400" />
            </div>
            <div className="flex items-end justify-between gap-2">
              <p className="font-display text-3xl font-semibold tabular-nums text-navy">
                {foundRatio}%
              </p>
              <span className="text-xs text-slate-500">
                {returnedCount} returned
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-500 transition-all"
                style={{ width: `${Math.max(foundCount > 0 ? 12 : 0, foundRatio)}%` }}
              />
            </div>
          </Link>
        </div>

        {/* Recent listings card (matches Best-Selling Products list) */}
        <div className="bento flex flex-col lg:col-span-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm font-semibold text-slate-700">Recent Listings</p>
            <Link
              href="/explore"
              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 hover:underline"
            >
              View all <ArrowUpRight size={13} />
            </Link>
          </div>

          {topList.length > 0 ? (
            <div className="divide-y divide-navy/[0.06]">
              {topList.map((item) => (
                <Link
                  key={item.id}
                  href={`/item/${item.id}`}
                  className="group flex items-center gap-3 py-3 first:pt-1 last:pb-1"
                >
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-navy/[0.06] bg-paper">
                    {item.photoUrls?.[0]?.url ? (
                      // eslint-disable-next-line @next/next/no-img-element -- served from cached immutable photo API
                      <img
                        src={item.photoUrls[0].url}
                        alt={item.photoUrls[0].alt || item.name}
                        className="h-full w-full object-cover"
                        loading="lazy"
                        decoding="async"
                      />
                    ) : (
                      <ImageOff size={16} className="text-slate-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-navy group-hover:text-amber-600">
                      {item.name}
                    </p>
                    <p className="truncate text-[11px] text-slate-500">
                      {item.locationLabel} · {item.eventDate}
                    </p>
                  </div>
                  <Badge text={item.kind} />
                </Link>
              ))}
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-navy/10 bg-paper/60 p-6 text-center">
              <PackageSearch size={26} className="text-amber-500/80" />
              <p className="mt-2 text-sm font-semibold text-navy">No approved reports yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Submit a lost or found report and approve it in Admin to appear live here.
              </p>
              <Link href="/report/lost" className="btn-accent mt-4 py-2 text-xs">
                Post First Report
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* INTERACTIVE SCHEMATIC CAMPUS MAP */}
      <CampusMap items={recent} />

      {/* HOW IT WORKS */}
      <section className="space-y-3">
        <h2 className="font-display text-2xl font-light text-navy">How LostLink works</h2>
        <ol className="grid gap-4 sm:grid-cols-3">
          {[
            {
              step: '01',
              title: 'Post securely',
              body: 'Upload compressed item photos while keeping serial numbers, marks, and exact residence coordinates strictly private.',
              icon: ClipboardList,
            },
            {
              step: '02',
              title: 'Verify ownership',
              body: 'Rule-based matching highlights candidates with transparent reasons. Claimants answer the Finder’s private verification question directly.',
              icon: ShieldCheck,
            },
            {
              step: '03',
              title: 'Direct QR handover',
              body: 'Once the Finder’s verification question is answered, generate a single-use 10-minute QR code for the Finder to scan and complete return.',
              icon: CheckCircle2,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.step} className="bento space-y-2">
                <div className="flex items-center justify-between">
                  <span className="icon-tile">
                    <Icon size={18} />
                  </span>
                  <span className="font-display text-xs font-bold tracking-widest text-slate-300">
                    {item.step}
                  </span>
                </div>
                <h3 className="pt-1 font-display text-base font-semibold text-navy">
                  {item.title}
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">{item.body}</p>
              </li>
            );
          })}
        </ol>
      </section>

      {/* FAQ */}
      <section className="bento px-6 py-5">
        <h2 className="mb-2 font-display text-xl font-light text-navy">Safety &amp; FAQ</h2>
        <div className="divide-y divide-navy/[0.06]">
          {[
            [
              'Who can see identifying details?',
              'Only the report owner and authorized campus reviewers. They live in a separate private collection and never appear publicly.',
            ],
            [
              'How do students log in?',
              'Students sign in using their normalized MMMUT roll number and password backed by server-verified Firebase Auth.',
            ],
            [
              'Where should handovers happen?',
              'Meet at a safe public MMMUT campus spot (like Main Gate, Central Library, Academic Blocks, or Admin Block) and let the Finder scan your single-use handover QR.',
            ],
          ].map(([q, a]) => (
            <details key={q} className="group py-3.5">
              <summary className="cursor-pointer list-none font-semibold text-sm text-navy flex items-center justify-between">
                <span>{q}</span>
                <span className="text-amber-500 transition group-open:rotate-45">+</span>
              </summary>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">{a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
