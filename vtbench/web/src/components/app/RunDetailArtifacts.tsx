import { Download, FileStack } from 'lucide-react'

import { vtbenchApi } from '@/lib/api/vtbench'
import type { RunArtifactOut, UUID } from '@/lib/api/types'

import { Button } from '@/components/ui/button'

export function RunDetailArtifacts({
  runId,
  artifacts,
}: {
  runId: UUID
  artifacts: RunArtifactOut[] | null
}) {
  const list = artifacts ?? []

  if (list.length === 0) {
    return <div className="text-sm text-muted-foreground">No artifacts for this run.</div>
  }

  return (
    <ul className="divide-y rounded-lg border">
      {list.map((a, index) => {
        const name = typeof a.name === 'string' && a.name.trim() ? a.name : `Artifact ${index + 1}`
        const pathStr = typeof a.path === 'string' ? a.path : ''
        const href = vtbenchApi.runs.artifactDownloadUrl(runId, index)

        return (
          <li
            key={`${index}-${pathStr || name}`}
            className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 gap-3">
              <div className="mt-0.5 shrink-0 text-muted-foreground">
                <FileStack className="h-4 w-4" />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="font-medium leading-none">{name}</div>
                {pathStr ? (
                  <div
                    className="max-w-full truncate font-mono text-xs text-muted-foreground"
                    title={pathStr}
                  >
                    {pathStr}
                  </div>
                ) : null}
              </div>
            </div>
            <Button variant="outline" size="sm" className="shrink-0 self-start sm:self-auto" asChild>
              <a href={href} download>
                <Download data-icon="inline-start" />
                Download
              </a>
            </Button>
          </li>
        )
      })}
    </ul>
  )
}
