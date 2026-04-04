import { createFileRoute, Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'

import { lmbenchApi } from '@/lib/api/vtbench'
import { qk } from '@/lib/queryKeys'

import { RunDetailArtifacts } from '@/components/app/RunDetailArtifacts'
import { RUN_REPORT_ELEMENT_ID, RunReportDocument } from '@/components/app/RunReportDocument'
import { RunDetailSummary } from '@/components/app/RunDetailSummary'
import { RunStatusBadge } from '@/components/app/RunStatusBadge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { toastError } from '@/lib/notify'
import { printElementById } from '@/lib/print'

function isTerminal(status: string) {
  return (
    status === 'failed' ||
    status === 'finished' ||
    status === 'success' ||
    status === 'succeeded' ||
    status === 'cancelled'
  )
}

function formatRunDuration(
  startedAt: string | null,
  finishedAt: string | null,
): string | null {
  if (!startedAt || !finishedAt) return null
  const ms = new Date(finishedAt).getTime() - new Date(startedAt).getTime()
  if (!Number.isFinite(ms) || ms < 0) return null
  if (ms < 1000) return `${ms} ms`
  const s = Math.floor(ms / 1000)
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  const rs = s % 60
  return rs ? `${m}m ${rs}s` : `${m}m`
}

export const Route = createFileRoute('/runs/$runId')({
  component: RunDetailPage,
})

function RunDetailPage() {
  const { runId } = Route.useParams()

  const run = useQuery({
    queryKey: qk.run(runId),
    queryFn: () => lmbenchApi.runs.get(runId),
    refetchInterval: (q) => {
      const status = q.state.data?.status
      if (!status) return 5_000
      return isTerminal(status) ? false : 2_000
    },
  })

  const r = run.data

  const pipeline = useQuery({
    queryKey: qk.pipeline(r?.pipeline_id ?? ''),
    queryFn: () => lmbenchApi.pipelines.get(r!.pipeline_id),
    enabled: !!r?.pipeline_id,
  })

  const benchmarkLabel =
    pipeline.data?.benchmark_type ??
    (typeof r?.summary?.benchmark_type === 'string' ? r.summary.benchmark_type : null)

  const duration = r ? formatRunDuration(r.started_at, r.finished_at) : null

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="text-sm text-muted-foreground">
            <Link to="/runs" className="underline underline-offset-3">
              Runs
            </Link>
            <span className="mx-2">/</span>
            <span className="text-foreground font-mono">{runId}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        {r ? (
          <Button
            variant="outline"
            onClick={() => {
              if (!printElementById(RUN_REPORT_ELEMENT_ID)) {
                toastError(new Error('Report section is unavailable'), 'Failed to export report')
              }
            }}
          >
            Export PDF
          </Button>
        ) : null}
        </div>
      </div>

      {run.isLoading ? (
        <Card>
          <CardContent className="pt-6 text-sm text-muted-foreground">Loading…</CardContent>
        </Card>
      ) : run.isError ? (
        <Card className="border-destructive/40">
          <CardContent className="pt-6 text-sm text-destructive">{String(run.error)}</CardContent>
        </Card>
      ) : r ? (
        <div className="space-y-6">
          <div className="print-hidden grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
            <div className="min-w-0 space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Overview</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid gap-4 sm:gap-5 md:grid-cols-2 md:gap-6">
                  <section
                    className="rounded-lg border border-border/80 bg-muted/25 p-4"
                    aria-labelledby="run-overview-execution-heading"
                  >
                    <h3
                      id="run-overview-execution-heading"
                      className="text-[0.65rem] font-semibold tracking-wider text-muted-foreground uppercase"
                    >
                      Execution
                    </h3>
                    <dl className="mt-4 space-y-0 divide-y divide-border/60">
                      <div className="flex items-baseline justify-between gap-3 py-2.5 first:pt-0">
                        <dt className="shrink-0 text-xs text-muted-foreground">Status</dt>
                        <dd className="min-w-0 text-right text-sm tabular-nums text-foreground">
                          <RunStatusBadge status={r.status} />
                        </dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-3 py-2.5">
                        <dt className="shrink-0 text-xs text-muted-foreground">Pipeline</dt>
                        <dd className="min-w-0 text-right text-sm font-medium leading-snug text-foreground">
                          {pipeline.isLoading ? (
                            <span className="text-muted-foreground">Loading…</span>
                          ) : (
                            <Link
                              to="/pipelines/$pipelineId"
                              params={{ pipelineId: r.pipeline_id }}
                              className="underline-offset-4 hover:underline"
                            >
                              {pipeline.data?.name ?? r.pipeline_id}
                            </Link>
                          )}
                        </dd>
                      </div>
                      {benchmarkLabel ? (
                        <div className="flex items-baseline justify-between gap-3 py-2.5">
                          <dt className="shrink-0 text-xs text-muted-foreground">Benchmark</dt>
                          <dd className="min-w-0 text-right font-mono text-sm text-foreground">
                            {benchmarkLabel}
                          </dd>
                        </div>
                      ) : null}
                      {r.metadata && Object.keys(r.metadata).length > 0 ? (
                        <div className="flex items-baseline justify-between gap-3 py-2.5">
                          <dt className="shrink-0 text-xs text-muted-foreground">Run metadata</dt>
                          <dd className="min-w-0 text-right">
                            <dl className="space-y-1.5 text-sm">
                              {Object.entries(r.metadata).map(([k, v]) => (
                                <div key={k} className="flex flex-wrap gap-x-2 gap-y-0.5">
                                  <span className="font-mono text-xs text-muted-foreground">{k}:</span>
                                  <span className="min-w-0 break-words font-mono text-xs text-foreground">{v}</span>
                                </div>
                              ))}
                            </dl>
                          </dd>
                        </div>
                      ) : null}
                      {r.progress && !isTerminal(r.status) ? (
                        <div className="space-y-2 border-t border-border/60 py-3">
                          <div className="text-xs text-muted-foreground">
                            <span className="font-semibold uppercase tracking-wide text-foreground">
                              {r.progress.step}
                            </span>
                            {r.progress.message ? (
                              <span className="block pt-1 text-muted-foreground">{r.progress.message}</span>
                            ) : null}
                          </div>
                          {typeof r.progress.percent === 'number' ? (
                            <Progress value={Math.min(100, Math.max(0, r.progress.percent))} />
                          ) : null}
                          {r.progress.current != null && r.progress.total != null ? (
                            <p className="text-xs tabular-nums text-muted-foreground">
                              {r.progress.current} / {r.progress.total}
                              {r.progress.unit ? ` ${r.progress.unit}` : ''}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                    </dl>
                  </section>

                  <section
                    className="rounded-lg border border-border/80 bg-muted/25 p-4"
                    aria-labelledby="run-overview-timeline-heading"
                  >
                    <h3
                      id="run-overview-timeline-heading"
                      className="text-[0.65rem] font-semibold tracking-wider text-muted-foreground uppercase"
                    >
                      Timeline
                    </h3>
                    <dl className="mt-4 space-y-0 divide-y divide-border/60">
                      <div className="flex items-baseline justify-between gap-3 py-2.5 first:pt-0">
                        <dt className="shrink-0 text-xs text-muted-foreground">Created</dt>
                        <dd className="min-w-0 text-right text-sm tabular-nums text-foreground">
                          {new Date(r.created_at).toLocaleString()}
                        </dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-3 py-2.5">
                        <dt className="shrink-0 text-xs text-muted-foreground">Started</dt>
                        <dd className="min-w-0 text-right text-sm tabular-nums text-foreground">
                          {r.started_at ? new Date(r.started_at).toLocaleString() : '—'}
                        </dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-3 py-2.5">
                        <dt className="shrink-0 text-xs text-muted-foreground">Finished</dt>
                        <dd className="min-w-0 text-right text-sm tabular-nums text-foreground">
                          {r.finished_at ? new Date(r.finished_at).toLocaleString() : '—'}
                        </dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-3 py-2.5 last:pb-0">
                        <dt className="shrink-0 text-xs font-medium text-foreground">Duration</dt>
                        <dd className="min-w-0 text-right text-sm font-medium tabular-nums text-foreground">
                          {duration ?? '—'}
                        </dd>
                      </div>
                    </dl>
                  </section>
                </div>
              </CardContent>
            </Card>

            {r.error ? (
              <Card className="border-destructive/50 bg-destructive/5">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base text-destructive">Error</CardTitle>
                  <CardDescription>The run did not complete successfully.</CardDescription>
                </CardHeader>
                <CardContent>
                  <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-md bg-background/80 p-3 font-mono text-xs leading-relaxed">
                    {r.error}
                  </pre>
                </CardContent>
              </Card>
            ) : null}
            </div>

            <div className="min-w-0">
              <Card className="h-full">
                <CardHeader>
                  <CardTitle className="text-base">Results</CardTitle>
                </CardHeader>
                <CardContent className="space-y-8">
                  <section className="space-y-2">
                    <RunDetailSummary
                      summary={r.summary}
                      benchmarkShownElsewhere={benchmarkLabel}
                    />
                  </section>
                  <section className="space-y-2">
                    <h3 className="text-sm font-medium">Artifacts</h3>
                    <RunDetailArtifacts runId={r.id} artifacts={r.artifacts} />
                  </section>
                </CardContent>
              </Card>
            </div>
          </div>

          <div className="hidden print:block">
            <RunReportDocument
              run={r}
              pipelineName={pipeline.data?.name}
              benchmarkLabel={benchmarkLabel}
              duration={duration}
            />
          </div>
        </div>
      ) : null}
    </div>
  )
}
