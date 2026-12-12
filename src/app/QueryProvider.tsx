import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { getSessionQueryClient } from './sessionQueryClient'

const createClient = () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } } })

export function QueryProvider({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={getSessionQueryClient(createClient)}>{children}</QueryClientProvider>
}
