import type { PipelineRunOut } from '@/lib/api/types'
import { formatMetricValue, metricsArrayToMap } from '@/lib/runComparison'

export const RUN_REPORT_ELEMENT_ID = 'run-report-document'

function formatDate(value: string | null): string {
  if (!value) return '—'
  return new Date(value).toLocaleString()
}

export function RunReportDocument({
  run,
  pipelineName,
  benchmarkLabel,
  duration,
}: {
  run: PipelineRunOut
  pipelineName?: string
  benchmarkLabel?: string | null
  duration?: string | null
}) {
  const metricMap = metricsArrayToMap(run.summary)
  const metrics = [...metricMap.values()]
  const metadata = run.metadata && Object.keys(run.metadata).length > 0 ? run.metadata : null

  return (
    <article id={RUN_REPORT_ELEMENT_ID} className="rounded-xl border bg-card p-6 shadow-sm space-y-6">
      <header className="space-y-2 border-b pb-4">
        <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">
          Executive report
        </p>
        <h2 className="text-2xl font-semibold tracking-tight">Run performance report</h2>
        <p className="font-mono text-xs text-muted-foreground break-all">{run.id}</p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border bg-muted/20 p-4">
          <p className="text-xs text-muted-foreground">Pipeline</p>
          <p className="mt-1 text-sm font-medium">{pipelineName ?? run.pipeline_id}</p>
        </div>
        <div className="rounded-lg border bg-muted/20 p-4">
          <p className="text-xs text-muted-foreground">Status</p>
          <p className="mt-1 text-sm font-medium capitalize">{run.status}</p>
        </div>
        <div className="rounded-lg border bg-muted/20 p-4">
          <p className="text-xs text-muted-foreground">Benchmark</p>
          <p className="mt-1 text-sm font-medium">{benchmarkLabel ?? '—'}</p>
        </div>
        <div className="rounded-lg border bg-muted/20 p-4">
          <p className="text-xs text-muted-foreground">Duration</p>
          <p className="mt-1 text-sm font-medium">{duration ?? '—'}</p>
        </div>
      </section>

      <section className="rounded-lg border p-4">
        <h3 className="text-sm font-semibold">Timeline</h3>
        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Created</dt>
            <dd className="tabular-nums">{formatDate(run.created_at)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Started</dt>
            <dd className="tabular-nums">{formatDate(run.started_at)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Finished</dt>
            <dd className="tabular-nums">{formatDate(run.finished_at)}</dd>
          </div>
        </dl>
      </section>

      <section className="rounded-lg border p-4">
        <h3 className="text-sm font-semibold">Primary metrics</h3>
        {metrics.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">No primary metrics available.</p>
        ) : (
          <div className="mt-3 overflow-hidden rounded-md border">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-muted/30 text-left">
                  <th className="border-b px-3 py-2 font-medium">Metric</th>
                  <th className="border-b px-3 py-2 font-medium text-right">Value</th>
                  <th className="border-b px-3 py-2 font-medium">Unit</th>
                </tr>
              </thead>
              <tbody>
                {metrics.map((metric) => (
                  <tr key={`${metric.key}-${metric.index}`}>
                    <td className="border-b px-3 py-2">{metric.key}</td>
                    <td className="border-b px-3 py-2 text-right tabular-nums">
                      {formatMetricValue(metric.value)}
                    </td>
                    <td className="border-b px-3 py-2">{metric.unit ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {metadata ? (
        <section className="rounded-lg border p-4">
          <h3 className="text-sm font-semibold">Run metadata</h3>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-[12rem_1fr]">
            {Object.entries(metadata).map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="font-mono text-xs text-muted-foreground">
                  {k}
                </dt>
                <dd className="font-mono text-xs break-words">
                  {v}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
    </article>
  )
}
