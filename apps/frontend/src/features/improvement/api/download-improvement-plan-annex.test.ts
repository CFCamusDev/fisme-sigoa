import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api-error';
import { server } from '@/test/msw/server';
import { downloadImprovementPlanAnnex } from './download-improvement-plan-annex';

describe('downloadImprovementPlanAnnex (HU-068)', () => {
  it('returns the pdf blob with the file name of the response', async () => {
    server.use(
      http.get(
        '*/improvement-plans/plan-1/annex-4/pdf',
        () =>
          new HttpResponse('%PDF-1.4', {
            headers: {
              'Content-Type': 'application/pdf',
              'Content-Disposition': 'attachment; filename="fo-04-plan-mejora-2027-v1.pdf"',
            },
          }),
      ),
    );

    const result = await downloadImprovementPlanAnnex('plan-1');

    expect(result.fileName).toBe('fo-04-plan-mejora-2027-v1.pdf');
    expect(Buffer.from(result.blob as unknown as ArrayBuffer).toString()).toBe('%PDF-1.4');
  });

  it('falls back to a default file name and encodes the plan id', async () => {
    let requestedUrl = '';
    server.use(
      http.get('*/improvement-plans/*/annex-4/pdf', ({ request }) => {
        requestedUrl = request.url;
        return new HttpResponse('%PDF-1.4', { headers: { 'Content-Type': 'application/pdf' } });
      }),
    );

    const result = await downloadImprovementPlanAnnex('plan/1');

    expect(requestedUrl).toContain('/improvement-plans/plan%2F1/annex-4/pdf');
    expect(result.fileName).toBe('anexo-4-plan-de-mejora.pdf');
  });

  it('turns a blob error response into a typed ApiError', async () => {
    server.use(
      http.get('*/improvement-plans/plan-1/annex-4/pdf', () =>
        HttpResponse.json(
          { error: { code: 'NOT_FOUND', message: 'No se encontró el plan de mejora.' } },
          { status: 404 },
        ),
      ),
    );

    await expect(downloadImprovementPlanAnnex('plan-1')).rejects.toMatchObject({
      status: 404,
      message: 'No se encontró el plan de mejora.',
    });
    await expect(downloadImprovementPlanAnnex('plan-1')).rejects.toBeInstanceOf(ApiError);
  });
});
