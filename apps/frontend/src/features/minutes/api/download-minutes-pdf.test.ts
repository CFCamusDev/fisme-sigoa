import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/lib/axios';
import { downloadMinutesPdf } from './download-minutes-pdf';

describe('downloadMinutesPdf (T-047-05)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('requests the minutes pdf as blob and extracts the filename from Content-Disposition', async () => {
    const sampleBlob = new Blob(['%PDF-1.4\nActa'], { type: 'application/pdf' });
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      data: sampleBlob,
      headers: {
        'content-disposition': 'attachment; filename="acta-am-epis-01-2026-v1.pdf"',
      },
    });

    const result = await downloadMinutesPdf({
      minutesId: 'min-1',
      fallbackFileName: 'acta-fallback.pdf',
    });

    expect(getSpy).toHaveBeenCalledWith('/minutes/min-1/pdf', {
      responseType: 'blob',
    });
    expect(result.blob).toBe(sampleBlob);
    expect(result.fileName).toBe('acta-am-epis-01-2026-v1.pdf');
  });

  it('uses fallbackFileName when Content-Disposition is missing', async () => {
    const sampleBlob = new Blob(['%PDF-1.4'], { type: 'application/pdf' });
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      data: sampleBlob,
      headers: {},
    });

    const result = await downloadMinutesPdf({
      minutesId: 'min-1',
      fallbackFileName: 'acta-am-epis-01-2026.pdf',
    });

    expect(result.fileName).toBe('acta-am-epis-01-2026.pdf');
  });
});
