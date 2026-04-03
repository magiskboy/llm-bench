import * as React from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Play, RefreshCw } from 'lucide-react'

import type { UUID } from '@/lib/api/types'
import { vtbenchApi } from '@/lib/api/vtbench'
import { qk } from '@/lib/queryKeys'
import { toastError, toastSuccess } from '@/lib/notify'

import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'

export const Route = createFileRoute('/pipelines/$pipelineId')({
  component: PipelineDetailPage,
})

function PipelineDetailPage() {
  const { pipelineId } = Route.useParams()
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

  const myRuns = React.useMemo(() => {
    const list = runs.data ?? []
    return list.filter((r) => r.pipeline_id === pipelineId)
  }, [runs.data, pipelineId])

  return (
    <div className="space-y-6">
        <div className="flex items-start justify-between gap-4">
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
          <div className="flex items-center gap-2">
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
            <Button
              onClick={() => startRunMutation.mutate(pipelineId)}
              disabled={startRunMutation.isPending}
            >
              <Play className="h-4 w-4" />
              Start run
            </Button>
          </div>
        </div>

        <div className="rounded-xl border bg-card p-4 text-sm">
          {pipeline.isLoading ? (
            <div className="text-muted-foreground">Loading…</div>
          ) : pipeline.isError ? (
            <div className="text-destructive">{String(pipeline.error)}</div>
          ) : pipeline.data ? (
            <div className="space-y-3">
              <div className="grid gap-2 md:grid-cols-2">
                <div>
                  <div className="text-xs text-muted-foreground">LLM endpoint id</div>
                  <div className="mt-1 font-mono text-xs">{pipeline.data.llm_endpoint_id ?? '(none)'}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Updated</div>
                  <div className="mt-1">{new Date(pipeline.data.updated_at).toLocaleString()}</div>
                </div>
              </div>
              <Separator />
              <div>
                <div className="text-xs text-muted-foreground">Params</div>
                <pre className="mt-2 overflow-auto rounded-lg bg-muted/50 p-3 text-xs">
                  {JSON.stringify(pipeline.data.params ?? {}, null, 2)}
                </pre>
              </div>
            </div>
          ) : null}
        </div>

        <div className="space-y-2">
          <div className="text-sm font-medium">Runs</div>
          <div className="rounded-xl border bg-card">
            <div className="divide-y">
              {runs.isLoading ? (
                <div className="p-4 text-sm text-muted-foreground">Loading…</div>
              ) : runs.isError ? (
                <div className="p-4 text-sm text-destructive">{String(runs.error)}</div>
              ) : myRuns.length ? (
                myRuns.map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-4 p-3">
                    <div className="min-w-0">
                      <div className="truncate font-mono text-xs">{r.id}</div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {new Date(r.created_at).toLocaleString()}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge variant={r.status === 'failed' ? 'destructive' : 'secondary'}>{r.status}</Badge>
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
        </div>
    </div>
  )
}

