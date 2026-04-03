import { createFileRoute, Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'

import { lmbenchApi } from '@/lib/api/vtbench'
import { qk } from '@/lib/queryKeys'
import { parseRunIdsFromSearch } from '@/lib/runComparison'

import { RunComparison } from '@/components/app/RunComparison'

export const Route = createFileRoute('/pipelines/$pipelineId/compare')({
  validateSearch: (search: Record<string, unknown>) => ({
    runs: typeof search.runs === 'string' ? search.runs : '',
  }),
  component: PipelineComparePage,
})

function PipelineComparePage() {
  const { pipelineId } = Route.useParams()
  const { runs: runsRaw } = Route.useSearch()
  const runIds = parseRunIdsFromSearch(runsRaw)

  const pipeline = useQuery({
    queryKey: qk.pipeline(pipelineId),
    queryFn: () => lmbenchApi.pipelines.get(pipelineId),
  })

  return (
    <div className="space-y-6">
      <div className="text-sm text-muted-foreground">
        <Link to="/pipelines" className="underline underline-offset-3">
          Pipelines
        </Link>
        <span className="mx-2">/</span>
        <Link
          to="/pipelines/$pipelineId"
          params={{ pipelineId }}
          className="underline underline-offset-3"
        >
          {pipeline.data?.name ?? 'Pipeline'}
        </Link>
        <span className="mx-2">/</span>
        <span className="text-foreground">Compare</span>
      </div>

      <RunComparison pipelineId={pipelineId} pipelineName={pipeline.data?.name} runIds={runIds} />
    </div>
  )
}
