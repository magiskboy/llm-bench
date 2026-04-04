import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'

import type { UUID } from '@/lib/api/types'
import { lmbenchApi } from '@/lib/api/vtbench'
import { qk } from '@/lib/queryKeys'

import { PipelineForm } from '@/components/app/PipelineForm'

function parseCloneId(raw: unknown): UUID | undefined {
  if (typeof raw !== 'string') return undefined
  const s = raw.trim()
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s)) return undefined
  return s
}

export const Route = createFileRoute('/pipelines/new')({
  validateSearch: (search: Record<string, unknown>) => ({
    clone: parseCloneId(search.clone),
  }),
  component: NewPipelinePage,
})

function NewPipelinePage() {
  const navigate = useNavigate()
  const { clone: cloneId } = Route.useSearch()

  const cloneSource = useQuery({
    queryKey: cloneId ? qk.pipeline(cloneId) : ['pipelines', 'clone', 'none'],
    queryFn: () => lmbenchApi.pipelines.get(cloneId!),
    enabled: Boolean(cloneId),
  })

  const prefill = cloneId && cloneSource.isSuccess ? cloneSource.data : undefined

  return (
    <div className="space-y-6">
      <div className="text-sm text-muted-foreground">
        <Link to="/pipelines" className="underline underline-offset-3">
          Pipelines
        </Link>
        <span className="mx-2">/</span>
        <span className="text-foreground">New</span>
      </div>
      <div>
        <h1 className="text-xl font-semibold tracking-tight">New pipeline</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {cloneId
            ? prefill
              ? `Creating a copy of “${prefill.name}”. You can change the name and settings before saving.`
              : cloneSource.isLoading
                ? 'Loading pipeline to copy…'
                : 'Could not load the pipeline to copy; create a pipeline from scratch below.'
            : 'Create a benchmark pipeline configuration.'}
        </p>
      </div>

      <div className="rounded-xl border bg-card p-6">
        {cloneId && cloneSource.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading pipeline to copy…</p>
        ) : (
          <PipelineForm
            prefillFromPipeline={prefill}
            onCancel={() => void navigate({ to: '/pipelines' })}
            onSaved={(p) =>
              void navigate({ to: '/pipelines/$pipelineId', params: { pipelineId: p.id } })
            }
          />
        )}
      </div>
    </div>
  )
}
