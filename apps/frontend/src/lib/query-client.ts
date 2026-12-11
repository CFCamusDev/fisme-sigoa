import { MutationCache, QueryClient, type QueryKey } from '@tanstack/react-query';
import { ApiError } from './api-error';

export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= 2) {
    return false;
  }

  if (error instanceof ApiError) {
    // Errores 4xx (solicitud incorrecta, no autorizado, etc.) no deben reintentarse
    if (error.status && error.status >= 400 && error.status < 500) {
      return false;
    }
    // Errores de red o 5xx se reintentan hasta 2 veces
    return true;
  }

  return false;
}

/** Metadatos de una mutación que refresca consultas ajenas a su feature tras tener éxito. */
export interface InvalidatingMutationMeta {
  readonly invalidates: readonly QueryKey[];
}

function readInvalidates(meta: Record<string, unknown> | undefined): readonly QueryKey[] {
  const keys = meta?.['invalidates'];
  return Array.isArray(keys) ? (keys as QueryKey[]) : [];
}

/**
 * Cliente de consultas de la aplicación. Una mutación puede declarar en `meta.invalidates` las
 * claves que debe refrescar al tener éxito (p. ej. «Primeros pasos», HU-095): un solo punto, sin que
 * `lib` conozca ninguna feature. `cancelRefetch: false` evita lanzar otra lectura si ya hay una en
 * vuelo (N mutaciones seguidas → una sola petición).
 */
export function createQueryClient(): QueryClient {
  // El caché necesita el cliente que se crea justo después: se resuelve al ejecutar la mutación.
  const holder: { client?: QueryClient } = {};
  const mutationCache = new MutationCache({
    onSuccess: (_data, _variables, _context, mutation) => {
      for (const queryKey of readInvalidates(mutation.meta)) {
        void holder.client?.invalidateQueries({ queryKey }, { cancelRefetch: false });
      }
    },
  });
  const client = new QueryClient({
    mutationCache,
    defaultOptions: {
      queries: {
        staleTime: 30 * 1000,
        refetchOnWindowFocus: false,
        retry: shouldRetryQuery,
      },
    },
  });
  holder.client = client;
  return client;
}

export const queryClient = createQueryClient();
