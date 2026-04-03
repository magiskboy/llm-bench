import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'

import { PipelineForm } from '@/components/app/PipelineForm'

export const Route = createFileRoute('/pipelines/new')({
  component: NewPipelinePage,
})

function NewPipelinePage() {
  const navigate = useNavigate()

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
        <h1 className="text-2xl font-semibold tracking-tight">New pipeline</h1>
        <p className="mt-1 text-sm text-muted-foreground">Create a benchmark pipeline configuration.</p>
      </div>

      <div className="rounded-xl border bg-card p-6">
        <PipelineForm
          onCancel={() => void navigate({ to: '/pipelines' })}
          onSaved={(p) =>
            void navigate({ to: '/pipelines/$pipelineId', params: { pipelineId: p.id } })
          }
        />
      </div>
    </div>
  )
}
