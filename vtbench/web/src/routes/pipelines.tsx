import * as React from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Play, Plus, Trash2 } from 'lucide-react'

import type { PipelineCreate, PipelineOut, UUID } from '@/lib/api/types'
import { vtbenchApi } from '@/lib/api/vtbench'
import {
  defaultParamsFromFields,
  paramsSatisfySchema,
  pruneOptionalEmptyParams,
} from '@/lib/benchmarkParams'
import { qk } from '@/lib/queryKeys'
import { toastError, toastSuccess } from '@/lib/notify'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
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

function PipelineDialog({
  open,
  onOpenChange,
  initial,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  initial?: PipelineOut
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
  }, [initial, open, benchmarkTypes.data])

  const selectedSpec = (benchmarkTypes.data ?? []).find((t) => t.id === form.benchmark_type)

  const mutation = useMutation({
    mutationFn: async () => {
      const fields = selectedSpec?.param_fields ?? []
      const rawParams = form.params ?? {}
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
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.pipelines() })
      toastSuccess(isEdit ? 'Pipeline updated' : 'Pipeline created')
      onOpenChange(false)
    },
    onError: (e) => toastError(e, 'Failed to save pipeline'),
  })

  const paramsOk =
    !selectedSpec?.param_fields?.length ||
    paramsSatisfySchema(selectedSpec.param_fields, form.params ?? {})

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
  const benchmarkSelectValue =
    form.benchmark_type || (benchmarkTypes.data?.[0]?.id ?? '')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Edit pipeline' : 'New pipeline'}</DialogTitle>
          <DialogDescription>Define how a benchmark run will be executed.</DialogDescription>
        </DialogHeader>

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
                <SelectTrigger className="w-full">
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
            <div className="flex items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-sm">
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
              <SelectTrigger className="w-full">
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
            />
          </div>
          <details className="group rounded-lg border bg-card">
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

        <DialogFooter>
          <Button
            onClick={() => mutation.mutate()}
            disabled={!canSubmit || mutation.isPending}
          >
            {mutation.isPending ? 'Saving…' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export const Route = createFileRoute('/pipelines')({
  component: PipelinesPage,
})

function PipelinesPage() {
  const qc = useQueryClient()
  const [q, setQ] = React.useState('')
  const [dialogOpen, setDialogOpen] = React.useState(false)
  const [editing, setEditing] = React.useState<PipelineOut | undefined>(undefined)

  const pipelines = useQuery({
    queryKey: qk.pipelines(),
    queryFn: vtbenchApi.pipelines.list,
  })

  const endpoints = useQuery({
    queryKey: qk.llmEndpoints(),
    queryFn: vtbenchApi.llmEndpoints.list,
  })

  const deleteMutation = useMutation({
    mutationFn: (id: UUID) => vtbenchApi.pipelines.delete(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.pipelines() })
      toastSuccess('Pipeline deleted')
    },
    onError: (e) => toastError(e, 'Failed to delete pipeline'),
  })

  const startRunMutation = useMutation({
    mutationFn: (pipelineId: UUID) => vtbenchApi.pipelines.startRun(pipelineId),
    onSuccess: async (data) => {
      toastSuccess('Run enqueued')
      await qc.invalidateQueries({ queryKey: qk.runs(50) })
      qc.setQueryData(qk.run(data.run_id), undefined)
    },
    onError: (e) => toastError(e, 'Failed to start run'),
  })

  const endpointNameById = React.useMemo(() => {
    const map = new Map<UUID, string>()
    for (const e of endpoints.data ?? []) map.set(e.id, e.name)
    return map
  }, [endpoints.data])

  const filtered = (pipelines.data ?? []).filter((p) => {
    const s = q.trim().toLowerCase()
    if (!s) return true
    return (
      p.name.toLowerCase().includes(s) ||
      p.benchmark_type.toLowerCase().includes(s) ||
      String(p.llm_endpoint_id ?? '').toLowerCase().includes(s)
    )
  })

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-2xl font-semibold tracking-tight">Pipelines</div>
          <div className="mt-1 text-sm text-muted-foreground">
            Create pipelines and start benchmark runs.
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Input
            placeholder="Search…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="w-full sm:w-64"
          />
          <Button
            onClick={() => {
              setEditing(undefined)
              setDialogOpen(true)
            }}
          >
            <Plus className="h-4 w-4" />
            New
          </Button>
        </div>
      </div>

      <div className="rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Benchmark</TableHead>
              <TableHead>Endpoint</TableHead>
              <TableHead className="w-[1%] text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pipelines.isLoading ? (
              <TableRow>
                <TableCell colSpan={4} className="py-6 text-muted-foreground">
                  Loading…
                </TableCell>
              </TableRow>
            ) : pipelines.isError ? (
              <TableRow>
                <TableCell colSpan={4} className="py-6 text-destructive">
                  {String(pipelines.error)}
                </TableCell>
              </TableRow>
            ) : filtered.length ? (
              filtered.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="font-medium">
                    <Link to="/pipelines/$pipelineId" params={{ pipelineId: p.id }}>
                      {p.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">{p.benchmark_type}</Badge>
                  </TableCell>
                  <TableCell className="max-w-[260px] truncate text-muted-foreground">
                    {p.llm_endpoint_id ? endpointNameById.get(p.llm_endpoint_id) ?? p.llm_endpoint_id : '(none)'}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => startRunMutation.mutate(p.id)}
                        disabled={startRunMutation.isPending}
                      >
                        <Play className="h-4 w-4" />
                        Run
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => {
                          setEditing(p)
                          setDialogOpen(true)
                        }}
                        aria-label="Edit"
                      >
                        Edit
                      </Button>

                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Delete"
                            disabled={deleteMutation.isPending}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Delete pipeline?</AlertDialogTitle>
                            <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction
                              variant="destructive"
                              onClick={() => deleteMutation.mutate(p.id)}
                            >
                              Delete
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">
                  No pipelines yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <PipelineDialog open={dialogOpen} onOpenChange={setDialogOpen} initial={editing} />
    </div>
  )
}
