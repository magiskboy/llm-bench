import { RouterProvider } from "@tanstack/react-router"
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools"
import { router } from "@/routes"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { TooltipProvider } from "@/components/ui/tooltip"


const queryClient = new QueryClient()

function App() {
  return (
    <>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider delayDuration={200}>
          <RouterProvider router={router} />
          {import.meta.env.DEV ? (
            <TanStackRouterDevtools router={router} />
          ) : null}
        </TooltipProvider>
      </QueryClientProvider>
    </>
  )
}

export default App
