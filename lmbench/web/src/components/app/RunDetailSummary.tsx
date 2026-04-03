import * as React from 'react'

import type { RunSummaryOut } from '@/lib/api/types'

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

function formatMetricValue(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (Number.isInteger(value)) return String(value)
    const t = value.toFixed(6).replace(/\.?0+$/, '')
    return t === '-0' ? '0' : t
  }
  if (value === null || value === undefined) return '—'
  return String(value)
}

function formatMetadataValue(value: unknown): string {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value, null, 2)
    } catch {
      return String(value)
    }
  }
  return String(value)
}

const KNOWN_TOP_KEYS = new Set(['benchmark_type', 'primary_metrics', 'metadata'])

export function RunDetailSummary({
  summary,
  /** When set and equal to `summary.benchmark_type`, the duplicate "Benchmark" line is omitted (shown elsewhere). */
  benchmarkShownElsewhere,
}: {
  summary: RunSummaryOut | null
  benchmarkShownElsewhere?: string | null
}) {
  if (!summary || Object.keys(summary).length === 0) {
    return <div className="text-sm text-muted-foreground">No metrics captured yet.</div>
  }

  const benchmarkType =
    typeof summary.benchmark_type === 'string' ? summary.benchmark_type : null
  const showBenchmarkRow =
    benchmarkType &&
    (!benchmarkShownElsewhere || benchmarkShownElsewhere !== benchmarkType)
  const primaryMetrics = Array.isArray(summary.primary_metrics) ? summary.primary_metrics : null
  const metadata =
    summary.metadata && typeof summary.metadata === 'object' && !Array.isArray(summary.metadata)
      ? (summary.metadata as Record<string, unknown>)
      : null

  const extraEntries = Object.entries(summary).filter(([k]) => !KNOWN_TOP_KEYS.has(k))

  const hasMetadataBlock =
    !!metadata && typeof metadata === 'object' && Object.keys(metadata).length > 0
  const hasMetricsBlock = !!primaryMetrics && primaryMetrics.length > 0
  const hasStructured =
    !!showBenchmarkRow || hasMetricsBlock || hasMetadataBlock || extraEntries.length > 0

  return (
    <div className="space-y-4">
      {showBenchmarkRow ? (
        <div>
          <div className="text-xs text-muted-foreground">Benchmark</div>
          <div className="mt-1 font-medium">{benchmarkType}</div>
        </div>
      ) : null}

      {primaryMetrics && primaryMetrics.length > 0 ? (
        <div>
          <h3 className="text-sm font-medium mb-2">Primary metrics</h3>
          <div className="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Metric</TableHead>
                  <TableHead>Value</TableHead>
                  <TableHead className="hidden sm:table-cell">Unit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {primaryMetrics.map((m, i) => {
                  const key = typeof m?.key === 'string' ? m.key : `metric_${i}`
                  const unit = m?.unit != null && String(m.unit).trim() ? String(m.unit) : '—'
                  return (
                    <TableRow key={`${key}-${i}`}>
                      <TableCell className="font-medium">{key}</TableCell>
                      <TableCell className="tabular-nums">
                        {formatMetricValue(m?.value)}
                      </TableCell>
                      <TableCell className="hidden text-muted-foreground sm:table-cell">
                        {unit}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        </div>
      ) : null}

      {hasMetadataBlock ? (
        <div>
          <h3 className="text-sm font-medium mb-2">Metadata</h3>
          <dl className="grid gap-2 rounded-lg border bg-muted/30 p-3 text-sm sm:grid-cols-[minmax(0,12rem)_1fr] sm:gap-x-4">
            {Object.entries(metadata).map(([k, v]) => (
              <React.Fragment key={k}>
                <dt className="font-mono text-xs text-muted-foreground">{k}</dt>
                <dd className="min-w-0 whitespace-pre-wrap break-words font-mono text-xs">
                  {formatMetadataValue(v)}
                </dd>
              </React.Fragment>
            ))}
          </dl>
        </div>
      ) : null}

      {extraEntries.length > 0 ? (
        <details className="rounded-lg border bg-muted/20">
          <summary className="cursor-pointer select-none px-3 py-2 text-xs font-medium text-muted-foreground">
            Additional fields ({extraEntries.length})
          </summary>
          <pre className="max-h-64 overflow-auto border-t p-3 text-xs leading-relaxed">
            {JSON.stringify(Object.fromEntries(extraEntries), null, 2)}
          </pre>
        </details>
      ) : null}

      {!hasStructured ? (
        <pre className="max-h-96 overflow-auto rounded-lg bg-muted/50 p-3 text-xs leading-relaxed">
          {JSON.stringify(summary, null, 2)}
        </pre>
      ) : null}
    </div>
  )
}
