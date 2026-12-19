import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface PagerProps {
  page: number
  lastPage: number
  disabled?: boolean
  onChange: (page: number) => void
}

/** Previous / next pagination for paginated API lists. */
export default function Pager({ page, lastPage, disabled, onChange }: PagerProps) {
  if (lastPage <= 1) return null
  return (
    <div className="flex items-center justify-center gap-2 pt-2">
      <Button variant="outline" size="sm" disabled={page <= 1 || disabled} onClick={() => onChange(page - 1)}>
        <ChevronRight />
        السابق
      </Button>
      <span className="text-sm text-muted-foreground tabular-nums">
        {page} / {lastPage}
      </span>
      <Button variant="outline" size="sm" disabled={page >= lastPage || disabled} onClick={() => onChange(page + 1)}>
        التالي
        <ChevronLeft />
      </Button>
    </div>
  )
}
