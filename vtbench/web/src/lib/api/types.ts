export type ISODateTime = string
export type UUID = string

export type LLMEndpointOut = {
  id: UUID
  name: string
  base_url: string
  model: string
  api_key: string | null
  timeout_seconds: number
  extra_headers: Record<string, string>
  created_at: ISODateTime
  updated_at: ISODateTime
}

export type LLMEndpointCreate = {
  name: string
  base_url: string
  model: string
  api_key?: string | null
  timeout_seconds?: number
  extra_headers?: Record<string, string>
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
  params: Record<string, unknown>
  llm_endpoint_id: UUID | null
  created_at: ISODateTime
  updated_at: ISODateTime
}

export type PipelineCreate = {
  name: string
  benchmark_type: string
  params?: Record<string, unknown>
  llm_endpoint_id?: UUID | null
}

export type PipelineUpdate = Partial<PipelineCreate>

export type PipelineRunStartOut = {
  run_id: UUID
  rq_job_id: string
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
  summary: Record<string, unknown> | null
  artifacts: Array<Record<string, unknown>> | null
}

