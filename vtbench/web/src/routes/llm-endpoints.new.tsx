import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'

import { EndpointForm } from '@/components/app/EndpointForm'

export const Route = createFileRoute('/llm-endpoints/new')({
  component: NewEndpointPage,
})

function NewEndpointPage() {
  const navigate = useNavigate()

  return (
    <div className="space-y-6">
      <div className="text-sm text-muted-foreground">
        <Link to="/llm-endpoints" className="underline underline-offset-3">
          LLM Endpoints
        </Link>
        <span className="mx-2">/</span>
        <span className="text-foreground">New</span>
      </div>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">New endpoint</h1>
        <p className="mt-1 text-sm text-muted-foreground">Configure a backend LLM endpoint used by pipelines.</p>
      </div>

      <div className="rounded-xl border bg-card p-6">
        <EndpointForm
          onCancel={() => void navigate({ to: '/llm-endpoints' })}
          onSaved={(e) => void navigate({ to: '/llm-endpoints/$endpointId', params: { endpointId: e.id } })}
        />
      </div>
    </div>
  )
}
