import * as React from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'

import type { LLMEndpointCreate, LLMEndpointOut } from '@/lib/api/types'
import { lmbenchApi } from '@/lib/api/vtbench'
import { qk } from '@/lib/queryKeys'
import { toastError, toastSuccess } from '@/lib/notify'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/app/Field'
import { KeyValueEditor } from '@/components/app/KeyValueEditor'

export function EndpointForm({
  initial,
  onSaved,
  onCancel,
}: {
  initial?: LLMEndpointOut
  onSaved?: (e: LLMEndpointOut) => void
  onCancel?: () => void
}) {
  const qc = useQueryClient()
  const isEdit = Boolean(initial)

  const [form, setForm] = React.useState<LLMEndpointCreate>(() => ({
    name: initial?.name ?? '',
    base_url: initial?.base_url ?? '',
    model: initial?.model ?? '',
    api_key: initial?.api_key ?? '',
    timeout_seconds: initial?.timeout_seconds ?? 120,
    extra_headers: initial?.extra_headers ?? {},
  }))

  React.useEffect(() => {
    setForm({
      name: initial?.name ?? '',
      base_url: initial?.base_url ?? '',
      model: initial?.model ?? '',
      api_key: initial?.api_key ?? '',
      timeout_seconds: initial?.timeout_seconds ?? 120,
      extra_headers: initial?.extra_headers ?? {},
    })
  }, [initial])

  const mutation = useMutation({
    mutationFn: async () => {
      const payload: LLMEndpointCreate = {
        name: form.name.trim(),
        base_url: form.base_url.trim(),
        model: form.model.trim(),
        api_key: form.api_key?.trim() ? form.api_key.trim() : null,
        timeout_seconds: Number(form.timeout_seconds ?? 120),
        extra_headers: form.extra_headers ?? {},
      }
      if (isEdit && initial) return lmbenchApi.llmEndpoints.patch(initial.id, payload)
      return lmbenchApi.llmEndpoints.create(payload)
    },
    onSuccess: async (data) => {
      await qc.invalidateQueries({ queryKey: qk.llmEndpoints() })
      if (initial) await qc.invalidateQueries({ queryKey: qk.llmEndpoint(initial.id) })
      toastSuccess(isEdit ? 'Endpoint updated' : 'Endpoint created')
      onSaved?.(data)
    },
    onError: (e) => toastError(e, 'Failed to save endpoint'),
  })

  const canSubmit = Boolean(form.name.trim() && form.base_url.trim() && form.model.trim())

  return (
    <div className="space-y-4">
      <Field label="Name">
        <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      </Field>
      <Field label="Base URL" description="Example: https://api.openai.com/v1">
        <Input value={form.base_url} onChange={(e) => setForm({ ...form, base_url: e.target.value })} />
      </Field>
      <Field label="Model" description="Example: gpt-4.1-mini or your provider model name">
        <Input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} />
      </Field>
      <Field label="API key" description="Optional. Stored by backend.">
        <Input
          value={form.api_key ?? ''}
          onChange={(e) => setForm({ ...form, api_key: e.target.value })}
          placeholder="sk-..."
        />
      </Field>
      <Field label="Timeout (seconds)">
        <Input
          type="number"
          value={String(form.timeout_seconds ?? 120)}
          onChange={(e) => setForm({ ...form, timeout_seconds: Number(e.target.value) })}
          min={1}
          max={3600}
        />
      </Field>
      <Field label="Extra headers" description="Added to requests to the endpoint.">
        <KeyValueEditor
          value={form.extra_headers as Record<string, string>}
          onChange={(next) => setForm({ ...form, extra_headers: next })}
        />
      </Field>

      <div className="flex flex-wrap gap-2 border-t pt-4">
        {onCancel ? (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
        <Button onClick={() => mutation.mutate()} disabled={!canSubmit || mutation.isPending}>
          {mutation.isPending ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </div>
  )
}
