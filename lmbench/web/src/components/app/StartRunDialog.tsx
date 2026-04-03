import * as React from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Loader2, Play, Plus, Trash2 } from 'lucide-react'

import type { UUID } from '@/lib/api/types'
import { lmbenchApi } from '@/lib/api/vtbench'
import { qk } from '@/lib/queryKeys'
import { toastError, toastSuccess } from '@/lib/notify'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'

type Row = { id: string; key: string; value: string }

function newRow(): Row {
  return { id: crypto.randomUUID(), key: '', value: '' }
}

function rowsToMetadata(rows: Row[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const r of rows) {
    const k = r.key.trim()
    if (!k) continue
    out[k] = r.value
  }
  return out
}

export function StartRunDialog({
  pipelineId,
  disabled,
  runsListLimit = 100,
  children,
}: {
  pipelineId: UUID
  disabled?: boolean
  /** Must match the runs list query used on this flow (for cache invalidation). */
  runsListLimit?: number
  children: React.ReactNode
}) {
  const qc = useQueryClient()
  const [open, setOpen] = React.useState(false)
  const [rows, setRows] = React.useState<Row[]>([newRow()])

  const mutation = useMutation({
    mutationFn: () => lmbenchApi.pipelines.startRun(pipelineId, { metadata: rowsToMetadata(rows) }),
    onSuccess: async (data) => {
      toastSuccess('Run enqueued')
      await qc.invalidateQueries({ queryKey: qk.runs(runsListLimit) })
      qc.setQueryData(qk.run(data.run_id), undefined)
      setOpen(false)
    },
    onError: (e) => toastError(e, 'Failed to start run'),
  })

  React.useEffect(() => {
    if (open) {
      setRows([newRow()])
    }
  }, [open])

  function updateRow(id: string, patch: Partial<Pick<Row, 'key' | 'value'>>) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  }

  function removeRow(id: string) {
    setRows((prev) => (prev.length <= 1 ? [newRow()] : prev.filter((r) => r.id !== id)))
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild disabled={disabled}>
        {children}
      </DialogTrigger>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-lg" showCloseButton={!mutation.isPending}>
        <div className="p-4 pb-0">
          <DialogHeader>
            <DialogTitle>Start run</DialogTitle>
            <DialogDescription>
              Optional metadata (key–value strings) to tag this run—for example workers, server version, or algorithm—so
              you can compare results later.
            </DialogDescription>
          </DialogHeader>
        </div>
        <div className="max-h-[min(60vh,24rem)] space-y-3 overflow-y-auto px-4 py-4">
          <div className="space-y-2">
            <div className="grid grid-cols-[1fr_1fr_auto] gap-2 text-xs font-medium text-muted-foreground">
              <span>Key</span>
              <span>Value</span>
              <span className="w-9 text-center" aria-hidden>
                {' '}
              </span>
            </div>
            {rows.map((r) => (
              <div key={r.id} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
                <Input
                  placeholder="e.g. workers"
                  value={r.key}
                  onChange={(e) => updateRow(r.id, { key: e.target.value })}
                  disabled={mutation.isPending}
                  autoComplete="off"
                />
                <Input
                  placeholder="e.g. 8"
                  value={r.value}
                  onChange={(e) => updateRow(r.id, { value: e.target.value })}
                  disabled={mutation.isPending}
                  autoComplete="off"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="shrink-0"
                  onClick={() => removeRow(r.id)}
                  disabled={mutation.isPending}
                  aria-label="Remove row"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => setRows((prev) => [...prev, newRow()])}
            disabled={mutation.isPending}
          >
            <Plus className="mr-2 h-4 w-4" />
            Add field
          </Button>
          <p className="text-xs text-muted-foreground">
            Rows with an empty key are ignored. Duplicate keys use the last value entered.
          </p>
        </div>
        <div className="flex flex-col-reverse gap-2 border-t bg-muted/40 px-4 py-3 sm:flex-row sm:justify-between">
          <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending}>
            {mutation.isPending ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Starting…
              </>
            ) : (
              <>
                <Play className="mr-2 h-4 w-4" />
                Start run
              </>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
