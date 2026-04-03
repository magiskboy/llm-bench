import type { ParamFieldOut } from '@/lib/api/types'

/** Pretty-print a value for JSON param draft fields (same as form display). */
export function formatJsonParamValue(v: unknown): string {
  if (v === undefined || v === null) return ''
  if (typeof v === 'string') return v
  try {
    return JSON.stringify(v, null, 2)
  } catch {
    return String(v)
  }
}

export function defaultParamsFromFields(fields: ParamFieldOut[]): Record<string, unknown> {
  const o: Record<string, unknown> = {}
  for (const f of fields) {
    if (f.default !== undefined) o[f.key] = f.default
  }
  return o
}

function nonEmptyParamValue(v: unknown): boolean {
  if (v === undefined || v === null) return false
  if (typeof v === 'string' && !v.trim()) return false
  return true
}

/**
 * Validates required param fields. For HumanEval, `problem_file` may be satisfied by the legacy
 * pair `input_file` + `groundtruth_file` so older pipelines remain editable.
 */
export function paramsSatisfySchema(
  fields: ParamFieldOut[],
  params: Record<string, unknown>,
  benchmarkId?: string,
): boolean {
  if (benchmarkId === 'humaneval') {
    const datasetOk =
      nonEmptyParamValue(params.problem_file) ||
      (nonEmptyParamValue(params.input_file) && nonEmptyParamValue(params.groundtruth_file))
    if (!datasetOk) return false
  }
  for (const f of fields) {
    if (!f.required) continue
    if (benchmarkId === 'humaneval' && f.key === 'problem_file') continue
    const v = params[f.key]
    if (v === undefined || v === null) return false
    if (typeof v === 'string' && !v.trim()) return false
  }
  return true
}

/** Merge typed JSON field drafts into params; parse only at save time. */
export function mergeJsonDraftsIntoParams(
  fields: ParamFieldOut[],
  base: Record<string, unknown>,
  jsonDrafts: Record<string, string>,
): { ok: true; params: Record<string, unknown> } | { ok: false; error: string } {
  const next: Record<string, unknown> = { ...base }
  for (const f of fields) {
    if (f.kind !== 'json') continue
    const key = f.key
    const text = jsonDrafts[key]
    if (text === undefined) continue
    const trimmed = text.trim()
    if (trimmed === '') {
      delete next[key]
      continue
    }
    try {
      next[key] = JSON.parse(text)
    } catch {
      return { ok: false, error: `Invalid JSON in "${f.label}" (${key})` }
    }
  }
  return { ok: true, params: next }
}

/** Signature of JSON-backed param values from `params` (for syncing drafts when server/advanced editor updates). */
export function jsonParamValuesSignature(
  fields: ParamFieldOut[],
  params: Record<string, unknown>,
): string {
  const parts: string[] = []
  for (const f of fields) {
    if (f.kind === 'json') {
      parts.push(`${f.key}:${JSON.stringify(params[f.key] ?? null)}`)
    }
  }
  return parts.join('|')
}

/** Drop empty optional fields so adapter `.get` defaults apply on the worker. */
export function pruneOptionalEmptyParams(
  fields: ParamFieldOut[],
  params: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...params }
  for (const f of fields) {
    if (f.required) continue
    const v = out[f.key]
    if (v === undefined || v === null) {
      delete out[f.key]
      continue
    }
    if (typeof v === 'string' && v.trim() === '') delete out[f.key]
  }
  return out
}
