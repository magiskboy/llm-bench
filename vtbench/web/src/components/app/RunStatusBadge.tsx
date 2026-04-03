import * as React from 'react'

import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'

const toneClass: Record<'fail' | 'running' | 'success' | 'queue' | 'neutral', string> = {
  fail: 'border-transparent bg-red-500/15 text-red-800 dark:bg-red-500/20 dark:text-red-200',
  running:
    'border-transparent bg-sky-500/15 text-sky-800 dark:bg-sky-500/20 dark:text-sky-100',
  success:
    'border-transparent bg-emerald-500/15 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-100',
  queue:
    'border-transparent bg-amber-400/25 text-amber-950 dark:bg-amber-400/20 dark:text-amber-100',
  neutral: '',
}

function toneForStatus(status: string): keyof typeof toneClass {
  const s = status.toLowerCase()
  if (s === 'failed') return 'fail'
  if (s === 'queued') return 'queue'
  if (s === 'running' || s === 'evaluating') return 'running'
  if (s === 'succeeded' || s === 'success' || s === 'finished') return 'success'
  return 'neutral'
}

export function RunStatusBadge({
  status,
  className,
  ...props
}: React.ComponentProps<typeof Badge> & { status: string }) {
  const tone = toneForStatus(status)
  if (tone === 'neutral') {
    return (
      <Badge variant="secondary" className={className} {...props}>
        {status}
      </Badge>
    )
  }
  return (
    <Badge variant="outline" className={cn('border-0', toneClass[tone], className)} {...props}>
      {status}
    </Badge>
  )
}
