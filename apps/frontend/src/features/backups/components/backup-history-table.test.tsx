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
            failedBackup('b-db', 'DATABASE_UNREACHABLE'),
          ],
          page: 1,
          pageSize: 20,
          total: 3,
        }}
        isFetching={false}
        downloadingId={null}
        onPageChange={vi.fn()}
        onDownload={vi.fn()}
      />,
    );

    const toolText =
      screen.getByText(/No se encontró la herramienta de respaldo/i).textContent ?? '';
    const storageText =
      screen.getByText(/No se pudo escribir en la carpeta de respaldos/i).textContent ?? '';
    const dbText = screen.getByText(/No se pudo conectar a la base de datos/i).textContent ?? '';

    for (const label of [toolText, storageText, dbText]) {
      expect(label).not.toMatch(/\/backups|C:\\|postgresql:\/\//i);
    }
  });
});
