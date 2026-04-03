import * as React from 'react'

import { cn } from '@/lib/utils'
import { Label } from '@/components/ui/label'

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
    <div className={cn('space-y-1.5', className)}>
      <div className="space-y-0.5">
        <Label className="text-sm">{label}</Label>
        {description ? <div className="text-xs text-muted-foreground">{description}</div> : null}
      </div>
      {children}
      {error ? <div className="text-xs text-destructive">{error}</div> : null}
    </div>
  )
}

