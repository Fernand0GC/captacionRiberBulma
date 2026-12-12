import type { QueryClient } from '@tanstack/react-query'

// Los distintos QueryProvider comparten el cliente. Registro sin conexión no necesita cargar React Query.
let client: QueryClient | undefined

export function getSessionQueryClient(create: () => QueryClient): QueryClient {
  return client ??= create()
}

export function clearSessionQueries(): void {
  client?.clear()
}
