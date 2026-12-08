import { ApiError } from '@/lib/api-error';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { downloadAnnex11Pdf, getAnnex11 } from './index';

const SAMPLE = {
  measurement: { id: 'meas-1', status: 'REVIEWED' },
  general: {
    attributeName: 'Análisis de problemas',
    courseName: 'Programación',
    cycleAndCurriculum: 'Ciclo 3 · Currículo 2',
    evidence: 'Rúbrica del trabajo final',
    teacherName: null,
    semesterCode: '2026-I',
  },
  threshold: 14,
  goal: 70,
  indicators: [
    {
      indicatorId: 'ind-1',
      code: 'ID01',
      achievedCount: 15,
      notAchievedCount: 5,
      evaluatedCount: 20,
      percentage: 75,
    },
  ],
  indirect: null,
  students: [],
};

describe('annex 11 API client', () => {
  it('fetches and parses the processing of the measurement', async () => {
    server.use(http.get('*/measurements/meas-1/annex-11', () => HttpResponse.json(SAMPLE)));

    const annex = await getAnnex11('meas-1');

    expect(annex.indicators[0]).toMatchObject({ code: 'ID01', percentage: 75 });
    expect(annex.general.teacherName).toBeNull();
  });

  it('rejects a response that does not match the contract', async () => {
    server.use(
      http.get('*/measurements/meas-1/annex-11', () =>
        HttpResponse.json({ ...SAMPLE, goal: 'alto' }),
      ),
    );

    await expect(getAnnex11('meas-1')).rejects.toThrow();
  });

  it('downloads the pdf with the file name of the server', async () => {
    server.use(
      http.get(
        '*/measurements/meas-1/annex-11/pdf',
        () =>
          new HttpResponse(new Blob(['%PDF-1.4'], { type: 'application/pdf' }), {
            headers: {
              'Content-Type': 'application/pdf',
              'Content-Disposition': 'attachment; filename="anexo-11-2026-i-v1.pdf"',
            },
          }),
      ),
    );

    const result = await downloadAnnex11Pdf('meas-1');

    expect(result.fileName).toBe('anexo-11-2026-i-v1.pdf');
    const size = result.blob instanceof Blob ? result.blob.size : String(result.blob).length;
    expect(size).toBeGreaterThan(0);
  });

  it('turns a json error of the pdf endpoint into a typed ApiError', async () => {
    server.use(
      http.get('*/measurements/meas-1/annex-11/pdf', () =>
        HttpResponse.json(
          { error: { code: 'CONFLICT', message: 'La medición aún no está revisada.' } },
          { status: 409 },
        ),
      ),
    );

    await expect(downloadAnnex11Pdf('meas-1')).rejects.toMatchObject({
      status: 409,
      message: 'La medición aún no está revisada.',
    });
    await expect(downloadAnnex11Pdf('meas-1')).rejects.toBeInstanceOf(ApiError);
  });
});
