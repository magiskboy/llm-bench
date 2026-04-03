export type ApiErrorPayload =
  | { detail?: unknown; message?: string }
  | unknown

export class ApiError extends Error {
  status: number
  payload: ApiErrorPayload

  constructor(status: number, message: string, payload: ApiErrorPayload) {
    super(message)
    this.status = status
    this.payload = payload
  }
}

function tryGetMessage(payload: ApiErrorPayload): string | undefined {
  if (!payload || typeof payload !== 'object') return
  const anyPayload = payload as Record<string, unknown>
  if (typeof anyPayload.message === 'string' && anyPayload.message.trim()) return anyPayload.message
  if (typeof anyPayload.detail === 'string' && anyPayload.detail.trim()) return anyPayload.detail
  const detail = anyPayload.detail
  if (Array.isArray(detail) && detail[0] && typeof detail[0] === 'object') {
    const first = detail[0] as Record<string, unknown>
    if (first.msg) return String(first.msg)
  }
}

export async function apiFetch<T>(
  path: string,
  init?: RequestInit & { json?: unknown }
): Promise<T> {
  const { json, headers, ...rest } = init ?? {}

  const res = await fetch(path, {
    ...rest,
    headers: {
      ...(json ? { 'content-type': 'application/json' } : {}),
      ...(headers ?? {}),
    },
    body: json ? JSON.stringify(json) : rest.body,
  })

  const contentType = res.headers.get('content-type') ?? ''
  const isJson = contentType.includes('application/json')
  const payload = isJson ? await res.json().catch(() => undefined) : await res.text().catch(() => undefined)

  if (!res.ok) {
    const msg = tryGetMessage(payload) ?? `Request failed (${res.status})`
    throw new ApiError(res.status, msg, payload)
  }

  return payload as T
}

