import type { UUID } from '@/lib/api/types'

export const qk = {
  benchmarkTypes: () => ['benchmark-types'] as const,

  llmEndpoints: () => ['llm-endpoints'] as const,
  llmEndpoint: (id: UUID) => ['llm-endpoints', id] as const,
  llmEndpointModels: (id: UUID) => ['llm-endpoints', id, 'models'] as const,

  pipelines: () => ['pipelines'] as const,
  pipeline: (id: UUID) => ['pipelines', id] as const,

  runs: (limit: number) => ['runs', { limit }] as const,
  run: (id: UUID) => ['runs', id] as const,
}

