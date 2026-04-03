import { createFileRoute, Outlet } from '@tanstack/react-router'

export const Route = createFileRoute('/llm-endpoints')({
  component: LlmEndpointsLayout,
})

function LlmEndpointsLayout() {
  return <Outlet />
}
