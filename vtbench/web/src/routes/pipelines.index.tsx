import * as React from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Play, Plus } from 'lucide-react'

import type { UUID } from '@/lib/api/types'
import { vtbenchApi } from '@/lib/api/vtbench'
import { qk } from '@/lib/queryKeys'
import { toastError, toastSuccess } from '@/lib/notify'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

export const Route = createFileRoute('/pipelines/')({
  component: PipelinesListPage,
})

function PipelinesListPage() {
  const qc = useQueryClient()
  const [q, setQ] = React.useState('')

  const pipelines = useQuery({
    queryKey: qk.pipelines(),
    queryFn: vtbenchApi.pipelines.list,
  })

  const endpoints = useQuery({
    queryKey: qk.llmEndpoints(),
    queryFn: vtbenchApi.llmEndpoints.list,
  })

  const startRunMutation = useMutation({
    mutationFn: (pipelineId: UUID) => vtbenchApi.pipelines.startRun(pipelineId),
    onSuccess: async (data) => {
      toastSuccess('Run enqueued')
      await qc.invalidateQueries({ queryKey: qk.runs(50) })
      qc.setQueryData(qk.run(data.run_id), undefined)
    },
    onError: (e) => toastError(e, 'Failed to start run'),
  })

  const endpointNameById = React.useMemo(() => {
    const map = new Map<UUID, string>()
    for (const e of endpoints.data ?? []) map.set(e.id, e.name)
    return map
  }, [endpoints.data])

  const filtered = (pipelines.data ?? []).filter((p) => {
    const s = q.trim().toLowerCase()
    if (!s) return true
    return (
      p.name.toLowerCase().includes(s) ||
      p.benchmark_type.toLowerCase().includes(s) ||
      String(p.llm_endpoint_id ?? '').toLowerCase().includes(s)
    )
  })

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-2xl font-semibold tracking-tight">Pipelines</div>
          <div className="mt-1 text-sm text-muted-foreground">
            Create pipelines and start benchmark runs. Edit configuration on each pipeline&apos;s detail page.
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Input
            placeholder="Search…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="w-full sm:w-72"
          />
          <Button asChild>
            <Link to="/pipelines/new">
              <Plus className="h-4 w-4" />
              New
            </Link>
          </Button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Benchmark</TableHead>
              <TableHead>Endpoint</TableHead>
              <TableHead className="w-[1%] text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pipelines.isLoading ? (
              <TableRow>
                <TableCell colSpan={4} className="py-6 text-muted-foreground">
                  Loading…
                </TableCell>
              </TableRow>
            ) : pipelines.isError ? (
              <TableRow>
                <TableCell colSpan={4} className="py-6 text-destructive">
                  {String(pipelines.error)}
                </TableCell>
              </TableRow>
            ) : filtered.length ? (
              filtered.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="font-medium">
                    <Link to="/pipelines/$pipelineId" params={{ pipelineId: p.id }} className="hover:underline">
                      {p.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">{p.benchmark_type}</Badge>
                  </TableCell>
                  <TableCell className="max-w-[min(40vw,28rem)] truncate text-muted-foreground">
                    {p.llm_endpoint_id ? endpointNameById.get(p.llm_endpoint_id) ?? p.llm_endpoint_id : '(none)'}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-2">
                      <Button asChild variant="outline" size="sm">
                        <Link to="/pipelines/$pipelineId" params={{ pipelineId: p.id }}>
                          Open
                        </Link>
                      </Button>
                      <Button
                        variant="default"
                        size="sm"
                        onClick={() => startRunMutation.mutate(p.id)}
                        disabled={startRunMutation.isPending}
                      >
                        <Play className="h-4 w-4" />
                        Run
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">
                  No pipelines yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
