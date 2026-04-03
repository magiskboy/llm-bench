import * as React from 'react'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Play, RefreshCw, Trash2 } from 'lucide-react'

import type { UUID } from '@/lib/api/types'
import { vtbenchApi } from '@/lib/api/vtbench'
import { qk } from '@/lib/queryKeys'
import { toastError, toastSuccess } from '@/lib/notify'

import { PipelineForm } from '@/components/app/PipelineForm'
import { RunStatusBadge } from '@/components/app/RunStatusBadge'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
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

export const Route = createFileRoute('/pipelines/$pipelineId')({
  component: PipelineDetailPage,
})

function PipelineDetailPage() {
  const { pipelineId } = Route.useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()

  const pipeline = useQuery({
    queryKey: qk.pipeline(pipelineId),
    queryFn: () => vtbenchApi.pipelines.get(pipelineId),
  })

  const runs = useQuery({
    queryKey: qk.runs(100),
    queryFn: () => vtbenchApi.runs.list(100),
  })

  const startRunMutation = useMutation({
    mutationFn: (id: UUID) => vtbenchApi.pipelines.startRun(id),
    onSuccess: async (data) => {
      toastSuccess('Run enqueued')
      await qc.invalidateQueries({ queryKey: qk.runs(100) })
      qc.setQueryData(qk.run(data.run_id), undefined)
    },
    onError: (e) => toastError(e, 'Failed to start run'),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: UUID) => vtbenchApi.pipelines.delete(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.pipelines() })
      toastSuccess('Pipeline deleted')
    },
    onError: (e) => toastError(e, 'Failed to delete pipeline'),
  })

  const myRuns = React.useMemo(() => {
    const list = runs.data ?? []
    return list.filter((r) => r.pipeline_id === pipelineId)
  }, [runs.data, pipelineId])

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="text-sm text-muted-foreground">
            <Link to="/pipelines" className="underline underline-offset-3">
              Pipelines
            </Link>
            <span className="mx-2">/</span>
            <span className="text-foreground">Detail</span>
          </div>
          <div className="mt-1 text-2xl font-semibold tracking-tight">
            {pipeline.data?.name ?? 'Pipeline'}
          </div>
          {pipeline.data ? (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <Badge variant="secondary">{pipeline.data.benchmark_type}</Badge>
              <span className="font-mono text-xs">{pipeline.data.id}</span>
            </div>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={() => {
              pipeline.refetch().catch(() => {})
              runs.refetch().catch(() => {})
            }}
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
          <Button onClick={() => startRunMutation.mutate(pipelineId)} disabled={startRunMutation.isPending}>
            <Play className="h-4 w-4" />
            Start run
          </Button>
          {pipeline.data ? (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive" disabled={deleteMutation.isPending}>
                  <Trash2 className="h-4 w-4" />
                  Delete
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete pipeline?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This cannot be undone. Runs history may become harder to interpret if you delete the pipeline
                    definition.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    variant="destructive"
                    onClick={() =>
                      deleteMutation.mutate(pipelineId, {
                        onSuccess: async () => {
                          await qc.invalidateQueries({ queryKey: qk.runs(100) })
                          void navigate({ to: '/pipelines' })
                        },
                      })
                    }
                  >
                    Delete
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : null}
        </div>
      </div>

      {pipeline.isLoading ? (
        <div className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">Loading…</div>
      ) : pipeline.isError ? (
        <div className="rounded-xl border border-destructive/50 bg-card p-6 text-sm text-destructive">
          {String(pipeline.error)}
        </div>
      ) : pipeline.data ? (
        <>
          <section className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <h2 className="text-sm font-medium text-muted-foreground">Configuration</h2>
              <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
                <span>
                  LLM endpoint:{' '}
                  <span className="font-mono text-foreground">{pipeline.data.llm_endpoint_id ?? '(none)'}</span>
                </span>
                <span>Updated {new Date(pipeline.data.updated_at).toLocaleString()}</span>
              </div>
            </div>
            <div className="rounded-xl border bg-card p-6">
              <PipelineForm initial={pipeline.data} />
            </div>
          </section>
        </>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">Runs</h2>
        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="divide-y">
            {runs.isLoading ? (
              <div className="p-4 text-sm text-muted-foreground">Loading…</div>
            ) : runs.isError ? (
              <div className="p-4 text-sm text-destructive">{String(runs.error)}</div>
            ) : myRuns.length ? (
              myRuns.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="truncate font-mono text-xs">{r.id}</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {new Date(r.created_at).toLocaleString()}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <RunStatusBadge status={r.status} />
                    <Button asChild variant="outline" size="sm">
                      <Link to="/runs/$runId" params={{ runId: r.id }}>
                        View
                      </Link>
                    </Button>
                  </div>
                </div>
              ))
            ) : (
              <div className="p-6 text-sm text-muted-foreground">No runs for this pipeline yet.</div>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}
