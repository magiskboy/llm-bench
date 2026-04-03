import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { RefreshCw, Trash2 } from 'lucide-react'

import type { UUID } from '@/lib/api/types'
import { lmbenchApi } from '@/lib/api/vtbench'
import { qk } from '@/lib/queryKeys'
import { toastError, toastSuccess } from '@/lib/notify'

import { EndpointForm } from '@/components/app/EndpointForm'
import { Button } from '@/components/ui/button'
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

export const Route = createFileRoute('/llm-endpoints/$endpointId')({
  component: EndpointDetailPage,
})

function EndpointDetailPage() {
  const { endpointId } = Route.useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()

  const endpoint = useQuery({
    queryKey: qk.llmEndpoint(endpointId),
    queryFn: () => lmbenchApi.llmEndpoints.get(endpointId),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: UUID) => lmbenchApi.llmEndpoints.delete(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.llmEndpoints() })
      toastSuccess('Endpoint deleted')
    },
    onError: (e) => toastError(e, 'Failed to delete endpoint'),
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
            <span className="text-foreground">Detail</span>
          </div>
          <div className="mt-1 text-2xl font-semibold tracking-tight">
            {endpoint.data?.name ?? 'Endpoint'}
          </div>
          {endpoint.data ? (
            <div className="mt-2 font-mono text-xs text-muted-foreground">{endpoint.data.id}</div>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={() => {
              endpoint.refetch().catch(() => {})
            }}
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
          {endpoint.data ? (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive" disabled={deleteMutation.isPending}>
                  <Trash2 className="h-4 w-4" />
                  Delete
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
                    onClick={() =>
                      deleteMutation.mutate(endpointId, {
                        onSuccess: () => {
                          void navigate({ to: '/llm-endpoints' })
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
