import React, { useState } from 'react';
import { Sprout } from 'lucide-react';
import type { HealthStatus } from '../../lib/types.ts';

export function Surface({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl border border-slate-200 bg-white dark:border-slate-800/80 dark:bg-[#11171B] ${className}`}
    >
      {children}
    </div>
  );
}

/**
 * Text-first semantic status indicator pairing explicit text with a subtle geometric glyph.
 * Never signals state by color alone.
 */
export function StatusText({
  status,
  labelOverride,
  className = '',
}: {
  status: HealthStatus;
  labelOverride?: string;
  className?: string;
}) {
  const tone =
    status === 'Ideal'
      ? 'text-emerald-700 dark:text-emerald-400'
      : status === 'Moderate'
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-rose-700 dark:text-rose-400';

  const glyph = status === 'Ideal' ? '●' : status === 'Moderate' ? '▲' : '✕';

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${tone} ${className}`}>
      <span aria-hidden="true" className="text-[10px] leading-none">
        {glyph}
      </span>
      <span>{labelOverride ?? status}</span>
    </span>
  );
}

export function PriorityText({ priority }: { priority: 'High' | 'Medium' | 'Low' }) {
  const tone =
    priority === 'High'
      ? 'text-rose-700 dark:text-rose-400'
      : priority === 'Medium'
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-emerald-700 dark:text-emerald-400';
  const glyph = priority === 'High' ? '▲' : priority === 'Medium' ? '◆' : '●';
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${tone}`}>
      <span aria-hidden="true" className="text-[10px]">
        {glyph}
      </span>
      <span>{priority} priority</span>
    </span>
  );
}

export function SafeCropImage({
  src,
  alt,
  className = '',
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-emerald-950/80 via-slate-900 to-slate-950 text-emerald-400 ${className}`}
      >
        <Sprout className="h-8 w-8 opacity-75" />
        <span className="mt-2 text-xs text-slate-300">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
