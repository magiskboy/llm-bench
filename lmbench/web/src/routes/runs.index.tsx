import * as React from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'

import type { UUID } from '@/lib/api/types'
import { lmbenchApi } from '@/lib/api/vtbench'
import { qk } from '@/lib/queryKeys'

import { RunStatusBadge } from '@/components/app/RunStatusBadge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn } from '@/lib/utils'

export const Route = createFileRoute('/runs/')({
  component: RunsListPage,
})

const FILTER_ALL = '__all__' as const

type SortKey = 'created_at' | 'status' | 'pipeline'

function SortColumnHeader({
  label,
  active,
  dir,
  onClick,
  className,
}: {
  label: string
  active: boolean
  dir: 'asc' | 'desc'
  onClick: () => void
  className?: string
}) {
  return (
    <button
      type="button"
      className={cn(
        '-mx-2 -my-1 inline-flex items-center gap-1 rounded-md px-2 py-1 text-left text-sm font-medium hover:bg-muted/80',
        className,
      )}
      onClick={onClick}
    >
      {label}
      {active ? (
        dir === 'asc' ? (
          <ArrowUp className="size-3.5 shrink-0 opacity-70" aria-hidden />
        ) : (
          <ArrowDown className="size-3.5 shrink-0 opacity-70" aria-hidden />
        )
      ) : (
        <ArrowUpDown className="size-3.5 shrink-0 opacity-35" aria-hidden />
      )}
    </button>
  )
}

function RunsListPage() {
  const [limitText, setLimitText] = React.useState('50')
  const [q, setQ] = React.useState('')
  const [pipelineFilter, setPipelineFilter] = React.useState<string>(FILTER_ALL)
  const [statusFilter, setStatusFilter] = React.useState<string>(FILTER_ALL)
  const [sortKey, setSortKey] = React.useState<SortKey>('created_at')
  const [sortDir, setSortDir] = React.useState<'asc' | 'desc'>('desc')
  const limit = Math.min(200, Math.max(1, Number(limitText || 50)))

  const runs = useQuery({
    queryKey: qk.runs(limit),
    queryFn: () => lmbenchApi.runs.list(limit),
    refetchInterval: 10_000,
  })

  const pipelines = useQuery({
    queryKey: qk.pipelines(),
    queryFn: lmbenchApi.pipelines.list,
  })

  const pipelineNameById = React.useMemo(() => {
    const map = new Map<UUID, string>()
    for (const p of pipelines.data ?? []) map.set(p.id, p.name)
    return map
  }, [pipelines.data])

  const pipelinesSorted = React.useMemo(() => {
    return [...(pipelines.data ?? [])].sort((a, b) => a.name.localeCompare(b.name))
  }, [pipelines.data])

  const statusOptions = React.useMemo(() => {
    const set = new Set<string>()
    for (const r of runs.data ?? []) set.add(r.status)
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [runs.data])

  React.useEffect(() => {
    if (
      pipelineFilter !== FILTER_ALL &&
      !pipelinesSorted.some((p) => p.id === pipelineFilter)
    ) {
      setPipelineFilter(FILTER_ALL)
    }
  }, [pipelinesSorted, pipelineFilter])

  React.useEffect(() => {
    if (statusFilter !== FILTER_ALL && !statusOptions.includes(statusFilter)) {
      setStatusFilter(FILTER_ALL)
    }
  }, [statusOptions, statusFilter])

  const filtered = (runs.data ?? []).filter((r) => {
    if (pipelineFilter !== FILTER_ALL && r.pipeline_id !== pipelineFilter) return false
    if (statusFilter !== FILTER_ALL && r.status !== statusFilter) return false

    const s = q.trim().toLowerCase()
    if (!s) return true
    const pipeName = pipelineNameById.get(r.pipeline_id) ?? ''
    const meta = r.metadata ?? {}
    const metaHaystack = Object.entries(meta)
      .map(([k, v]) => `${k} ${v}`)
      .join(' ')
      .toLowerCase()
    return (
      r.id.toLowerCase().includes(s) ||
      r.pipeline_id.toLowerCase().includes(s) ||
      pipeName.toLowerCase().includes(s) ||
      r.status.toLowerCase().includes(s) ||
      metaHaystack.includes(s)
    )
  })

  function handleSort(next: SortKey) {
    if (sortKey === next) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortKey(next)
      setSortDir(next === 'created_at' ? 'desc' : 'asc')
    }
  }

  const sortedRows = React.useMemo(() => {
    const list = [...filtered]
    const m = sortDir === 'asc' ? 1 : -1
    list.sort((a, b) => {
      let cmp = 0
      if (sortKey === 'created_at') {
        cmp = new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      } else if (sortKey === 'status') {
        cmp = a.status.localeCompare(b.status)
      } else {
        const na = pipelineNameById.get(a.pipeline_id) ?? a.pipeline_id
        const nb = pipelineNameById.get(b.pipeline_id) ?? b.pipeline_id
        cmp = na.localeCompare(nb) || a.pipeline_id.localeCompare(b.pipeline_id)
      }
      if (cmp !== 0) return cmp * m
      return a.id.localeCompare(b.id)
    })
    return list
  }, [filtered, sortKey, sortDir, pipelineNameById])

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
          <Select
            value={pipelineFilter}
            onValueChange={setPipelineFilter}
            disabled={pipelines.isLoading}
          >
            <SelectTrigger className="h-8 w-full min-w-0 sm:w-52">
              <SelectValue placeholder="Pipeline" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={FILTER_ALL}>All pipelines</SelectItem>
              {pipelinesSorted.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-8 w-full min-w-0 sm:w-44">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={FILTER_ALL}>All statuses</SelectItem>
              {statusOptions.map((st) => (
                <SelectItem key={st} value={st}>
                  {st}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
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
              <TableHead>
                <SortColumnHeader
                  label="Pipeline"
                  active={sortKey === 'pipeline'}
                  dir={sortDir}
                  onClick={() => handleSort('pipeline')}
                />
              </TableHead>
              <TableHead>Pipeline ID</TableHead>
              <TableHead>
                <SortColumnHeader
                  label="Status"
                  active={sortKey === 'status'}
                  dir={sortDir}
                  onClick={() => handleSort('status')}
                />
              </TableHead>
              <TableHead>
                <SortColumnHeader
                  label="Created"
                  active={sortKey === 'created_at'}
                  dir={sortDir}
                  onClick={() => handleSort('created_at')}
                />
              </TableHead>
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
            ) : sortedRows.length ? (
              sortedRows.map((r) => (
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
