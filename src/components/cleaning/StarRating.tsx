import { Star } from 'lucide-react'
import { cn } from '@/lib/utils'

interface StarRatingProps {
  value: number | null | undefined
  /** Omit for a read-only display */
  onChange?: (value: number | null) => void
  size?: 'sm' | 'md'
  disabled?: boolean
}

/** 1-5 stars. Clicking the current value again clears it. */
export default function StarRating({ value, onChange, size = 'md', disabled }: StarRatingProps) {
  const readOnly = !onChange
  const iconSize = size === 'sm' ? 'size-3.5' : 'size-5'

  return (
    <div className="inline-flex items-center gap-0.5" dir="ltr" role={readOnly ? 'img' : 'radiogroup'} aria-label={`التقييم ${value ?? 0} من 5`}>
      {[1, 2, 3, 4, 5].map((star) => {
        const filled = (value ?? 0) >= star
        const icon = (
          <Star className={cn(iconSize, filled ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/40')} />
        )
        return readOnly ? (
          <span key={star}>{icon}</span>
        ) : (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={value === star}
            aria-label={`${star} من 5`}
            disabled={disabled}
            className="p-0.5 rounded hover:scale-110 transition-transform disabled:opacity-50"
            onClick={() => onChange(value === star ? null : star)}
          >
            {icon}
          </button>
        )
      })}
    </div>
  )
}
