'use client';

import { useState } from 'react';
import { BellRing, BarChart3, Clock, MapPin, TrendingUp } from 'lucide-react';
import { CampusMap } from '@/components/map/CampusMap';
import { Badge } from '@/components/ui';
import type { CampusAnalyticsSummary } from '@/server/analytics/campusHotspots';
import type { PublicItemReport } from '@/types';

export interface AnalyticsApiData extends CampusAnalyticsSummary {
  sampleItems?: PublicItemReport[];
}

export function AdminAnalyticsPanel({
  analytics,
  onRunReminders,
  remindersBusy,
}: {
  analytics: AnalyticsApiData | null;
  onRunReminders: () => void;
  remindersBusy: boolean;
}) {
  const [mapFilter, setMapFilter] = useState<'all' | 'lost' | 'found'>('all');

  if (!analytics) {
    return <p className="bento text-sm text-slate-500">Loading live campus analytics…</p>;
  }

  const mapItems = (analytics.sampleItems ?? []).filter((item) => {
    if (item.status === 'rejected' || item.status === 'archived') return false;
    if (mapFilter === 'all') return true;
    return item.kind === mapFilter;
  });

  return (
    <div className="space-y-5">
      <div className="bento flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-700">
            <BarChart3 size={12} /> Live Firestore Data — Zero Fabricated Stats
          </span>
          <h2 className="mt-2 font-display text-xl font-semibold text-navy">
            Campus Hotspot Intelligence &amp; Recovery Metrics
          </h2>
          <p className="text-xs text-slate-500">
            Aggregated across real MMMUT Gorakhpur reports in Firestore.
          </p>
        </div>
        <button
          type="button"
          disabled={remindersBusy}
          onClick={onRunReminders}
          className="btn-accent text-xs"
        >
          <BellRing size={14} />
          {remindersBusy ? 'Checking…' : 'Run Reminder Check'}
        </button>
      </div>

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="bento">
          <p className="text-[11px] font-medium text-slate-500">Total Lost</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-rose-600">
            {analytics.totalLost}
          </p>
        </div>
        <div className="bento">
          <p className="text-[11px] font-medium text-slate-500">Total Found</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-emerald-600">
            {analytics.totalFound}
          </p>
        </div>
        <div className="bento">
          <p className="text-[11px] font-medium text-slate-500">Returned</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-navy">
            {analytics.totalReturned}
          </p>
        </div>
        <div className="bento">
          <p className="text-[11px] font-medium text-slate-500">Unresolved</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-amber-600">
            {analytics.unresolved}
          </p>
        </div>
        <div className="bento">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>Recovery Rate</span>
            <TrendingUp size={13} className="text-amber-500" />
          </div>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-navy">
            {analytics.recoveryRatePct}%
          </p>
          <p className="mt-0.5 flex items-center gap-1 text-[10px] text-slate-400">
            <Clock size={10} />
            {analytics.avgRecoveryHours !== null
              ? `Avg ${analytics.avgRecoveryHours}h`
              : 'No completed returns yet'}
          </p>
        </div>
      </div>

      {/* Hotspots tables */}
      <div className="grid gap-4 md:grid-cols-3">
        <div className="bento space-y-2.5">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <MapPin size={13} className="text-rose-500" /> Top Lost Zones
          </h3>
          {analytics.topLostLocations.length === 0 ? (
            <p className="text-xs text-slate-400">No lost reports yet.</p>
          ) : (
            <ul className="space-y-2">
              {analytics.topLostLocations.map((loc) => (
                <li key={loc.locationId} className="flex items-center justify-between text-xs">
                  <span className="truncate font-medium text-navy">{loc.label}</span>
                  <Badge text={`${loc.lostCount} lost`} tone="lost" />
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bento space-y-2.5">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <MapPin size={13} className="text-emerald-500" /> Top Found Zones
          </h3>
          {analytics.topFoundLocations.length === 0 ? (
            <p className="text-xs text-slate-400">No found reports yet.</p>
          ) : (
            <ul className="space-y-2">
              {analytics.topFoundLocations.map((loc) => (
                <li key={loc.locationId} className="flex items-center justify-between text-xs">
                  <span className="truncate font-medium text-navy">{loc.label}</span>
                  <Badge text={`${loc.foundCount} found`} tone="found" />
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bento space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Top Categories
          </h3>
          {analytics.topCategories.length === 0 ? (
            <p className="text-xs text-slate-400">No reports yet.</p>
          ) : (
            <ul className="space-y-2">
              {analytics.topCategories.map((cat) => (
                <li key={cat.category} className="flex items-center justify-between text-xs">
                  <span className="truncate font-medium text-navy">{cat.category}</span>
                  <Badge text={String(cat.count)} tone="neutral" />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Schematic Campus Map Hotspot Visualization (zero Google Maps) */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-500">Map hotspot filter:</span>
          {(['all', 'lost', 'found'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setMapFilter(f)}
              className={mapFilter === f ? 'btn py-1 text-xs capitalize' : 'btn-secondary py-1 text-xs capitalize'}
            >
              {f}
            </button>
          ))}
        </div>
        <CampusMap items={mapItems} showControls />
      </div>
    </div>
  );
}
