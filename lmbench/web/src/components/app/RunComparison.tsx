import * as React from 'react'
import { Link } from '@tanstack/react-router'
import { useQueries } from '@tanstack/react-query'
import { BarChart3 } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

import type { PipelineRunOut, UUID } from '@/lib/api/types'
import { lmbenchApi } from '@/lib/api/vtbench'
import { qk } from '@/lib/queryKeys'
import {
  deltaSignForGood,
  formatMetricValue,
  isNumericMetricValue,
  metricsArrayToMap,
  unionMetricKeys,
} from '@/lib/runComparison'
import { cn } from '@/lib/utils'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { RunStatusBadge } from '@/components/app/RunStatusBadge'
import {
  RUN_COMPARISON_REPORT_ELEMENT_ID,
  RunComparisonReportDocument,
} from '@/components/app/RunComparisonReportDocument'
import { toastError } from '@/lib/notify'
import { printElementById } from '@/lib/print'

function shortRunLabel(run: PipelineRunOut): string {
  const d = new Date(run.created_at)
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function isTerminal(status: string): boolean {
  return ['failed', 'finished', 'success', 'succeeded', 'cancelled'].includes(status)
}

function isSuccess(status: string): boolean {
  return status === 'succeeded'
}

export function RunComparison({
  pipelineId,
  pipelineName,
  runIds,
}: {
  pipelineId: UUID
  pipelineName: string | undefined
  runIds: UUID[]
}) {
  const [baselineId, setBaselineId] = React.useState<UUID | null>(null)

  const queries = useQueries({
    queries: runIds.map((id) => ({
      queryKey: qk.run(id),
      queryFn: () => lmbenchApi.runs.get(id),
      enabled: runIds.length > 0,
    })),
  })

  const loading = queries.some((q) => q.isLoading)
  const anyError = queries.find((q) => q.isError)

  const runs = React.useMemo(() => {
    const out: PipelineRunOut[] = []
    for (const q of queries) {
      if (q.data) out.push(q.data)
    }
    return out
  }, [queries])

  React.useEffect(() => {
    if (!baselineId && runs.length > 0) {
      setBaselineId(runs[0].id)
    }
    if (baselineId && !runs.some((r) => r.id === baselineId)) {
      setBaselineId(runs[0]?.id ?? null)
    }
  }, [runs, baselineId])

  const pipelineMismatch = runs.filter((r) => r.pipeline_id !== pipelineId)
  const nonSuccessRuns = runs.filter((r) => !isSuccess(r.status))
  const metricKeys = React.useMemo(() => unionMetricKeys(runs), [runs])

  const baselineRun = runs.find((r) => r.id === baselineId) ?? runs[0]

  if (runIds.length < 2) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Compare runs</CardTitle>
          <CardDescription>Select at least two runs on the pipeline page to compare metrics.</CardDescription>
        </CardHeader>
      </Card>
    )
  }

  if (loading) {
    return (
      <div className="rounded-xl border bg-card p-8 text-sm text-muted-foreground">Loading runs…</div>
    )
  }

  if (anyError) {
    return (
      <Card className="border-destructive/40">
        <CardContent className="pt-6 text-sm text-destructive">
          Failed to load one or more runs. {anyError.error ? String(anyError.error) : ''}
        </CardContent>
      </Card>
    )
  }

  if (pipelineMismatch.length > 0) {
    return (
      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="text-base text-destructive">Pipeline mismatch</CardTitle>
          <CardDescription>
            All selected runs must belong to this pipeline. Remove runs from other pipelines and try again.
          </CardDescription>
        </CardHeader>
      </Card>
    )
  }

  if (nonSuccessRuns.length > 0) {
    return (
      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="text-base text-destructive">Only successful runs can be compared</CardTitle>
          <CardDescription>
            Remove non-success runs from selection and retry comparison.
          </CardDescription>
        </CardHeader>
      </Card>
    )
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Compare runs</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {pipelineName ? (
              <>
                Pipeline <span className="font-medium text-foreground">{pipelineName}</span>
              </>
            ) : (
              'Pipeline'
            )}{' '}
            · {runs.length} run{runs.length === 1 ? '' : 's'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              if (!printElementById(RUN_COMPARISON_REPORT_ELEMENT_ID)) {
                toastError(new Error('Report section is unavailable'), 'Failed to export report')
              }
            }}
          >
            Export PDF
          </Button>
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">Runs</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {runs.map((r) => (
            <Card key={r.id} className="overflow-hidden">
              <CardHeader className="space-y-2 pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <RunStatusBadge status={r.status} />
                  {r.id === baselineId ? (
                    <Badge variant="secondary" className="text-[0.65rem]">
                      Baseline
                    </Badge>
                  ) : null}
                </div>
                <CardTitle className="text-sm font-medium leading-snug">{shortRunLabel(r)}</CardTitle>
                <CardDescription className="font-mono text-xs break-all">
                  <Link
                    to="/runs/$runId"
                    params={{ runId: r.id }}
                    className="text-xs font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {r.id}
                  </Link>
                </CardDescription>
              </CardHeader>
            </Card>
          ))}
        </div>
      </section>

      {!runs.every((r) => isTerminal(r.status)) ? (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-950 dark:text-amber-100">
          Some runs are still in progress. Metrics may be incomplete until runs finish.
        </div>
      ) : null}

      <section className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <h2 className="text-sm font-medium text-muted-foreground">Primary metrics</h2>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">Baseline for Δ</span>
            <Select
              value={baselineId ?? ''}
              onValueChange={(v) => setBaselineId(v as UUID)}
            >
              <SelectTrigger className="w-[min(100%,14rem)]">
                <SelectValue placeholder="Baseline" />
              </SelectTrigger>
              <SelectContent>
                {runs.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {shortRunLabel(r)} — {r.id.slice(0, 8)}…
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {metricKeys.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-muted-foreground">
              No primary_metrics in summaries yet. Finish runs or check adapter output.
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="overflow-x-auto rounded-xl border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[8rem] sticky left-0 z-10 bg-card">Metric</TableHead>
                    {runs.map((r) => (
                      <TableHead key={r.id} className="min-w-[6.5rem] text-right tabular-nums">
                        <div className="flex flex-col items-end gap-0.5">
                          <span className="text-[0.65rem] font-normal text-muted-foreground">
                            {shortRunLabel(r)}
                          </span>
                          <span className="font-mono text-[0.65rem] font-normal text-muted-foreground/90">
                            {r.id.slice(0, 8)}…
                          </span>
                        </div>
                      </TableHead>
                    ))}
                    {baselineRun
                      ? runs
                          .filter((r) => r.id !== baselineRun.id)
                          .map((r) => (
                            <TableHead key={`d-${r.id}`} className="min-w-[5rem] text-right text-xs">
                              Δ vs base
                              <div className="font-mono text-[0.6rem] font-normal text-muted-foreground">
                                {r.id.slice(0, 6)}…
                              </div>
                            </TableHead>
                          ))
                      : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {metricKeys.map((key) => {
                    const cells = runs.map((r) => metricsArrayToMap(r.summary).get(key))
                    const baseM = baselineRun ? metricsArrayToMap(baselineRun.summary).get(key) : undefined
                    const baseVal = baseM && isNumericMetricValue(baseM.value) ? baseM.value : null
                    const higher = baseM?.higher_is_better ?? cells.find((c) => c)?.higher_is_better
                    const unitLabel = cells.find((c) => c?.unit)?.unit

                    return (
                      <TableRow key={key}>
                        <TableCell className="sticky left-0 z-10 bg-card font-medium">
                          <div>{key}</div>
                          {unitLabel ? (
                            <div className="text-[0.65rem] font-normal text-muted-foreground">{unitLabel}</div>
                          ) : null}
                        </TableCell>
                        {runs.map((r, i) => {
                          const m = cells[i]
                          return (
                            <TableCell key={r.id} className="text-right tabular-nums">
                              {m ? formatMetricValue(m.value) : '—'}
                            </TableCell>
                          )
                        })}
                        {baselineRun
                          ? runs
                              .filter((r) => r.id !== baselineRun.id)
                              .map((r) => {
                                if (baseVal === null) {
                                  return (
                                    <TableCell key={`d-${r.id}`} className="text-right text-muted-foreground">
                                      —
                                    </TableCell>
                                  )
                                }
                                const m = metricsArrayToMap(r.summary).get(key)
                                const v = m && isNumericMetricValue(m.value) ? m.value : null
                                if (v === null) {
                                  return (
                                    <TableCell key={`d-${r.id}`} className="text-right text-muted-foreground">
                                      —
                                    </TableCell>
                                  )
                                }
                                const delta = v - baseVal
                                const pct = baseVal !== 0 ? (delta / baseVal) * 100 : null
                                const sign = deltaSignForGood(delta, higher)
                                return (
                                  <TableCell
                                    key={`d-${r.id}`}
                                    className={cn(
                                      'text-right text-xs tabular-nums',
                                      sign === 'good' && 'text-emerald-700 dark:text-emerald-400',
                                      sign === 'bad' && 'text-red-700 dark:text-red-400',
                                      sign === 'neutral' && 'text-muted-foreground',
                                    )}
                                  >
                                    <div>
                                      {delta > 0 ? '+' : ''}
                                      {formatMetricValue(delta)}
                                    </div>
                                    {pct !== null && Number.isFinite(pct) ? (
                                      <div className="text-[0.65rem] opacity-90">
                                        ({pct > 0 ? '+' : ''}
                                        {pct.toFixed(1)}%)
                                      </div>
                                    ) : null}
                                  </TableCell>
                                )
                              })
                          : null}
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>

            <MetricBarGroups metricKeys={metricKeys} runs={runs} baselineId={baselineId} />
          </>
        )}
      </section>

      <div className="hidden print:block">
        <RunComparisonReportDocument pipelineName={pipelineName} runs={runs} baselineId={baselineId} />
      </div>
    </div>
  )
}

function MetricBarGroups({
  metricKeys,
  runs,
  baselineId,
}: {
  metricKeys: string[]
  runs: PipelineRunOut[]
  baselineId: UUID | null
}) {
  const numericKeys = metricKeys.filter((key) => {
    const vals = runs
      .map((r) => metricsArrayToMap(r.summary).get(key))
      .map((m) => m && isNumericMetricValue(m.value) ? m.value : null)
    return vals.some((v) => v !== null)
  })

  if (numericKeys.length === 0) return null

  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
        <BarChart3 className="h-4 w-4" />
        Bar charts (numeric metrics)
      </div>
      <p className="text-xs text-muted-foreground">
        Bar charts use the metric&apos;s numeric values on a shared axis per chart. Baseline run is highlighted.
      </p>
      <div className="space-y-6">
        {numericKeys.map((key) => {
          const entries = runs.map((r) => {
            const m = metricsArrayToMap(r.summary).get(key)
            const v = m && isNumericMetricValue(m.value) ? m.value : null
            return { run: r, value: v, unit: m?.unit }
          })
          const chartRows = entries.map(({ run, value }) => ({
            label: `${run.id.slice(0, 8)}…`,
            runId: run.id,
            hasValue: value !== null,
            value: value !== null ? value : 0,
            displayValue: value,
            isBaseline: run.id === baselineId,
          }))

          return (
            <Card key={key}>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">{key}</CardTitle>
                {entries.find((e) => e.unit)?.unit ? (
                  <CardDescription>Unit: {String(entries.find((e) => e.unit)?.unit)}</CardDescription>
                ) : null}
              </CardHeader>
              <CardContent>
                <div className="h-[min(22rem,55vh)] w-full min-h-[200px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={chartRows}
                      margin={{ top: 8, right: 12, left: 4, bottom: runs.length > 4 ? 48 : 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                        interval={0}
                        angle={runs.length > 3 ? -30 : 0}
                        textAnchor={runs.length > 3 ? 'end' : 'middle'}
                        height={runs.length > 3 ? 56 : 28}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                        tickFormatter={(v) => (typeof v === 'number' && Number.isFinite(v) ? formatMetricValue(v) : String(v))}
                        width={56}
                      />
                      <Tooltip
                        cursor={{ fill: 'color-mix(in oklch, var(--muted) 40%, transparent)' }}
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null
                          const d = payload[0].payload as (typeof chartRows)[0]
                          return (
                            <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-md">
                              <div className="font-mono text-[0.65rem] text-muted-foreground">{d.runId}</div>
                              <div className="mt-1 font-medium tabular-nums">
                                {d.hasValue && d.displayValue !== null
                                  ? formatMetricValue(d.displayValue)
                                  : '—'}
                              </div>
                              {d.isBaseline ? (
                                <div className="mt-1 text-[0.65rem] text-muted-foreground">Baseline</div>
                              ) : null}
                            </div>
                          )
                        }}
                      />
                      <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={56}>
                        {chartRows.map((row) => (
                          <Cell
                            key={row.runId}
                            fill={
                              !row.hasValue
                                ? 'transparent'
                                : row.isBaseline
                                  ? 'var(--primary)'
                                  : 'var(--chart-3)'
                            }
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>
    </section>
  )
}
