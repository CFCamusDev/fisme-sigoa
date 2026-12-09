import { COURSE_IMPORT_XLSX_MIME } from '@sigoa/shared';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import {
  confirmCourseImport,
  downloadCourseImportTemplate,
  listCourses,
  previewCourseImport,
  registerCourse,
} from './index';

const SAMPLE_COURSE = {
  id: 'course-1',
  cycle: 1,
  code: 'SI-101',
  name: 'Algoritmos y Estructura de Datos',
  credits: 4,
  createdAt: '2026-05-10T10:00:00.000Z',
};

describe('course API client', () => {
  it('lists courses with pagination', async () => {
    server.use(
      http.get('*/study-plans/sp-1/courses', ({ request }) => {
        const url = new URL(request.url);
        return HttpResponse.json({
          items: [SAMPLE_COURSE],
          page: Number(url.searchParams.get('page') ?? 1),
          pageSize: Number(url.searchParams.get('pageSize') ?? 20),
          total: 1,
        });
      }),
    );

    const result = await listCourses({ studyPlanId: 'sp-1', page: 2, pageSize: 10 });
    expect(result).toEqual({
      items: [SAMPLE_COURSE],
      page: 2,
      pageSize: 10,
      total: 1,
    });
  });

  it('registers a course', async () => {
    server.use(
      http.post('*/study-plans/sp-1/courses', () =>
        HttpResponse.json(SAMPLE_COURSE, { status: 201 }),
      ),
    );

    const created = await registerCourse({
      studyPlanId: 'sp-1',
      data: {
        cycle: 1,
        code: 'SI-101',
        name: 'Algoritmos y Estructura de Datos',
        credits: 4,
      },
    });
    expect(created).toEqual(SAMPLE_COURSE);
  });

  it('previews and confirms an import with the xlsx content type', async () => {
    const contentTypes: Array<string | null> = [];
    const modes: Array<string | null> = [];

    server.use(
      http.post('*/study-plans/sp-1/courses/import', ({ request }) => {
        const url = new URL(request.url);
        const mode = url.searchParams.get('mode');
        contentTypes.push(request.headers.get('content-type'));
        modes.push(mode);

        return HttpResponse.json(
          {
            mode: mode === 'confirm' ? 'confirm' : 'preview',
            rows: [
              {
                rowNumber: 2,
                status: 'VALID',
                cycle: 1,
                code: 'SI-101',
                name: 'Algoritmos',
                credits: 4,
                errors: [],
              },
            ],
            validCount: 1,
            invalidCount: 0,
            importedCount: mode === 'confirm' ? 1 : 0,
          },
          { status: mode === 'confirm' ? 201 : 200 },
        );
      }),
    );

    const file = new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], 'cursos.xlsx', {
      type: COURSE_IMPORT_XLSX_MIME,
    });

    const preview = await previewCourseImport({ studyPlanId: 'sp-1', file });
    const confirmed = await confirmCourseImport({ studyPlanId: 'sp-1', file });

    expect(preview.importedCount).toBe(0);
    expect(confirmed.importedCount).toBe(1);
    expect(modes).toEqual(['preview', 'confirm']);
    expect(contentTypes).toEqual([COURSE_IMPORT_XLSX_MIME, COURSE_IMPORT_XLSX_MIME]);
  });

  it('parses the response with the shared schema', async () => {
    server.use(
      http.post('*/study-plans/sp-1/courses', () =>
        HttpResponse.json({ unexpected: true }, { status: 201 }),
      ),
    );

    await expect(
      registerCourse({
        studyPlanId: 'sp-1',
        data: { cycle: 1, code: 'SI-101', name: 'Algoritmos', credits: 4 },
      }),
    ).rejects.toThrow();
  });

  it('downloads the template with the server file name', async () => {
    server.use(
      http.get('*/study-plans/courses/excel-template', () =>
        HttpResponse.arrayBuffer(new Uint8Array([0x50, 0x4b, 0x03, 0x04]).buffer, {
          status: 200,
          headers: {
            'Content-Type': COURSE_IMPORT_XLSX_MIME,
            'Content-Disposition': 'attachment; filename="plantilla-cursos-v2.xlsx"',
          },
        }),
      ),
    );

    const result = await downloadCourseImportTemplate();
    expect(result.fileName).toBe('plantilla-cursos-v2.xlsx');
    const byteLength =
      result.blob instanceof Blob
        ? result.blob.size
        : typeof result.blob === 'string'
          ? (result.blob as string).length
          : (result.blob as unknown as Uint8Array).byteLength;
    expect(byteLength).toBe(4);
  });
});
