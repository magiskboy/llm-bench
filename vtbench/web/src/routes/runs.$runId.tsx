import { createFileRoute, Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'

import { vtbenchApi } from '@/lib/api/vtbench'
import { qk } from '@/lib/queryKeys'

import { RunStatusBadge } from '@/components/app/RunStatusBadge'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'

function isTerminal(status: string) {
  return (
    status === 'failed' ||
    status === 'finished' ||
    status === 'success' ||
    status === 'succeeded' ||
    status === 'cancelled'
  )
}

export const Route = createFileRoute('/runs/$runId')({
  component: RunDetailPage,
})

function RunDetailPage() {
  const { runId } = Route.useParams()

  const run = useQuery({
    queryKey: qk.run(runId),
    queryFn: () => vtbenchApi.runs.get(runId),
    refetchInterval: (q) => {
      const status = q.state.data?.status
      if (!status) return 5_000
      return isTerminal(status) ? false : 2_000
    },
  })

  const r = run.data

  return (
    <div className="space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-sm text-muted-foreground">
              <Link to="/runs" className="underline underline-offset-3">
                Runs
              </Link>
              <span className="mx-2">/</span>
              <span className="text-foreground">Detail</span>
            </div>
            <div className="mt-1 text-2xl font-semibold tracking-tight">Run</div>
            <div className="mt-2 font-mono text-xs text-muted-foreground">{runId}</div>
          </div>
          <Button variant="outline" onClick={() => run.refetch()} disabled={run.isFetching}>
            <RefreshCw className="h-4 w-4" />
            {run.isFetching ? 'Refreshing…' : 'Refresh'}
          </Button>
        </div>

        <div className="rounded-xl border bg-card p-4 text-sm">
          {run.isLoading ? (
            <div className="text-muted-foreground">Loading…</div>
          ) : run.isError ? (
            <div className="text-destructive">{String(run.error)}</div>
          ) : r ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <RunStatusBadge status={r.status} />
                <span className="text-xs text-muted-foreground">Pipeline:</span>
                <Link
                  to="/pipelines/$pipelineId"
                  params={{ pipelineId: r.pipeline_id }}
                  className="font-mono text-xs underline underline-offset-3"
                >
                  {r.pipeline_id}
                </Link>
              </div>

              <div className="grid gap-3 md:grid-cols-3">
                <div>
                  <div className="text-xs text-muted-foreground">Created</div>
                  <div className="mt-1">{new Date(r.created_at).toLocaleString()}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Started</div>
                  <div className="mt-1">{r.started_at ? new Date(r.started_at).toLocaleString() : '—'}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Finished</div>
                  <div className="mt-1">{r.finished_at ? new Date(r.finished_at).toLocaleString() : '—'}</div>
                </div>
              </div>

              <Separator />

              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <div className="text-xs text-muted-foreground">RQ job id</div>
                  <div className="mt-1 font-mono text-xs">{r.rq_job_id ?? '—'}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Error</div>
                  <div className="mt-1 whitespace-pre-wrap text-destructive">{r.error ?? '—'}</div>
                </div>
              </div>

              <Separator />

              <div>
                <div className="text-xs text-muted-foreground">Summary</div>
                <pre className="mt-2 overflow-auto rounded-lg bg-muted/50 p-3 text-xs">
                  {JSON.stringify(r.summary ?? {}, null, 2)}
                </pre>
              </div>

              <div>
                <div className="text-xs text-muted-foreground">Artifacts</div>
                <pre className="mt-2 overflow-auto rounded-lg bg-muted/50 p-3 text-xs">
                  {JSON.stringify(r.artifacts ?? [], null, 2)}
                </pre>
              </div>
            </div>
          ) : null}
        </div>
    </div>
  )
}

