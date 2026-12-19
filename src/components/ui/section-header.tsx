import type React from 'react'
import { cn } from '@/lib/utils'

interface SectionHeaderProps {
  title: string
  description: string
  icon: React.ReactNode
  actions?: React.ReactNode
}

/** Light page header: icon chip, title, description and optional actions. */
export function SectionHeader({ title, description, icon, actions }: SectionHeaderProps) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-start gap-3 min-w-0">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground [&>svg]:size-5">
          {icon}
        </div>
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-foreground leading-tight">{title}</h1>
          <p className="text-muted-foreground text-sm mt-0.5">{description}</p>
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

interface StatTileProps {
  label: string
  value: React.ReactNode
  hint?: string
  /** Makes the tile a button (e.g. to open a breakdown) */
  onClick?: () => void
  /** Small control shown next to the label (e.g. a quick-add button) */
  action?: React.ReactNode
  valueClassName?: string
}

/** Small number tile used at the top of dashboard-style pages. */
export function StatTile({ label, value, hint, onClick, action, valueClassName }: StatTileProps) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <p className="text-muted-foreground text-xs">{label}</p>
        {action}
      </div>
      <p className={cn('text-2xl font-bold text-foreground mt-1 tabular-nums', valueClassName)}>{value}</p>
      {hint && <p className="text-muted-foreground text-xs mt-0.5">{hint}</p>}
    </>
  )

  if (!onClick) {
    return <div className="rounded-xl border border-border bg-card px-4 py-3">{body}</div>
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onClick())}
      className="rounded-xl border border-border bg-card px-4 py-3 text-start transition-colors hover:border-foreground/30 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
    >
      {body}
    </div>
  )
}
