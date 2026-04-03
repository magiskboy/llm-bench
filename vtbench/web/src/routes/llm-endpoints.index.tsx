import * as React from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'

import { vtbenchApi } from '@/lib/api/vtbench'
import { qk } from '@/lib/queryKeys'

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

export const Route = createFileRoute('/llm-endpoints/')({
  component: LlmEndpointsListPage,
})

function LlmEndpointsListPage() {
  const [q, setQ] = React.useState('')

  const endpoints = useQuery({
    queryKey: qk.llmEndpoints(),
    queryFn: vtbenchApi.llmEndpoints.list,
  })

  const filtered = (endpoints.data ?? []).filter((e) => {
    const s = q.trim().toLowerCase()
    if (!s) return true
    return (
      e.name.toLowerCase().includes(s) ||
      e.id.toLowerCase().includes(s) ||
      e.base_url.toLowerCase().includes(s) ||
      e.model.toLowerCase().includes(s)
    )
  })

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-2xl font-semibold tracking-tight">LLM Endpoints</div>
          <div className="mt-1 text-sm text-muted-foreground">
            Manage upstream model providers used by pipelines.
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
            <Link to="/llm-endpoints/new">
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
              <TableHead>ID</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Model</TableHead>
              <TableHead>Base URL</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {endpoints.isLoading ? (
              <TableRow>
                <TableCell colSpan={4} className="py-6 text-muted-foreground">
                  Loading…
                </TableCell>
              </TableRow>
            ) : endpoints.isError ? (
              <TableRow>
                <TableCell colSpan={4} className="py-6 text-destructive">
                  {String(endpoints.error)}
                </TableCell>
              </TableRow>
            ) : filtered.length ? (
              filtered.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="max-w-[min(40vw,20rem)] truncate font-mono text-xs">
                    <Link
                      to="/llm-endpoints/$endpointId"
                      params={{ endpointId: e.id }}
                      className="text-muted-foreground hover:underline"
                    >
                      {e.id}
                    </Link>
                  </TableCell>
                  <TableCell className="font-medium">
                    <Link
                      to="/llm-endpoints/$endpointId"
                      params={{ endpointId: e.id }}
                      className="hover:underline"
                    >
                      {e.name}
                    </Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{e.model}</TableCell>
                  <TableCell className="max-w-[min(40vw,28rem)] truncate text-muted-foreground">
                    {e.base_url}
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">
                  No endpoints yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
