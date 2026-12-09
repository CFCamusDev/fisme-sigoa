import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import {
  downloadAlignmentMatrixPdf,
  getAlignmentMatrix,
  markAlignmentCells,
  openAlignmentMatrix,
  updateAlignmentMarkScale,
} from './index';

const SAMPLE_VIEW = {
  studyPlan: { id: 'sp-1', curriculumNumber: 4, version: 1, status: 'CURRENT' as const },
  catalogVersion: { id: 'cat-1', number: 1 },
  matrix: { id: 'mat-1', markScale: ['X'] },
  attributes: [{ id: 'attr-1', code: 'AG-C01', name: 'Atributo 1', order: 1 }],
  courses: [{ id: 'cur-1', cycle: 1, code: 'SI-101', name: 'Algoritmos', credits: 4 }],
  marks: [{ courseId: 'cur-1', attributeId: 'attr-1', mark: 'X' }],
};

describe('alignment-matrix API client', () => {
  it('fetches, opens, marks, updates scale and downloads pdf parsing responses', async () => {
    server.use(
      http.get('*/alignment-matrices/sp-1', () => HttpResponse.json(SAMPLE_VIEW)),
      http.post('*/alignment-matrices', () =>
        HttpResponse.json({ view: SAMPLE_VIEW, created: true }, { status: 201 }),
      ),
      http.put('*/alignment-matrices/mat-1/marks', () =>
        HttpResponse.json({ view: SAMPLE_VIEW, changed: 1 }),
      ),
      http.patch('*/alignment-matrices/mat-1/mark-scale', () =>
        HttpResponse.json({
          view: { ...SAMPLE_VIEW, matrix: { id: 'mat-1', markScale: ['I', 'R'] } },
          changed: 1,
        }),
      ),
      http.get(
        '*/alignment-matrices/mat-1/pdf',
        () =>
          new HttpResponse(new Blob(['%PDF-1.4'], { type: 'application/pdf' }), {
            status: 200,
            headers: {
              'Content-Type': 'application/pdf',
              'Content-Disposition': 'attachment; filename="anexo-8.pdf"',
            },
          }),
      ),
    );

    expect(await getAlignmentMatrix('sp-1')).toEqual(SAMPLE_VIEW);
    expect(await openAlignmentMatrix({ studyPlanId: 'sp-1' })).toEqual({
      view: SAMPLE_VIEW,
      created: true,
    });
    expect(
      await markAlignmentCells({
        matrixId: 'mat-1',
        changes: [{ courseId: 'cur-1', attributeId: 'attr-1', mark: 'X' }],
      }),
    ).toEqual({ view: SAMPLE_VIEW, changed: 1 });
    expect(
      await updateAlignmentMarkScale({
        matrixId: 'mat-1',
        markScale: ['I', 'R'],
      }),
    ).toMatchObject({ changed: 1 });

    const pdf = await downloadAlignmentMatrixPdf('mat-1');
    expect(pdf.fileName).toBe('anexo-8.pdf');
    const pdfSize = pdf.blob instanceof Blob ? pdf.blob.size : String(pdf.blob).length;
    expect(pdfSize).toBeGreaterThan(0);
  });

  it('rejects invalid payloads from the server', async () => {
    server.use(http.get('*/alignment-matrices/sp-1', () => HttpResponse.json({ invalid: true })));

    await expect(getAlignmentMatrix('sp-1')).rejects.toThrow();
  });
});
