import * as React from 'react'
import { Info } from 'lucide-react'

import { cn } from '@/lib/utils'
import { Label } from '@/components/ui/label'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

const hintButtonClassName = cn(
  'inline-flex shrink-0 rounded-full text-muted-foreground',
  'outline-none ring-offset-background hover:text-foreground',
  'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
)

/** Info icon; full text appears in tooltip on hover/focus (keeps layouts clean). */
export function HintTrigger({
  children,
  'aria-label': ariaLabel = 'Hint',
}: {
  children: React.ReactNode
  'aria-label'?: string
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className={hintButtonClassName}
          aria-label={ariaLabel}
          onClick={(e) => e.stopPropagation()}
        >
          <Info className="size-3.5" strokeWidth={2} />
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-sm text-left font-normal leading-snug">
        {children}
      </TooltipContent>
    </Tooltip>
  )
}

export function Field({
  label,
  description,
  error,
  children,
  className,
}: {
  label: string
  description?: string
  error?: string | null
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('w-full min-w-0 space-y-1.5', className)}>
      <div className="flex items-start gap-1.5">
        <Label className="text-sm leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
          {label}
        </Label>
        {description ? (
          <span className="mt-0.5 inline-flex">
            <HintTrigger>{description}</HintTrigger>
          </span>
        ) : null}
      </div>
      {children}
      {error ? <div className="text-xs text-destructive">{error}</div> : null}
    </div>
  )
}

