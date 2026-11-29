import type { ReactNode } from 'react';

export function GlassCard({
  children,
  className = '',
  label,
}: {
  children: ReactNode;
  className?: string;
  label?: string;
}) {
  return (
    <section className={'surface ' + className} aria-label={label}>
      {children}
    </section>
  );
}
export function difference(value?: number, baseline?: number) {
  return value === undefined || !baseline ? undefined : Math.round(((value - baseline) / baseline) * 100);
}
export function Delta({ value, lower = false, label }: { value?: number; lower?: boolean; label: string }) {
  const tone = !value ? 'neutral' : (lower ? value < 0 : value > 0) ? 'good' : 'bad';
  return (
    <span
      className={'delta ' + tone}
      title={label}
      aria-label={value === undefined ? label + ' unavailable' : label + ': ' + value + ' percent'}
    >
      {value === undefined ? '—' : (value > 0 ? '+' : '') + value + '%'}
    </span>
  );
}
