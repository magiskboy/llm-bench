import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { vtbenchApi } from '@/lib/api/vtbench'
import { qk } from '@/lib/queryKeys'

function HomePage() {
  const endpoints = useQuery({
    queryKey: qk.llmEndpoints(),
    queryFn: vtbenchApi.llmEndpoints.list,
  })
  const pipelines = useQuery({
    queryKey: qk.pipelines(),
    queryFn: vtbenchApi.pipelines.list,
  })
  const runs = useQuery({
    queryKey: qk.runs(20),
    queryFn: () => vtbenchApi.runs.list(20),
  })

  return (
    <div className="space-y-6">
      <div>
        <div className="text-2xl font-semibold tracking-tight">Overview</div>
        <div className="mt-1 text-sm text-muted-foreground">
          Manage endpoints, pipelines, and benchmark runs.
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <div className="rounded-xl border bg-card p-4">
          <div className="text-sm text-muted-foreground">LLM Endpoints</div>
          <div className="mt-2 text-3xl font-semibold">{endpoints.data?.length ?? '—'}</div>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="text-sm text-muted-foreground">Pipelines</div>
          <div className="mt-2 text-3xl font-semibold">{pipelines.data?.length ?? '—'}</div>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="text-sm text-muted-foreground">Recent runs</div>
          <div className="mt-2 text-3xl font-semibold">{runs.data?.length ?? '—'}</div>
        </div>
      </div>
    </div>
  )
}

export const Route = createFileRoute('/')({
  component: HomePage,
})
