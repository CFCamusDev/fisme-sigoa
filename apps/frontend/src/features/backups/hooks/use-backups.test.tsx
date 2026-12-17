import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { StrictMode, type ReactNode } from 'react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-error';
import * as blobDownload from '@/lib/blob-download';
import { server } from '@/test/msw/server';
import { useBackups } from './use-backups';
import { useDownloadBackup } from './use-download-backup';
import { useExecuteBackup } from './use-execute-backup';

let saveBlobFile: ReturnType<typeof vi.spyOn>;

function backup(overrides: Record<string, unknown> = {}) {
  return {
    id: 'b-1',
    type: 'MANUAL',
    status: 'COMPLETED',
    fileName: 'sigoa-manual-20261201-020000-b-1.sql.gz',
    sizeBytes: 2048,
    sha256: 'a'.repeat(64),
    startedAt: '2026-12-01T02:00:00.000Z',
    completedAt: '2026-12-01T02:01:00.000Z',
    requestedByName: 'Alba Prueba',
    failureReason: null,
    fileAvailable: true,
    ...overrides,
  };
}

const page = (items: unknown[]) => ({ items, page: 1, pageSize: 20, total: items.length });

function createWrapper(strict = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Wrapper({ children }: { children: ReactNode }) {
    const tree = <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    return strict ? <StrictMode>{tree}</StrictMode> : tree;
  };
}

/** Promesa controlada: retiene una respuesta hasta `release()` (nunca `delay(N)`). */
function createGate() {
  let release: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { opened, release };
}

beforeEach(() => {
  saveBlobFile = vi.spyOn(blobDownload, 'saveBlobFile').mockImplementation(() => {});
});

afterEach(() => {
  saveBlobFile.mockRestore();
});

describe('useBackups (HU-072, T-072-13)', () => {
  it('loads the history and sends only pagination params', async () => {
    let received = '';
    server.use(
      http.get('*/backups', ({ request }) => {
        received = new URL(request.url).search;
        return HttpResponse.json(page([backup()]));
      }),
    );

    const { result } = renderHook(() => useBackups({ page: 2, pageSize: 10 }), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(received).toBe('?page=2&pageSize=10');
    expect(result.current.data?.items[0]?.id).toBe('b-1');
  });

  it('polls only while a backup is in progress and stops afterwards', async () => {
    let calls = 0;
    server.use(
      http.get('*/backups', () => {
        calls += 1;
        return HttpResponse.json(
          page([
            backup(
              calls < 3
                ? {
                    status: 'IN_PROGRESS',
                    sizeBytes: null,
                    sha256: null,
                    completedAt: null,
                    fileAvailable: false,
                  }
                : {},
            ),
          ]),
        );
      }),
    );

    const { result } = renderHook(() => useBackups({}, { pollIntervalMs: 20 }), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.data?.items[0]?.status).toBe('COMPLETED'));
    expect(calls).toBe(3);
    // Sin backup en curso no hay más consultas: se espera una señal, no una pausa fija.
    const settled = calls;
    await act(async () => {
      await result.current.refetch();
    });
    expect(calls).toBe(settled + 1);
  });

  it('does not poll when nothing is in progress', async () => {
    let calls = 0;
    server.use(
      http.get('*/backups', () => {
        calls += 1;
        return HttpResponse.json(page([backup()]));
      }),
    );

    const { result } = renderHook(() => useBackups({}, { pollIntervalMs: 10 }), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    await act(async () => {
      await result.current.refetch();
    });
    expect(calls).toBe(2);
  });
});

describe('useExecuteBackup (HU-072, T-072-13)', () => {
  it('shares a single request between simultaneous callers, also under StrictMode', async () => {
    let posts = 0;
    const gate = createGate();
    server.use(
      http.post('*/backups', async () => {
        posts += 1;
        await gate.opened;
        return HttpResponse.json(
          backup({
            status: 'IN_PROGRESS',
            sizeBytes: null,
            sha256: null,
            completedAt: null,
            fileAvailable: false,
          }),
          { status: 202 },
        );
      }),
      http.get('*/backups', () => HttpResponse.json(page([]))),
    );
    const { result } = renderHook(() => useExecuteBackup(), { wrapper: createWrapper(true) });

    let results: Array<{ id: string }> = [];
    const running = act(async () => {
      const calls = Promise.all([
        result.current.mutateAsync(),
        result.current.mutateAsync(),
        result.current.mutateAsync(),
      ]);
      gate.release();
      results = await calls;
    });
    await running;

    expect(posts).toBe(1);
    expect(results.map((item) => item.id)).toEqual(['b-1', 'b-1', 'b-1']);
    await waitFor(() => expect(result.current.isPending).toBe(false));
  });

  it('exposes the 409 as a typed error', async () => {
    server.use(
      http.post('*/backups', () =>
        HttpResponse.json(
          { error: { code: 'CONFLICT', message: 'Ya hay un backup en curso.' } },
          { status: 409 },
        ),
      ),
      http.get('*/backups', () => HttpResponse.json(page([]))),
    );
    const { result } = renderHook(() => useExecuteBackup(), { wrapper: createWrapper() });

    await act(async () => {
      await result.current.mutateAsync().catch(() => undefined);
    });

    await waitFor(() => expect(result.current.error).toBeInstanceOf(ApiError));
    expect(result.current.error).toMatchObject({ status: 409, code: 'CONFLICT' });
  });
});

describe('useDownloadBackup (HU-072, T-072-13)', () => {
  it('downloads the blob once for simultaneous callers and saves it with the server name', async () => {
    let gets = 0;
    const gate = createGate();
    server.use(
      http.get('*/backups/b-1/descarga', async () => {
        gets += 1;
        await gate.opened;
        return new HttpResponse(new TextEncoder().encode('gzip-bytes'), {
          status: 200,
          headers: {
            'Content-Type': 'application/gzip',
            'Content-Disposition': 'attachment; filename="sigoa-manual-b-1.sql.gz"',
          },
        });
      }),
    );
    const { result } = renderHook(() => useDownloadBackup(), { wrapper: createWrapper(true) });

    await act(async () => {
      const calls = Promise.all([
        result.current.mutateAsync('b-1'),
        result.current.mutateAsync('b-1'),
      ]);
      gate.release();
      await calls;
    });

    expect(gets).toBe(1);
    expect(saveBlobFile).toHaveBeenCalledTimes(1);
    expect(saveBlobFile.mock.calls[0]?.[1]).toBe('sigoa-manual-b-1.sql.gz');
    await waitFor(() => expect(result.current.isPending).toBe(false));
  });

  it('turns a blob error payload into an ApiError and saves nothing', async () => {
    server.use(
      http.get('*/backups/b-2/descarga', () =>
        HttpResponse.json(
          { error: { code: 'NOT_FOUND', message: 'El archivo del backup ya no está disponible.' } },
          { status: 404 },
        ),
      ),
    );
    const { result } = renderHook(() => useDownloadBackup(), { wrapper: createWrapper() });

    await act(async () => {
      await result.current.mutateAsync('b-2').catch(() => undefined);
    });

    await waitFor(() =>
      expect(result.current.error).toMatchObject({ status: 404, code: 'NOT_FOUND' }),
    );
    expect(saveBlobFile).not.toHaveBeenCalled();
  });
});
