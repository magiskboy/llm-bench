import type { PipelineRunOut, UUID } from '@/lib/api/types'
import { formatMetricValue, isNumericMetricValue, metricsArrayToMap, unionMetricKeys } from '@/lib/runComparison'

export const RUN_COMPARISON_REPORT_ELEMENT_ID = 'run-comparison-report-document'

function shortId(id: UUID) {
  return `${id.slice(0, 8)}...`
}

export function RunComparisonReportDocument({
  pipelineName,
  runs,
  baselineId,
}: {
  pipelineName?: string
  runs: PipelineRunOut[]
  baselineId: UUID | null
}) {
  const metricKeys = unionMetricKeys(runs)
  const baseline = runs.find((run) => run.id === baselineId) ?? runs[0]

  return (
    <article
      id={RUN_COMPARISON_REPORT_ELEMENT_ID}
      className="rounded-xl border bg-card p-6 shadow-sm space-y-6"
    >
      <header className="space-y-2 border-b pb-4">
        <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">
          Executive report
        </p>
        <h2 className="text-2xl font-semibold tracking-tight">Run comparison report</h2>
        <p className="text-sm text-muted-foreground">
          {pipelineName ?? 'Pipeline'} · {runs.length} runs
        </p>
      </header>

      <section className="rounded-lg border p-4">
        <h3 className="text-sm font-semibold">Compared runs</h3>
        <div className="mt-3 overflow-hidden rounded-md border">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-muted/30 text-left">
                <th className="border-b px-3 py-2 font-medium">Run ID</th>
                <th className="border-b px-3 py-2 font-medium">Status</th>
                <th className="border-b px-3 py-2 font-medium">Created</th>
                <th className="border-b px-3 py-2 font-medium">Baseline</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => (
                <tr key={run.id}>
                  <td className="border-b px-3 py-2 font-mono text-xs">{run.id}</td>
                  <td className="border-b px-3 py-2 capitalize">{run.status}</td>
                  <td className="border-b px-3 py-2">{new Date(run.created_at).toLocaleString()}</td>
                  <td className="border-b px-3 py-2">{baseline?.id === run.id ? 'Yes' : 'No'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-lg border p-4">
        <h3 className="text-sm font-semibold">Metric matrix</h3>
        {metricKeys.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">No primary metrics available to compare.</p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-md border">
            <table className="w-full min-w-[40rem] border-collapse text-sm">
              <thead>
                <tr className="bg-muted/30 text-left">
                  <th className="border-b px-3 py-2 font-medium">Metric</th>
                  {runs.map((run) => (
                    <th key={run.id} className="border-b px-3 py-2 font-medium text-right">
                      {shortId(run.id)}
                    </th>
                  ))}
                  <th className="border-b px-3 py-2 font-medium text-right">Best run</th>
                </tr>
              </thead>
              <tbody>
                {metricKeys.map((metricKey) => {
                  const values = runs.map((run) => metricsArrayToMap(run.summary).get(metricKey))
                  const higherIsBetter =
                    values.find((value) => typeof value?.higher_is_better === 'boolean')
                      ?.higher_is_better ?? true
                  const numeric = values
                    .map((value, index) => {
                      const metricValue = value?.value
                      return isNumericMetricValue(metricValue) ? { index, value: metricValue } : null
                    })
                    .filter((entry): entry is { index: number; value: number } => entry !== null)
                  const best =
                    numeric.length > 0
                      ? numeric.reduce((acc, cur) =>
                          higherIsBetter
                            ? cur.value > acc.value
                              ? cur
                              : acc
                            : cur.value < acc.value
                              ? cur
                              : acc,
                        )
                      : null

                  return (
                    <tr key={metricKey}>
                      <td className="border-b px-3 py-2">{metricKey}</td>
                      {values.map((value, index) => (
                        <td key={`${metricKey}-${runs[index].id}`} className="border-b px-3 py-2 text-right tabular-nums">
                          {value ? formatMetricValue(value.value) : '—'}
                        </td>
                      ))}
                      <td className="border-b px-3 py-2 text-right">
                        {best ? shortId(runs[best.index].id) : '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </article>
  )
}
