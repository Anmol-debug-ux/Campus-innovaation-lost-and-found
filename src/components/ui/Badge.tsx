import { cnLabel } from './utils';

export type BadgeTone = 'lost' | 'found' | 'neutral' | 'success' | 'danger' | 'warning';

const TONE_CLASSES: Record<BadgeTone, string> = {
  lost: 'bg-rose-50 text-rose-700 ring-1 ring-rose-500/15',
  found: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-500/15',
  neutral: 'bg-slate-100 text-slate-700 ring-1 ring-slate-500/10',
  success: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-500/15',
  danger: 'bg-red-50 text-red-700 ring-1 ring-red-500/15',
  warning: 'bg-amber-50 text-amber-700 ring-1 ring-amber-500/15',
};

export function Badge({
  text,
  tone,
}: {
  text: string;
  tone?: BadgeTone;
}) {
  const resolved: BadgeTone =
    tone ?? (text === 'lost' ? 'lost' : text === 'found' ? 'found' : 'neutral');

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${TONE_CLASSES[resolved]}`}
    >
      {cnLabel(text)}
    </span>
  );
}
