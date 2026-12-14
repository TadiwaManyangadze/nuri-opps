import { cn } from '@/lib/utils'

/** A bold, simple N on the accent colour. Geometric, so it stays crisp at 16px. */
export function Logomark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" className={cn('size-7 shrink-0', className)} role="img" aria-label="NuriOpps">
      <rect width="28" height="28" rx="7" className="fill-primary" />
      <path
        d="M9 20V8.5l10 11V8"
        fill="none"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-primary-foreground"
      />
    </svg>
  )
}

export function Wordmark({ className }: { className?: string }) {
  return <span className={cn('font-display text-[22px] leading-none tracking-tight text-foreground', className)}>NuriOpps</span>
}
