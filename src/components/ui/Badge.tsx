import { cnLabel } from './utils';

export type BadgeTone = 'lost' | 'found' | 'neutral' | 'success' | 'danger' | 'warning';

const TONE_CLASSES: Record<BadgeTone, string> = {
  lost: 'bg-amber-100 text-amber-900',
  found: 'bg-cyan/20 text-navy',
  neutral: 'bg-navy/10 text-navy',
  success: 'bg-emerald-100 text-emerald-900',
  danger: 'bg-red-100 text-red-900',
  warning: 'bg-orange-100 text-orange-900',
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
      className={`inline-block rounded px-2 py-0.5 text-xs font-semibold capitalize ${TONE_CLASSES[resolved]}`}
    >
      {cnLabel(text)}
    </span>
  );
}
