import type { ParamFieldOut } from '@/lib/api/types'

export function defaultParamsFromFields(fields: ParamFieldOut[]): Record<string, unknown> {
  const o: Record<string, unknown> = {}
  for (const f of fields) {
    if (f.default !== undefined) o[f.key] = f.default
  }
  return o
}

export function paramsSatisfySchema(
  fields: ParamFieldOut[],
  params: Record<string, unknown>,
): boolean {
  for (const f of fields) {
    if (!f.required) continue
    const v = params[f.key]
    if (v === undefined || v === null) return false
    if (typeof v === 'string' && !v.trim()) return false
  }
  return true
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
