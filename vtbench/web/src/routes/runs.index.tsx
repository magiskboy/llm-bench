import * as React from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'

import type { UUID } from '@/lib/api/types'
import { vtbenchApi } from '@/lib/api/vtbench'
import { qk } from '@/lib/queryKeys'

import { RunStatusBadge } from '@/components/app/RunStatusBadge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

export const Route = createFileRoute('/runs/')({
  component: RunsListPage,
})

function RunsListPage() {
  const [limitText, setLimitText] = React.useState('50')
  const [q, setQ] = React.useState('')
  const limit = Math.min(200, Math.max(1, Number(limitText || 50)))

  const runs = useQuery({
    queryKey: qk.runs(limit),
    queryFn: () => vtbenchApi.runs.list(limit),
    refetchInterval: 10_000,
  })

  const pipelines = useQuery({
    queryKey: qk.pipelines(),
    queryFn: vtbenchApi.pipelines.list,
  })

  const pipelineNameById = React.useMemo(() => {
    const map = new Map<UUID, string>()
    for (const p of pipelines.data ?? []) map.set(p.id, p.name)
    return map
  }, [pipelines.data])

  const filtered = (runs.data ?? []).filter((r) => {
    const s = q.trim().toLowerCase()
    if (!s) return true
    const pipeName = pipelineNameById.get(r.pipeline_id) ?? ''
    return (
      r.id.toLowerCase().includes(s) ||
      r.pipeline_id.toLowerCase().includes(s) ||
      pipeName.toLowerCase().includes(s) ||
      r.status.toLowerCase().includes(s)
    )
  })

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-2xl font-semibold tracking-tight">Runs</div>
          <div className="mt-1 text-sm text-muted-foreground">
            Inspect execution status and artifacts.
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            placeholder="Search run/pipeline/status…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="w-full sm:w-72"
          />
          <Input
            type="number"
            min={1}
            max={200}
            value={limitText}
            onChange={(e) => setLimitText(e.target.value)}
            className="w-28"
          />
          <Button variant="outline" onClick={() => runs.refetch()} disabled={runs.isFetching}>
            {runs.isFetching ? 'Refreshing…' : 'Refresh'}
          </Button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Run ID</TableHead>
              <TableHead>Pipeline</TableHead>
              <TableHead>Pipeline ID</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Created</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {runs.isLoading ? (
              <TableRow>
                <TableCell colSpan={5} className="py-6 text-muted-foreground">
                  Loading…
                </TableCell>
              </TableRow>
            ) : runs.isError ? (
              <TableRow>
                <TableCell colSpan={5} className="py-6 text-destructive">
                  {String(runs.error)}
                </TableCell>
              </TableRow>
            ) : filtered.length ? (
              filtered.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="max-w-[min(40vw,20rem)] truncate font-mono text-xs">
                    <Link
                      to="/runs/$runId"
                      params={{ runId: r.id }}
                      className="text-muted-foreground hover:underline"
                    >
                      {r.id}
                    </Link>
                  </TableCell>
                  <TableCell className="font-medium">
                    <Link
                      to="/pipelines/$pipelineId"
                      params={{ pipelineId: r.pipeline_id }}
                      className="hover:underline"
                    >
                      {pipelineNameById.get(r.pipeline_id) ?? r.pipeline_id}
                    </Link>
                  </TableCell>
                  <TableCell className="max-w-[min(40vw,20rem)] truncate font-mono text-xs">
                    <Link
                      to="/pipelines/$pipelineId"
                      params={{ pipelineId: r.pipeline_id }}
                      className="text-muted-foreground hover:underline"
                    >
                      {r.pipeline_id}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <RunStatusBadge status={r.status} />
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {new Date(r.created_at).toLocaleString()}
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                  No runs found.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
