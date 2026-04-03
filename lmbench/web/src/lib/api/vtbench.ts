import { apiFetch } from './http'
import type {
  BenchmarkTypeOut,
  LLMEndpointCreate,
  LLMEndpointOut,
  LLMEndpointUpdate,
  OpenAIModelsListOut,
  PipelineCreate,
  PipelineOut,
  PipelineRunOut,
  PipelineRunStartIn,
  PipelineRunStartOut,
  PipelineUpdate,
  UploadOut,
  UUID,
} from './types'

export const lmbenchApi = {
  benchmarkTypes: {
    list: () => apiFetch<BenchmarkTypeOut[]>('/api/benchmark-types'),
  },

  uploads: {
    post: (file: File) => {
      const fd = new FormData()
      fd.append('file', file)
      return apiFetch<UploadOut>('/api/uploads', { method: 'POST', body: fd })
    },
  },

  llmEndpoints: {
    list: () => apiFetch<LLMEndpointOut[]>('/api/llm-endpoints'),
    get: (endpointId: UUID) => apiFetch<LLMEndpointOut>(`/api/llm-endpoints/${endpointId}`),
    create: (body: LLMEndpointCreate) =>
      apiFetch<LLMEndpointOut>('/api/llm-endpoints', { method: 'POST', json: body }),
    replace: (endpointId: UUID, body: LLMEndpointCreate) =>
      apiFetch<LLMEndpointOut>(`/api/llm-endpoints/${endpointId}`, { method: 'PUT', json: body }),
    patch: (endpointId: UUID, body: LLMEndpointUpdate) =>
      apiFetch<LLMEndpointOut>(`/api/llm-endpoints/${endpointId}`, { method: 'PATCH', json: body }),
    delete: (endpointId: UUID) =>
      apiFetch<void>(`/api/llm-endpoints/${endpointId}`, { method: 'DELETE' }),
    /** OpenAI-compatible `GET {base_url}/models` using stored credentials. */
    listModels: (endpointId: UUID) =>
      apiFetch<OpenAIModelsListOut>(`/api/llm-endpoints/${endpointId}/models`),
  },

  pipelines: {
    list: () => apiFetch<PipelineOut[]>('/api/pipelines'),
    get: (pipelineId: UUID) => apiFetch<PipelineOut>(`/api/pipelines/${pipelineId}`),
    create: (body: PipelineCreate) =>
      apiFetch<PipelineOut>('/api/pipelines', { method: 'POST', json: body }),
    replace: (pipelineId: UUID, body: PipelineCreate) =>
      apiFetch<PipelineOut>(`/api/pipelines/${pipelineId}`, { method: 'PUT', json: body }),
    patch: (pipelineId: UUID, body: PipelineUpdate) =>
      apiFetch<PipelineOut>(`/api/pipelines/${pipelineId}`, { method: 'PATCH', json: body }),
    delete: (pipelineId: UUID) =>
      apiFetch<void>(`/api/pipelines/${pipelineId}`, { method: 'DELETE' }),
    startRun: (pipelineId: UUID, body?: PipelineRunStartIn) =>
      apiFetch<PipelineRunStartOut>(`/api/pipelines/${pipelineId}/runs`, {
        method: 'POST',
        json: body ?? {},
      }),
  },

  runs: {
    list: (limit: number) => apiFetch<PipelineRunOut[]>(`/api/runs?limit=${encodeURIComponent(limit)}`),
    get: (runId: UUID) => apiFetch<PipelineRunOut>(`/api/runs/${runId}`),
    /** Same-origin URL for `<a download>` or `window.location`. */
    artifactDownloadUrl: (runId: UUID, artifactIndex: number) =>
      `/api/runs/${encodeURIComponent(runId)}/artifacts/${artifactIndex}`,
  },

  health: () => apiFetch<unknown>('/health'),
}

