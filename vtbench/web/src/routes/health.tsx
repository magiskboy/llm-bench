import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { vtbenchApi } from '@/lib/api/vtbench'
import { qk } from '@/lib/queryKeys'

function HealthPage() {
  const health = useQuery({
    queryKey: qk.health(),
    queryFn: vtbenchApi.health,
    retry: 0,
  })

  return (
    <div className="space-y-4">
      <div>
        <div className="text-2xl font-semibold tracking-tight">Health</div>
        <div className="mt-1 text-sm text-muted-foreground">Backend liveness endpoint.</div>
      </div>
      <div className="rounded-xl border bg-card p-4 text-sm">
        {health.isLoading
          ? 'Loading…'
          : health.isError
            ? String(health.error)
            : JSON.stringify(health.data)}
      </div>
    </div>
  )
}

export const Route = createFileRoute('/health')({
  component: HealthPage,
})

