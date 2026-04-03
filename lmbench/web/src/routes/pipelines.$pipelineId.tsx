import * as React from 'react'
import { createFileRoute, Link, Outlet, useNavigate, useRouterState } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, GitCompare, Play, Trash2 } from 'lucide-react'

import type { UUID } from '@/lib/api/types'
import { lmbenchApi } from '@/lib/api/vtbench'
import { qk } from '@/lib/queryKeys'
import { toastError, toastSuccess } from '@/lib/notify'

import { PipelineForm } from '@/components/app/PipelineForm'
import { StartRunDialog } from '@/components/app/StartRunDialog'
import { RunStatusBadge } from '@/components/app/RunStatusBadge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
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

const MAX_COMPARE_RUNS = 12
const COMPARE_SUCCESS_STATUS = 'succeeded'

function PipelineDetailPage() {
  const { pipelineId } = Route.useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  /** Child route `/pipelines/$pipelineId/compare` must render here; otherwise navigation does nothing visible. */
  const isCompareRoute = pathname === `/pipelines/${pipelineId}/compare`
  const [selectedRunIds, setSelectedRunIds] = React.useState<Set<UUID>>(() => new Set())

  const pipeline = useQuery({
    queryKey: qk.pipeline(pipelineId),
    queryFn: () => lmbenchApi.pipelines.get(pipelineId),
    enabled: !isCompareRoute,
  })

  const runs = useQuery({
    queryKey: qk.runs(100),
    queryFn: () => lmbenchApi.runs.list(100),
    enabled: !isCompareRoute,
    refetchInterval: 2000,
  })

  const deleteMutation = useMutation({
    mutationFn: (id: UUID) => lmbenchApi.pipelines.delete(id),
    onError: (e) => toastError(e, 'Failed to delete pipeline'),
  })

  const myRuns = React.useMemo(() => {
    const list = runs.data ?? []
    return list.filter((r) => r.pipeline_id === pipelineId)
  }, [runs.data, pipelineId])

  const runsById = React.useMemo(() => new Map(myRuns.map((r) => [r.id, r])), [myRuns])
  const hasNonSucceededSelected = React.useMemo(
    () =>
      [...selectedRunIds].some(
        (id) => runsById.get(id)?.status !== COMPARE_SUCCESS_STATUS,
      ),
    [runsById, selectedRunIds],
  )

  const toggleRunSelected = React.useCallback((id: UUID) => {
    setSelectedRunIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else if (next.size < MAX_COMPARE_RUNS) next.add(id)
      return next
    })
  }, [])

  React.useEffect(() => {
    setSelectedRunIds((prev) => {
      const allowed = new Set(myRuns.map((r) => r.id))
      let changed = false
      const next = new Set<UUID>()
      for (const id of prev) {
        if (allowed.has(id)) next.add(id)
        else changed = true
      }
      return changed ? next : prev
    })
  }, [myRuns])

  if (isCompareRoute) {
    return <Outlet />
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="text-sm text-muted-foreground">
            <Link to="/pipelines" className="underline underline-offset-3">
              Pipelines
            </Link>
            <span className="mx-2">/</span>
            <span className="text-foreground font-mono">{pipelineId}</span>
          </div>
          <div className="mt-1 text-xl font-semibold tracking-tight">
            {pipeline.data?.name ?? 'Pipeline'}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StartRunDialog pipelineId={pipelineId} disabled={!pipeline.data}>
            <Button type="button">
              <Play className="h-4 w-4" />
              Start run
            </Button>
          </StartRunDialog>
          {myRuns.length >= 2 ? (
            <Button
              type="button"
              variant="outline"
              disabled={selectedRunIds.size < 2 || hasNonSucceededSelected}
              onClick={() =>
                void navigate({//@ts-expect-error IDE can desync route-path typing before typegen refresh.
                  to: '/pipelines/$pipelineId/compare', //@ts-ignore
                  params: { pipelineId }, //@ts-ignore
                  search: { runs: [...selectedRunIds].join(',') }, 
                })
              }
            >
              <GitCompare className="h-4 w-4" />
              Compare ({selectedRunIds.size})
            </Button>
          ) : null}
          {pipeline.data?.locked ? (
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                void navigate({
                  to: '/pipelines/new',
                  search: { clone: pipelineId },
                })
              }
            >
              <Copy className="h-4 w-4" />
              Clone
            </Button>
          ) : null}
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
                    onClick={async () => {
                      try {
                        await deleteMutation.mutateAsync(pipelineId)
                        await qc.cancelQueries({ queryKey: qk.pipeline(pipelineId) })
                        qc.removeQueries({ queryKey: qk.pipeline(pipelineId) })
                        await qc.invalidateQueries({ queryKey: qk.pipelines(), exact: true })
                        await qc.invalidateQueries({ queryKey: qk.runs(100), exact: true })
                        toastSuccess('Pipeline deleted')
                        void navigate({ to: '/pipelines' })
                      } catch (e) {
                        toastError(e, 'Failed to delete pipeline')
                      }
                    }}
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
        <div className="flex flex-col gap-8 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8">
          <section className="min-w-0 space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <h2 className="text-sm font-medium text-muted-foreground">Configuration</h2>
              <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
                <span>Updated {new Date(pipeline.data.updated_at).toLocaleString()}</span>
              </div>
            </div>
            <div className="rounded-xl border bg-card p-6">
              <PipelineForm initial={pipeline.data} locked={pipeline.data.locked} />
            </div>
          </section>

          <section className="min-w-0 space-y-3">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
              <h2 className="text-sm font-medium text-muted-foreground">Runs</h2>
            </div>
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
                      className="flex gap-3 p-4 sm:items-start"
                    >
                      <div className="pt-0.5">
                        <Checkbox
                          checked={selectedRunIds.has(r.id)}
                          onCheckedChange={() => toggleRunSelected(r.id)}
                          disabled={!selectedRunIds.has(r.id) && selectedRunIds.size >= MAX_COMPARE_RUNS}
                          aria-label={`Select run ${r.id} for comparison`}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to="/runs/$runId"
                            params={{ runId: r.id }}
                            className="block min-w-0 truncate font-mono text-xs font-medium hover:underline"
                          >
                            {r.id}
                          </Link>
                          <RunStatusBadge status={r.status} />
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          {new Date(r.created_at).toLocaleString()}
                        </div>
                        {r.metadata && Object.keys(r.metadata).length > 0 ? (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {Object.entries(r.metadata).map(([k, v]) => (
                              <span
                                key={k}
                                className="inline-flex max-w-full items-baseline gap-1 rounded-md border bg-muted/40 px-2 py-0.5 font-mono text-[0.65rem] text-muted-foreground"
                                title={`${k}: ${v}`}
                              >
                                <span className="shrink-0 text-foreground/80">{k}</span>
                                <span className="min-w-0 truncate text-foreground">{v}</span>
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="flex min-h-28 items-center justify-center p-6 text-center text-sm text-muted-foreground">
                    No runs for this pipeline yet.
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  )
}
