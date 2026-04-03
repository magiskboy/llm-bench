import type { UUID } from '@/lib/api/types'

export const qk = {
  llmEndpoints: () => ['llm-endpoints'] as const,
  llmEndpoint: (id: UUID) => ['llm-endpoints', id] as const,

  pipelines: () => ['pipelines'] as const,
  pipeline: (id: UUID) => ['pipelines', id] as const,

  runs: (limit: number) => ['runs', { limit }] as const,
  run: (id: UUID) => ['runs', id] as const,

  health: () => ['health'] as const,
}

