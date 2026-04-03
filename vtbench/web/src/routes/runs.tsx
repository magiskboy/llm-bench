import * as React from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'

import { vtbenchApi } from '@/lib/api/vtbench'
import { qk } from '@/lib/queryKeys'

import { Badge } from '@/components/ui/badge'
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

function statusVariant(status: string): React.ComponentProps<typeof Badge>['variant'] {
  if (status === 'failed') return 'destructive'
  if (status === 'finished' || status === 'success') return 'secondary'
  return 'outline'
}

export const Route = createFileRoute('/runs')({
  component: RunsPage,
})

function RunsPage() {
  const [limitText, setLimitText] = React.useState('50')
  const [q, setQ] = React.useState('')
  const limit = Math.min(200, Math.max(1, Number(limitText || 50)))

  const runs = useQuery({
    queryKey: qk.runs(limit),
    queryFn: () => vtbenchApi.runs.list(limit),
    refetchInterval: 10_000,
  })

  const filtered = (runs.data ?? []).filter((r) => {
    const s = q.trim().toLowerCase()
    if (!s) return true
    return (
      r.id.toLowerCase().includes(s) ||
      r.pipeline_id.toLowerCase().includes(s) ||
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
              className="w-full sm:w-64"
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

        <div className="rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Run</TableHead>
                <TableHead>Pipeline</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="w-[1%] text-right">Actions</TableHead>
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
                    <TableCell className="font-mono text-xs">{r.id}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{r.pipeline_id}</TableCell>
                    <TableCell>
                      <Badge variant={statusVariant(r.status)}>{r.status}</Badge>
                    </TableCell>
                    <TableCell>{new Date(r.created_at).toLocaleString()}</TableCell>
                    <TableCell className="text-right">
                      <Button asChild variant="outline" size="sm">
                        <Link to="/runs/$runId" params={{ runId: r.id }}>
                          View
                        </Link>
                      </Button>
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

