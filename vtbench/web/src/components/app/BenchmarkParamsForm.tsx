import * as React from 'react'
import { useMutation } from '@tanstack/react-query'
import { Upload } from 'lucide-react'

import type { ParamFieldOut } from '@/lib/api/types'
import { vtbenchApi } from '@/lib/api/vtbench'
import { toastError, toastSuccess } from '@/lib/notify'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/app/Field'

function formatJsonField(v: unknown): string {
  if (v === undefined || v === null) return ''
  if (typeof v === 'string') return v
  try {
    return JSON.stringify(v, null, 2)
  } catch {
    return String(v)
  }
}

function patchParams(
  params: Record<string, unknown>,
  key: string,
  value: unknown,
): Record<string, unknown> {
  const next = { ...params }
  if (value === undefined) {
    delete next[key]
  } else {
    next[key] = value
  }
  return next
}

function JsonParamField({
  field,
  raw,
  set,
}: {
  field: ParamFieldOut
  raw: unknown
  set: (v: unknown) => void
}) {
  const [err, setErr] = React.useState<string | null>(null)
  const label = `${field.label}${field.required ? ' *' : ''}`
  return (
    <Field label={label} description={field.hint || undefined} error={err}>
      <Textarea
        className="font-mono text-xs"
        rows={4}
        value={formatJsonField(raw)}
        placeholder={field.placeholder ?? '{}'}
        onChange={(e) => {
          const t = e.target.value
          if (t.trim() === '') {
            setErr(null)
            set(undefined)
            return
          }
          try {
            set(JSON.parse(t))
            setErr(null)
          } catch {
            setErr('Invalid JSON')
          }
        }}
      />
    </Field>
  )
}

function FileOrPathField({
  field,
  value,
  onChange,
}: {
  field: ParamFieldOut
  value: unknown
  onChange: (path: string) => void
}) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const str = typeof value === 'string' ? value : ''

  const upload = useMutation({
    mutationFn: (file: File) => vtbenchApi.uploads.post(file),
    onSuccess: (data) => {
      onChange(data.path)
      toastSuccess('File uploaded')
    },
    onError: (e) => toastError(e, 'Upload failed'),
  })

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <Input
        value={str}
        onChange={(e) => onChange(e.target.value)}
        placeholder={field.placeholder ?? 'Absolute path on the server'}
        className="min-w-0 flex-1 font-mono text-xs"
      />
      <div className="flex shrink-0 items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          accept={field.accept ?? undefined}
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) upload.mutate(file)
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={upload.isPending}
          className="gap-1.5"
          onClick={() => inputRef.current?.click()}
        >
          <Upload className="h-3.5 w-3.5" />
          {upload.isPending ? 'Uploading…' : 'Upload'}
        </Button>
      </div>
    </div>
  )
}

export function BenchmarkParamsForm({
  fields,
  params,
  onChange,
}: {
  fields: ParamFieldOut[]
  params: Record<string, unknown>
  onChange: (next: Record<string, unknown>) => void
}) {
  if (!fields.length) {
    return (
      <p className="text-sm text-muted-foreground">
        No structured fields defined for this benchmark; use advanced JSON below.
      </p>
    )
  }

  return (
    <div className="space-y-4">
      {fields.map((f) => {
        const raw = params[f.key]
        const label = `${f.label}${f.required ? ' *' : ''}`

        const set = (v: unknown) => onChange(patchParams(params, f.key, v))

        switch (f.kind) {
          case 'text':
            return (
              <Field key={f.key} label={label} description={f.hint || undefined}>
                <Input
                  value={typeof raw === 'string' ? raw : raw === undefined || raw === null ? '' : String(raw)}
                  onChange={(e) => set(e.target.value)}
                  placeholder={f.placeholder ?? undefined}
                />
              </Field>
            )
          case 'number':
            return (
              <Field key={f.key} label={label} description={f.hint || undefined}>
                <Input
                  type="number"
                  step="any"
                  min={f.min_value ?? undefined}
                  max={f.max_value ?? undefined}
                  value={raw === undefined || raw === null ? '' : String(raw)}
                  onChange={(e) => {
                    const t = e.target.value
                    if (t === '') {
                      set(undefined)
                      return
                    }
                    const n = Number(t)
                    if (!Number.isNaN(n)) set(n)
                  }}
                  placeholder={f.placeholder ?? undefined}
                />
              </Field>
            )
          case 'integer':
            return (
              <Field key={f.key} label={label} description={f.hint || undefined}>
                <Input
                  type="number"
                  step={1}
                  min={f.min_value ?? undefined}
                  max={f.max_value ?? undefined}
                  value={raw === undefined || raw === null ? '' : String(raw)}
                  onChange={(e) => {
                    const t = e.target.value
                    if (t === '') {
                      set(undefined)
                      return
                    }
                    const n = parseInt(t, 10)
                    if (!Number.isNaN(n)) set(n)
                  }}
                  placeholder={f.placeholder ?? undefined}
                />
              </Field>
            )
          case 'boolean':
            return (
              <Field key={f.key} label={label} description={f.hint || undefined}>
                <div className="flex items-center gap-2">
                  <Checkbox
                    checked={Boolean(raw)}
                    onCheckedChange={(c) => set(c === true)}
                  />
                  <span className="text-sm text-muted-foreground">{raw ? 'Enabled' : 'Disabled'}</span>
                </div>
              </Field>
            )
          case 'json':
            return <JsonParamField key={f.key} field={f} raw={raw} set={set} />
          case 'file':
            return (
              <Field key={f.key} label={label} description={f.hint || undefined}>
                <FileOrPathField field={f} value={raw} onChange={(p) => set(p)} />
              </Field>
            )
          default:
            return null
        }
      })}
    </div>
  )
}
