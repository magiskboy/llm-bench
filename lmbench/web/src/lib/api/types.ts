export type ISODateTime = string
export type UUID = string

export type LLMEndpointOut = {
  id: UUID
  name: string
  base_url: string
  api_key: string | null
  timeout_seconds: number
  extra_headers: Record<string, string>
  created_at: ISODateTime
  updated_at: ISODateTime
}

export type LLMEndpointCreate = {
  name: string
  base_url: string
  api_key?: string | null
  timeout_seconds?: number
  extra_headers?: Record<string, string>
}

/** OpenAI-compatible `GET /v1/models` (proxied). */
export type OpenAIModelsListOut = {
  data: { id: string }[]
}

export type LLMEndpointUpdate = Partial<LLMEndpointCreate>

export type ParamFieldKind = 'text' | 'number' | 'integer' | 'boolean' | 'file' | 'json'

export type ParamFieldOut = {
  key: string
  label: string
  kind: ParamFieldKind
  required?: boolean
  hint: string
  default?: unknown
  placeholder?: string | null
  min_value?: number | null
  max_value?: number | null
  accept?: string | null
}

export type BenchmarkTypeOut = {
  id: string
  label: string
  description: string
  inputs_description: string
  outputs_description: string
  param_fields: ParamFieldOut[]
}

export type UploadOut = {
  path: string
}

export type PipelineOut = {
  id: UUID
  name: string
  benchmark_type: string
  /** OpenAI `model` id for chat completions (set per pipeline). */
  model: string | null
  params: Record<string, unknown>
  llm_endpoint_id: UUID | null
  created_at: ISODateTime
  updated_at: ISODateTime
  /** True once this pipeline has at least one run; updates are forbidden. */
  locked: boolean
}

export type PipelineCreate = {
  name: string
  benchmark_type: string
  model?: string | null
  params?: Record<string, unknown>
  llm_endpoint_id?: UUID | null
}

export type PipelineUpdate = Partial<PipelineCreate>

export type PipelineRunStartOut = {
  run_id: UUID
  rq_job_id: string
}

/** Labels attached when starting a run (server config, algorithm, etc.). */
export type PipelineRunStartIn = {
  metadata?: Record<string, string>
}

/** Artifact entry stored on a finished run (worker sets name + path). */
export type RunArtifactOut = {
  name: string
  path: string
}

export type PrimaryMetricOut = {
  key: string
  value: number | string
  unit?: string | null
  higher_is_better?: boolean
}

/** Normalized summary from adapters (may include extra keys). */
export type RunSummaryOut = {
  benchmark_type?: string
  primary_metrics?: PrimaryMetricOut[]
  metadata?: Record<string, unknown>
} & Record<string, unknown>

export type RunProgressOut = {
  step: string
  message?: string | null
  current?: number | null
  total?: number | null
  unit?: string | null
  percent?: number | null
  detail?: Record<string, unknown>
}

export type PipelineRunOut = {
  id: UUID
  pipeline_id: UUID
  status: string
  rq_job_id: string | null
  created_at: ISODateTime
  started_at: ISODateTime | null
  finished_at: ISODateTime | null
  error: string | null
  summary: RunSummaryOut | null
  artifacts: RunArtifactOut[] | null
  /** User-supplied key-value labels at start time (for comparing runs). */
  metadata: Record<string, string>
  /** Latest in-run progress while status is non-terminal; null after completion. */
  progress?: RunProgressOut | null
}

