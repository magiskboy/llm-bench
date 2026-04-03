import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import type { PipelineCreate, PipelineOut, UUID } from '@/lib/api/types'
import { vtbenchApi } from '@/lib/api/vtbench'
import {
  defaultParamsFromFields,
  formatJsonParamValue,
  jsonParamValuesSignature,
  mergeJsonDraftsIntoParams,
  paramsSatisfySchema,
  pruneOptionalEmptyParams,
} from '@/lib/benchmarkParams'
import { qk } from '@/lib/queryKeys'
import { toastError, toastSuccess } from '@/lib/notify'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { BenchmarkParamsForm } from '@/components/app/BenchmarkParamsForm'
import { Field, HintTrigger } from '@/components/app/Field'
import { JsonEditor } from '@/components/app/JsonEditor'

/** Radix Select disallows empty string on SelectItem; map this to null in form state. */
const NO_LLM_ENDPOINT = '__none__'

export function PipelineForm({
  initial,
  onSaved,
  onCancel,
}: {
  initial?: PipelineOut
  onSaved?: (pipeline: PipelineOut) => void
  onCancel?: () => void
}) {
  const qc = useQueryClient()
  const isEdit = Boolean(initial)

  const benchmarkTypes = useQuery({
    queryKey: qk.benchmarkTypes(),
    queryFn: vtbenchApi.benchmarkTypes.list,
  })

  const endpoints = useQuery({
    queryKey: qk.llmEndpoints(),
    queryFn: vtbenchApi.llmEndpoints.list,
  })

  const [form, setForm] = React.useState<PipelineCreate>(() => ({
    name: initial?.name ?? '',
    benchmark_type: initial?.benchmark_type ?? '',
    llm_endpoint_id: initial?.llm_endpoint_id ?? null,
    params: initial?.params ?? {},
  }))

  React.useEffect(() => {
    const list = benchmarkTypes.data
    const bench = initial?.benchmark_type ?? (list?.length ? list[0].id : '')
    const meta = list?.find((t) => t.id === bench)
    const defaults = defaultParamsFromFields(meta?.param_fields ?? [])
    setForm({
      name: initial?.name ?? '',
      benchmark_type: bench,
      llm_endpoint_id: initial?.llm_endpoint_id ?? null,
      params: initial ? (initial.params ?? {}) : defaults,
    })
  }, [initial, benchmarkTypes.data])

  const selectedSpec = (benchmarkTypes.data ?? []).find((t) => t.id === form.benchmark_type)
  const paramFields = React.useMemo(() => {
    const spec = (benchmarkTypes.data ?? []).find((t) => t.id === form.benchmark_type)
    return spec?.param_fields ?? []
  }, [benchmarkTypes.data, form.benchmark_type])

  const [jsonDrafts, setJsonDrafts] = React.useState<Record<string, string>>({})

  const jsonSig = React.useMemo(
    () => jsonParamValuesSignature(paramFields, form.params ?? {}),
    [paramFields, form.params],
  )

  React.useEffect(() => {
    const next: Record<string, string> = {}
    for (const f of paramFields) {
      if (f.kind === 'json') {
        next[f.key] = formatJsonParamValue(form.params?.[f.key])
      }
    }
    setJsonDrafts(next)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- resync when JSON values in `params` change (load / advanced JSON / benchmark)
  }, [jsonSig])

  const mergedParamsResult = React.useMemo(
    () => mergeJsonDraftsIntoParams(paramFields, form.params ?? {}, jsonDrafts),
    [paramFields, form.params, jsonDrafts],
  )

  const mutation = useMutation({
    mutationFn: async (): Promise<PipelineOut> => {
      const fields = selectedSpec?.param_fields ?? []
      const merged = mergeJsonDraftsIntoParams(fields, form.params ?? {}, jsonDrafts)
      if (!merged.ok) {
        throw new Error(merged.error)
      }
      const rawParams = merged.params
      const paramsPayload =
        fields.length > 0 ? pruneOptionalEmptyParams(fields, rawParams) : rawParams
      const payload: PipelineCreate = {
        name: form.name.trim(),
        benchmark_type: form.benchmark_type.trim(),
        llm_endpoint_id: form.llm_endpoint_id ?? null,
        params: paramsPayload,
      }
      if (isEdit && initial) return vtbenchApi.pipelines.patch(initial.id, payload)
      return vtbenchApi.pipelines.create(payload)
    },
    onSuccess: async (data) => {
      await qc.invalidateQueries({ queryKey: qk.pipelines() })
      if (isEdit && initial) {
        await qc.invalidateQueries({ queryKey: qk.pipeline(initial.id) })
      }
      toastSuccess(isEdit ? 'Pipeline updated' : 'Pipeline created')
      onSaved?.(data)
    },
    onError: (e) => toastError(e, 'Failed to save pipeline'),
  })

  const paramsOk =
    !selectedSpec?.param_fields?.length ||
    (mergedParamsResult.ok
      ? paramsSatisfySchema(
          selectedSpec.param_fields,
          mergedParamsResult.params,
          selectedSpec.id,
        )
      : true)

  const humanevalNeedsLlm = selectedSpec?.id === 'humaneval'
  const llmOk = !humanevalNeedsLlm || form.llm_endpoint_id != null

  const canSubmit =
    form.name.trim() &&
    form.benchmark_type.trim() &&
    !benchmarkTypes.isLoading &&
    !benchmarkTypes.isError &&
    paramsOk &&
    llmOk

  const catalogIds = React.useMemo(
    () => new Set((benchmarkTypes.data ?? []).map((t) => t.id)),
    [benchmarkTypes.data],
  )
  const legacyBenchmarkType =
    form.benchmark_type && !catalogIds.has(form.benchmark_type) ? form.benchmark_type : null
  const benchmarkSelectValue = form.benchmark_type || (benchmarkTypes.data?.[0]?.id ?? '')

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        Define how a benchmark run will be executed.
      </p>

      <div className="space-y-4">
        <Field label="Name">
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field
          label="Benchmark type"
          description={
            selectedSpec?.description ??
            (legacyBenchmarkType
              ? `Legacy value "${legacyBenchmarkType}" is not in the current catalog; pick a supported type or save to normalize.`
              : 'Select a benchmark adapter.')
          }
        >
          {benchmarkTypes.isLoading ? (
            <div className="rounded-md border border-input bg-transparent px-3 py-2 text-sm text-muted-foreground">
              Loading benchmark types…
            </div>
          ) : benchmarkTypes.isError ? (
            <div className="rounded-md border border-destructive/50 bg-transparent px-3 py-2 text-sm text-destructive">
              {String(benchmarkTypes.error)}
            </div>
          ) : !(benchmarkTypes.data ?? []).length ? (
            <div className="rounded-md border border-input bg-transparent px-3 py-2 text-sm text-muted-foreground">
              No benchmark types available from the server.
            </div>
          ) : (
            <Select
              value={benchmarkSelectValue}
              onValueChange={(v) => {
                const meta = benchmarkTypes.data?.find((t) => t.id === v)
                setForm({
                  ...form,
                  benchmark_type: v,
                  params: defaultParamsFromFields(meta?.param_fields ?? []),
                })
              }}
            >
              <SelectTrigger className="w-full max-w-xl">
                <SelectValue placeholder="Select benchmark type" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectLabel>Benchmarks</SelectLabel>
                  {legacyBenchmarkType ? (
                    <SelectItem value={legacyBenchmarkType}>
                      {legacyBenchmarkType} (legacy)
                    </SelectItem>
                  ) : null}
                  {(benchmarkTypes.data ?? []).map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          )}
        </Field>
        {selectedSpec && (selectedSpec.inputs_description || selectedSpec.outputs_description) ? (
          <div className="flex max-w-3xl items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-sm">
            <span className="font-medium">Benchmark I/O</span>
            <HintTrigger aria-label="Benchmark inputs and outputs">
              <div className="space-y-2">
                {selectedSpec.inputs_description ? (
                  <div>
                    <div className="font-medium">Inputs</div>
                    <p className="text-xs opacity-90">{selectedSpec.inputs_description}</p>
                  </div>
                ) : null}
                {selectedSpec.outputs_description ? (
                  <div>
                    <div className="font-medium">Outputs</div>
                    <p className="text-xs opacity-90">{selectedSpec.outputs_description}</p>
                  </div>
                ) : null}
              </div>
            </HintTrigger>
          </div>
        ) : null}
        <Field
          label="LLM endpoint"
          description={
            humanevalNeedsLlm
              ? 'Required for HumanEval: completions are generated by calling this endpoint during the run.'
              : 'Optional. If omitted, pipeline must define its own provider config in params (not used by HumanEval).'
          }
        >
          <Select
            value={form.llm_endpoint_id ?? NO_LLM_ENDPOINT}
            onValueChange={(v) =>
              setForm({
                ...form,
                llm_endpoint_id: v === NO_LLM_ENDPOINT ? null : (v as UUID),
              })
            }
          >
            <SelectTrigger className="w-full max-w-xl">
              <SelectValue
                placeholder={humanevalNeedsLlm ? 'Select an endpoint (required)' : 'Select an endpoint (optional)'}
              />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel>Endpoints</SelectLabel>
                <SelectItem value={NO_LLM_ENDPOINT}>(none)</SelectItem>
                {(endpoints.data ?? []).map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <div className="text-sm font-medium">Benchmark parameters</div>
            <HintTrigger aria-label="About benchmark parameters">
              Required and optional fields depend on the benchmark type. Uploads are stored on the server path
              returned by the API (shared with workers when using Docker volumes).
            </HintTrigger>
          </div>
          <BenchmarkParamsForm
            fields={selectedSpec?.param_fields ?? []}
            params={(form.params ?? {}) as Record<string, unknown>}
            onChange={(next) => setForm({ ...form, params: next })}
            jsonDrafts={jsonDrafts}
            setJsonDrafts={setJsonDrafts}
          />
        </div>
        <details className="group max-w-4xl rounded-lg border bg-card">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3 py-2 text-sm font-medium select-none [&::-webkit-details-marker]:hidden">
            <span className="flex-1">Advanced: full params JSON</span>
            <HintTrigger aria-label="About advanced JSON">
              Merges with the fields above (same keys). Use for extra adapter keys not shown in the form.
            </HintTrigger>
          </summary>
          <div className="border-t p-3">
            <JsonEditor
              value={(form.params ?? {}) as Record<string, unknown>}
              onChange={(next) => setForm({ ...form, params: next })}
            />
          </div>
        </details>
      </div>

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
