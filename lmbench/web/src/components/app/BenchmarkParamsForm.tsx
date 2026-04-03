import * as React from 'react'
import { useMutation } from '@tanstack/react-query'
import { Upload } from 'lucide-react'

import type { ParamFieldOut } from '@/lib/api/types'
import { lmbenchApi } from '@/lib/api/vtbench'
import { toastError, toastSuccess } from '@/lib/notify'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/app/Field'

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
  draft,
  setDraft,
  disabled,
}: {
  field: ParamFieldOut
  draft: string
  setDraft: (t: string) => void
  disabled?: boolean
}) {
  const label = `${field.label}${field.required ? ' *' : ''}`
  return (
    <Field label={label} description={field.hint || undefined}>
      <Textarea
        className="w-full font-mono text-xs"
        rows={4}
        value={draft}
        placeholder={field.placeholder ?? '{}'}
        onChange={(e) => setDraft(e.target.value)}
        disabled={disabled}
      />
    </Field>
  )
}

function FileOrPathField({
  field,
  value,
  onChange,
  disabled,
}: {
  field: ParamFieldOut
  value: unknown
  onChange: (path: string) => void
  disabled?: boolean
}) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const str = typeof value === 'string' ? value : ''

  const upload = useMutation({
    mutationFn: (file: File) => lmbenchApi.uploads.post(file),
    onSuccess: (data) => {
      onChange(data.path)
      toastSuccess('File uploaded')
    },
    onError: (e) => toastError(e, 'Upload failed'),
  })

  return (
    <div className="flex w-full min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
      <Input
        value={str}
        onChange={(e) => onChange(e.target.value)}
        placeholder={field.placeholder ?? 'Absolute path on the server'}
        className="w-full min-w-0 flex-1 font-mono text-xs"
        disabled={disabled}
      />
      <div className="flex shrink-0 items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          accept={field.accept ?? undefined}
          disabled={disabled}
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
          disabled={disabled || upload.isPending}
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
  jsonDrafts,
  setJsonDrafts,
  disabled = false,
}: {
  fields: ParamFieldOut[]
  params: Record<string, unknown>
  onChange: (next: Record<string, unknown>) => void
  jsonDrafts: Record<string, string>
  setJsonDrafts: React.Dispatch<React.SetStateAction<Record<string, string>>>
  disabled?: boolean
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
                  className="w-full"
                  value={typeof raw === 'string' ? raw : raw === undefined || raw === null ? '' : String(raw)}
                  onChange={(e) => set(e.target.value)}
                  placeholder={f.placeholder ?? undefined}
                  disabled={disabled}
                />
              </Field>
            )
          case 'number':
            return (
              <Field key={f.key} label={label} description={f.hint || undefined}>
                <Input
                  className="w-full"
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
                  disabled={disabled}
                />
              </Field>
            )
          case 'integer':
            return (
              <Field key={f.key} label={label} description={f.hint || undefined}>
                <Input
                  className="w-full"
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
                  disabled={disabled}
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
                    disabled={disabled}
                  />
                  <span className="text-sm text-muted-foreground">{raw ? 'Enabled' : 'Disabled'}</span>
                </div>
              </Field>
            )
          case 'json':
            return (
              <JsonParamField
                key={f.key}
                field={f}
                draft={jsonDrafts[f.key] ?? ''}
                setDraft={(t) => setJsonDrafts((prev) => ({ ...prev, [f.key]: t }))}
                disabled={disabled}
              />
            )
          case 'file':
            return (
              <Field key={f.key} label={label} description={f.hint || undefined}>
                <FileOrPathField field={f} value={raw} onChange={(p) => set(p)} disabled={disabled} />
              </Field>
            )
          default:
            return null
        }
      })}
    </div>
  )
}
