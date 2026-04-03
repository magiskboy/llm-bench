import type { PipelineRunOut, PrimaryMetricOut, UUID } from '@/lib/api/types'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function parseRunIdsFromSearch(raw: unknown): UUID[] {
  if (typeof raw !== 'string' || !raw.trim()) return []
  const ids = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return ids.filter((id) => UUID_RE.test(id)) as UUID[]
}

export function formatMetricValue(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (Number.isInteger(value)) return String(value)
    const t = value.toFixed(6).replace(/\.?0+$/, '')
    return t === '-0' ? '0' : t
  }
  if (value === null || value === undefined) return '—'
  return String(value)
}

export function metricsArrayToMap(summary: PipelineRunOut['summary']): Map<string, PrimaryMetricOut & { index: number }> {
  const out = new Map<string, PrimaryMetricOut & { index: number }>()
  if (!summary || !Array.isArray(summary.primary_metrics)) return out
  summary.primary_metrics.forEach((m, index) => {
    const key = typeof m?.key === 'string' && m.key.trim() ? m.key : `metric_${index}`
    out.set(key, { ...m, index, key })
  })
  return out
}

export function unionMetricKeys(runs: PipelineRunOut[]): string[] {
  const set = new Set<string>()
  for (const r of runs) {
    const m = metricsArrayToMap(r.summary)
    for (const k of m.keys()) set.add(k)
  }
  return [...set].sort((a, b) => a.localeCompare(b))
}

export function isNumericMetricValue(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

/** Positive delta = run value is higher than baseline. */
export function deltaSignForGood(
  delta: number,
  higherIsBetter: boolean | undefined,
): 'good' | 'bad' | 'neutral' {
  if (delta === 0 || Number.isNaN(delta)) return 'neutral'
  const higher = delta > 0
  if (higherIsBetter === false) {
    return higher ? 'bad' : 'good'
  }
  if (higherIsBetter === true) {
    return higher ? 'good' : 'bad'
  }
  return 'neutral'
}

export function runsToTsv(
  metricKeys: string[],
  runList: PipelineRunOut[],
  getCell: (run: PipelineRunOut, key: string) => string,
): string {
  const header = ['metric', ...runList.map((r) => r.id)].join('\t')
  const lines = metricKeys.map((key) => [key, ...runList.map((r) => getCell(r, key))].join('\t'))
  return [header, ...lines].join('\n')
}
