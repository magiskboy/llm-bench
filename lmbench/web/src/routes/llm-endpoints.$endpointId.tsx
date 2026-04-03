import { createFileRoute, Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'

import { lmbenchApi } from '@/lib/api/vtbench'
import { qk } from '@/lib/queryKeys'

import { EndpointForm } from '@/components/app/EndpointForm'

export const Route = createFileRoute('/llm-endpoints/$endpointId')({
  component: EndpointDetailPage,
})

function EndpointDetailPage() {
  const { endpointId } = Route.useParams()

  const endpoint = useQuery({
    queryKey: qk.llmEndpoint(endpointId),
    queryFn: () => lmbenchApi.llmEndpoints.get(endpointId),
  })

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="text-sm text-muted-foreground">
            <Link to="/llm-endpoints" className="underline underline-offset-3">
              LLM Endpoints
            </Link>
            <span className="mx-2">/</span>
            <span className="text-foreground font-mono">{endpointId}</span>
          </div>
          <div className="mt-2 text-xl font-semibold tracking-tight">
            {endpoint.data?.name ?? 'Endpoint'}
          </div>
        </div>
      </div>

      {endpoint.isLoading ? (
        <div className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">Loading…</div>
      ) : endpoint.isError ? (
        <div className="rounded-xl border border-destructive/50 bg-card p-6 text-sm text-destructive">
          {String(endpoint.error)}
        </div>
      ) : endpoint.data ? (
        <div className="rounded-xl border bg-card p-6">
          <EndpointForm initial={endpoint.data} />
        </div>
      ) : null}
    </div>
  )
}
