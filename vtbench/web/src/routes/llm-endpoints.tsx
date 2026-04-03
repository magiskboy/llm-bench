import * as React from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Trash2 } from 'lucide-react'

import type { LLMEndpointCreate, LLMEndpointOut, UUID } from '@/lib/api/types'
import { vtbenchApi } from '@/lib/api/vtbench'
import { qk } from '@/lib/queryKeys'
import { toastError, toastSuccess } from '@/lib/notify'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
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
import { Field } from '@/components/app/Field'
import { KeyValueEditor } from '@/components/app/KeyValueEditor'

function EndpointDialog({
  open,
  onOpenChange,
  initial,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  initial?: LLMEndpointOut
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
  }, [initial, open])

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
      if (isEdit && initial) return vtbenchApi.llmEndpoints.patch(initial.id, payload)
      return vtbenchApi.llmEndpoints.create(payload)
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.llmEndpoints() })
      toastSuccess(isEdit ? 'Endpoint updated' : 'Endpoint created')
      onOpenChange(false)
    },
    onError: (e) => toastError(e, 'Failed to save endpoint'),
  })

  const canSubmit = form.name.trim() && form.base_url.trim() && form.model.trim()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Edit endpoint' : 'New endpoint'}</DialogTitle>
          <DialogDescription>Configure a backend LLM endpoint used by pipelines.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <Field label="Name">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="Base URL" description="Example: https://api.openai.com/v1">
            <Input
              value={form.base_url}
              onChange={(e) => setForm({ ...form, base_url: e.target.value })}
            />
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

export const Route = createFileRoute('/llm-endpoints')({
  component: LlmEndpointsPage,
})

function LlmEndpointsPage() {
  const qc = useQueryClient()
  const [q, setQ] = React.useState('')
  const [dialogOpen, setDialogOpen] = React.useState(false)
  const [editing, setEditing] = React.useState<LLMEndpointOut | undefined>(undefined)

  const endpoints = useQuery({
    queryKey: qk.llmEndpoints(),
    queryFn: vtbenchApi.llmEndpoints.list,
  })

  const deleteMutation = useMutation({
    mutationFn: (id: UUID) => vtbenchApi.llmEndpoints.delete(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.llmEndpoints() })
      toastSuccess('Endpoint deleted')
    },
    onError: (e) => toastError(e, 'Failed to delete endpoint'),
  })

  const filtered = (endpoints.data ?? []).filter((e) => {
    const s = q.trim().toLowerCase()
    if (!s) return true
    return (
      e.name.toLowerCase().includes(s) ||
      e.base_url.toLowerCase().includes(s) ||
      e.model.toLowerCase().includes(s)
    )
  })

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-2xl font-semibold tracking-tight">LLM Endpoints</div>
          <div className="mt-1 text-sm text-muted-foreground">
            Manage upstream model providers used by pipelines.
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
              <TableHead>Base URL</TableHead>
              <TableHead>Model</TableHead>
              <TableHead className="w-[1%] text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {endpoints.isLoading ? (
              <TableRow>
                <TableCell colSpan={4} className="py-6 text-muted-foreground">
                  Loading…
                </TableCell>
              </TableRow>
            ) : endpoints.isError ? (
              <TableRow>
                <TableCell colSpan={4} className="py-6 text-destructive">
                  {String(endpoints.error)}
                </TableCell>
              </TableRow>
            ) : filtered.length ? (
              filtered.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="font-medium">{e.name}</TableCell>
                  <TableCell className="max-w-[320px] truncate">{e.base_url}</TableCell>
                  <TableCell>{e.model}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => {
                          setEditing(e)
                          setDialogOpen(true)
                        }}
                        aria-label="Edit"
                      >
                        <Pencil className="h-4 w-4" />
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
                            <AlertDialogTitle>Delete endpoint?</AlertDialogTitle>
                            <AlertDialogDescription>
                              This cannot be undone. Pipelines referencing it may fail.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction
                              variant="destructive"
                              onClick={() => deleteMutation.mutate(e.id)}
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
                  No endpoints yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <EndpointDialog open={dialogOpen} onOpenChange={setDialogOpen} initial={editing} />
    </div>
  )
}

