import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import type { PipelineCreate, PipelineOut, UUID } from '@/lib/api/types'
import { lmbenchApi } from '@/lib/api/vtbench'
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

function truthyParam(v: unknown): boolean {
  if (typeof v === 'boolean') return v
  if (typeof v === 'string') return ['1', 'true', 'yes', 'y', 'on'].includes(v.trim().toLowerCase())
  return Boolean(v)
}

export function PipelineForm({
  initial,
  prefillFromPipeline,
  locked = false,
  onSaved,
  onCancel,
}: {
  initial?: PipelineOut
  /** When creating a pipeline, pre-fill fields (e.g. clone). Ignored if `initial` is set. */
  prefillFromPipeline?: PipelineOut
  /** Read-only: pipeline has at least one run (server also rejects updates). */
  locked?: boolean
  onSaved?: (pipeline: PipelineOut) => void
  onCancel?: () => void
}) {
  const qc = useQueryClient()
  const isEdit = Boolean(initial)

  const benchmarkTypes = useQuery({
    queryKey: qk.benchmarkTypes(),
    queryFn: lmbenchApi.benchmarkTypes.list,
  })

  const endpoints = useQuery({
    queryKey: qk.llmEndpoints(),
    queryFn: lmbenchApi.llmEndpoints.list,
  })

  const [form, setForm] = React.useState<PipelineCreate>(() => ({
    name: initial?.name ?? '',
    benchmark_type: initial?.benchmark_type ?? '',
    model: initial?.model ?? null,
    llm_endpoint_id: initial?.llm_endpoint_id ?? null,
    params: initial?.params ?? {},
  }))

  const endpointModels = useQuery({
    queryKey: form.llm_endpoint_id
      ? qk.llmEndpointModels(form.llm_endpoint_id)
      : ['llm-endpoints', 'none', 'models'],
    queryFn: () => lmbenchApi.llmEndpoints.listModels(form.llm_endpoint_id as UUID),
    enabled: Boolean(form.llm_endpoint_id),
  })

  /** Avoid re-seeding "new pipeline" defaults on every benchmarkTypes refetch (wipes endpoint/model). */
  const newPipelineDefaultsSeededRef = React.useRef(false)

  React.useEffect(() => {
    const list = benchmarkTypes.data
    if (initial) {
      newPipelineDefaultsSeededRef.current = true
      const bench = initial.benchmark_type ?? (list?.length ? list[0].id : '')
      setForm({
        name: initial.name ?? '',
        benchmark_type: bench,
        model: initial.model ?? null,
        llm_endpoint_id: initial.llm_endpoint_id ?? null,
        params: initial.params ?? {},
      })
    } else if (prefillFromPipeline) {
      newPipelineDefaultsSeededRef.current = true
      setForm({
        name: `Copy of ${prefillFromPipeline.name}`,
        benchmark_type: prefillFromPipeline.benchmark_type,
        model: prefillFromPipeline.model ?? null,
        llm_endpoint_id: prefillFromPipeline.llm_endpoint_id ?? null,
        params: prefillFromPipeline.params ?? {},
      })
    } else {
      if (!list?.length) return
      if (newPipelineDefaultsSeededRef.current) return
      newPipelineDefaultsSeededRef.current = true
      const bench = list[0].id
      const meta = list.find((t) => t.id === bench)
      const defaults = defaultParamsFromFields(meta?.param_fields ?? [])
      setForm({
        name: '',
        benchmark_type: bench,
        model: null,
        llm_endpoint_id: null,
        params: defaults,
      })
    }
  }, [initial, prefillFromPipeline, benchmarkTypes.data])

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
        model: form.model?.trim() ? form.model.trim() : null,
        llm_endpoint_id: form.llm_endpoint_id ?? null,
        params: paramsPayload,
      }
      if (isEdit && initial) return lmbenchApi.pipelines.patch(initial.id, payload)
      return lmbenchApi.pipelines.create(payload)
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

  const swebenchGenLlm =
    form.benchmark_type === 'swebench' && truthyParam(form.params?.generate_predictions_with_llm)
  const needsLlmEndpoint =
    form.benchmark_type === 'humaneval' ||
    form.benchmark_type === 'livebench' ||
    swebenchGenLlm
  const llmOk =
    !needsLlmEndpoint || (form.llm_endpoint_id != null && Boolean(form.model?.trim()))

  const canSubmit =
    !locked &&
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
    <div className="space-y-4">
      {locked ? (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-950 dark:text-amber-100">
          This pipeline has been run at least once and cannot be edited. Use <strong>Clone</strong> to create a
          new pipeline with the same settings.
        </div>
      ) : null}
      <div className="flex w-full min-w-0 flex-col space-y-4">
        <Field label="Name">
          <Input
            className="w-full"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            disabled={locked}
          />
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
            <div className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm text-muted-foreground">
              Loading benchmark types…
            </div>
          ) : benchmarkTypes.isError ? (
            <div className="w-full rounded-md border border-destructive/50 bg-transparent px-3 py-2 text-sm text-destructive">
              {String(benchmarkTypes.error)}
            </div>
          ) : !(benchmarkTypes.data ?? []).length ? (
            <div className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm text-muted-foreground">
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
              disabled={locked}
            >
              <SelectTrigger className="w-full min-w-0">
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
        {needsLlmEndpoint ? (
          <div className="space-y-4 rounded-lg border border-primary/20 bg-primary/5 p-4 dark:bg-primary/10">
            <p className="text-sm font-medium text-foreground">LLM for this benchmark</p>
            <p className="text-xs text-muted-foreground">
              HumanEval, LiveBench, and some SWE-bench runs need an endpoint and a chat <code className="rounded bg-muted px-1">model</code> id.
            </p>
            <Field
              label="LLM endpoint"
              description="OpenAI-compatible base URL configured under LLM endpoints."
            >
              <Select
                value={form.llm_endpoint_id ?? NO_LLM_ENDPOINT}
                onValueChange={(v) =>
                  setForm({
                    ...form,
                    llm_endpoint_id: v === NO_LLM_ENDPOINT ? null : (v as UUID),
                    model: v === NO_LLM_ENDPOINT ? null : form.model,
                  })
                }
                disabled={locked}
              >
                <SelectTrigger className="w-full min-w-0">
                  <SelectValue placeholder="Select an endpoint (required)" />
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
            <Field
              label="Inference model"
              description="Pick from the list when available, or type an id (must match the provider)."
              error={
                form.llm_endpoint_id && !form.model?.trim()
                  ? 'Required after choosing an endpoint.'
                  : null
              }
            >
              {form.llm_endpoint_id && endpointModels.isFetching ? (
                <p className="text-sm text-muted-foreground">Loading models from endpoint…</p>
              ) : null}
              {(endpointModels.data?.data ?? []).length > 0 ? (
                <select
                  className="mb-2 flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm ring-offset-background focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                  aria-label="Choose model from endpoint catalog"
                  value={(endpointModels.data?.data ?? []).some((m) => m.id === form.model) ? (form.model as string) : ''}
                  onChange={(e) => {
                    const v = e.target.value
                    setForm({ ...form, model: v.trim() ? v : null })
                  }}
                  disabled={locked || !form.llm_endpoint_id}
                >
                  <option value="">— Select model —</option>
                  {(endpointModels.data?.data ?? []).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.id}
                    </option>
                  ))}
                </select>
              ) : null}
              <Input
                className="w-full"
                list="pipeline-inference-model-datalist"
                value={form.model ?? ''}
                onChange={(e) => setForm({ ...form, model: e.target.value || null })}
                disabled={locked}
                placeholder={
                  (endpointModels.data?.data ?? []).length > 0
                    ? 'Or type a different model id…'
                    : 'e.g. gpt-4o-mini'
                }
              />
              <datalist id="pipeline-inference-model-datalist">
                {(endpointModels.data?.data ?? []).map((m) => (
                  <option key={m.id} value={m.id} />
                ))}
              </datalist>
              {form.llm_endpoint_id && endpointModels.isError ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  Could not load model list from the endpoint; enter a model id manually. ({String(endpointModels.error)})
                </p>
              ) : null}
            </Field>
          </div>
        ) : (
          <>
            <Field
              label="LLM endpoint"
              description={
                form.benchmark_type === 'swebench'
                  ? 'Required when “Generate predictions with pipeline LLM” is enabled; otherwise optional for eval-only runs (gold / predictions file).'
                  : 'Optional for benchmarks that do not invoke an LLM.'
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
                disabled={locked}
              >
                <SelectTrigger className="w-full min-w-0">
                  <SelectValue placeholder="Select an endpoint (optional)" />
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
            <Field
              label="Inference model"
              description="Set when this pipeline calls an LLM (e.g. enable SWE-bench “Generate predictions with pipeline LLM”)."
            >
              <Input
                className="w-full"
                list="pipeline-inference-model-datalist-optional"
                value={form.model ?? ''}
                onChange={(e) => setForm({ ...form, model: e.target.value || null })}
                disabled={locked}
                placeholder="e.g. gpt-4o-mini"
              />
              <datalist id="pipeline-inference-model-datalist-optional">
                {(endpointModels.data?.data ?? []).map((m) => (
                  <option key={m.id} value={m.id} />
                ))}
              </datalist>
              {form.llm_endpoint_id && endpointModels.isError ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  Could not load model list from the endpoint; enter a model id manually. ({String(endpointModels.error)})
                </p>
              ) : null}
            </Field>
          </>
        )}
        <div className="w-full space-y-4">
          <BenchmarkParamsForm
            fields={selectedSpec?.param_fields ?? []}
            params={(form.params ?? {}) as Record<string, unknown>}
            onChange={(next) => setForm({ ...form, params: next })}
            jsonDrafts={jsonDrafts}
            setJsonDrafts={setJsonDrafts}
            disabled={locked}
          />
        </div>
        <details className="group w-full rounded-lg border bg-card">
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
              disabled={locked}
            />
          </div>
        </details>
      </div>

      {!locked || onCancel ? (
        <div className="flex flex-wrap gap-2 border-t pt-4">
          {onCancel ? (
            <Button type="button" variant="outline" onClick={onCancel}>
              Cancel
            </Button>
          ) : null}
          {!locked ? (
            <Button onClick={() => mutation.mutate()} disabled={!canSubmit || mutation.isPending}>
              {mutation.isPending ? 'Saving…' : 'Save'}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
