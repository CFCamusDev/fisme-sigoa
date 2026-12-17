import { render, screen } from '@testing-library/react';
import type { BackupDto } from '@sigoa/shared';
import { describe, expect, it, vi } from 'vitest';
import { BackupsTable } from './backups-table';

function failedBackup(
  id: string,
  failureReason: NonNullable<BackupDto['failureReason']>,
): BackupDto {
  return {
    id,
    type: 'MANUAL',
    status: 'FAILED',
    fileName: `sigoa-manual-${id}.sql.gz`,
    sizeBytes: null,
    sha256: null,
    startedAt: '2026-12-14T10:00:00.000Z',
    completedAt: '2026-12-14T10:00:05.000Z',
    requestedByName: 'Alba Prueba',
    failureReason,
    fileAvailable: false,
  };
}

describe('BackupsTable (HU-096, T-096-03)', () => {
  it('shows a cause label without paths', () => {
    render(
      <BackupsTable
        data={{
          items: [
            failedBackup('b-tool', 'TOOL_MISSING'),
            failedBackup('b-storage', 'STORAGE_NOT_WRITABLE'),
            failedBackup('b-dump', 'DUMP_FAILED'),
            failedBackup('b-space', 'INSUFFICIENT_SPACE'),
          ],
          page: 1,
          pageSize: 20,
          total: 4,
        }}
        isFetching={false}
        downloadingId={null}
        onPageChange={vi.fn()}
        onDownload={vi.fn()}
      />,
    );

    const toolText = screen.getByText(/No se encontró pg_dump/i).textContent ?? '';
    const storageText =
      screen.getByText(/El directorio de respaldos no es escribible/i).textContent ?? '';
    const dumpText = screen.getByText(/Falló la ejecución de pg_dump/i).textContent ?? '';
    const spaceText = screen.getByText(/Espacio insuficiente en disco/i).textContent ?? '';

    for (const label of [toolText, storageText, dumpText, spaceText]) {
      expect(label).not.toMatch(/\/backups|C:\\|postgresql:\/\//i);
    }
  });
});
