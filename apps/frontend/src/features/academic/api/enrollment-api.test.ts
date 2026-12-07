import { ENROLLMENT_IMPORT_XLSX_MIME } from '@sigoa/shared';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import {
  changeEnrollmentStatus,
  confirmEnrollmentImport,
  downloadEnrollmentImportTemplate,
  listEnrollments,
  previewEnrollmentImport,
  registerEnrollment,
} from './index';

const SAMPLE_OFFERING = {
  id: 'off-1',
  course: {
    id: 'course-1',
    code: 'SI-101',
    name: 'Algoritmos',
    cycle: 1,
    credits: 4,
  },
  semester: { id: 'sem-1', code: '2026-I' },
  group: 'A',
  teacher: null,
  updatedAt: '2026-06-01T10:00:00.000Z',
};

const SAMPLE_ENROLLMENT = {
  id: 'enr-1',
  courseOfferingId: 'off-1',
  student: {
    id: 'stu-1',
    code: 'TST-0001',
    fullName: 'Estudiante 1 Prueba',
  },
  status: 'ACTIVE' as const,
  suggestedNotEvaluatedReason: null,
  updatedAt: '2026-06-01T10:00:00.000Z',
};

describe('enrollment API client', () => {
  it('lists enrollments with offering header and pagination', async () => {
    server.use(
      http.get('*/course-offerings/off-1/enrollments', ({ request }) => {
        const url = new URL(request.url);
        return HttpResponse.json({
          offering: SAMPLE_OFFERING,
          items: [SAMPLE_ENROLLMENT],
          page: Number(url.searchParams.get('page') ?? 1),
          pageSize: Number(url.searchParams.get('pageSize') ?? 20),
          total: 1,
        });
      }),
    );

    const result = await listEnrollments({ courseOfferingId: 'off-1', page: 2, pageSize: 10 });
    expect(result).toEqual({
      offering: SAMPLE_OFFERING,
      items: [SAMPLE_ENROLLMENT],
      page: 2,
      pageSize: 10,
      total: 1,
    });
  });

  it('registers a student enrollment', async () => {
    server.use(
      http.post('*/course-offerings/off-1/enrollments', () =>
        HttpResponse.json(SAMPLE_ENROLLMENT, { status: 201 }),
      ),
    );

    const created = await registerEnrollment({
      courseOfferingId: 'off-1',
      data: {
        code: 'TST-0001',
        fullName: 'Estudiante 1 Prueba',
      },
    });
    expect(created).toEqual(SAMPLE_ENROLLMENT);
  });

  it('changes enrollment status and parses suggestedNotEvaluatedReason', async () => {
    const disabled = {
      ...SAMPLE_ENROLLMENT,
      status: 'DISABLED' as const,
      suggestedNotEvaluatedReason: 'DISABLED' as const,
    };

    server.use(
      http.patch('*/enrollments/enr-1/status', () => HttpResponse.json(disabled, { status: 200 })),
    );

    const updated = await changeEnrollmentStatus({
      enrollmentId: 'enr-1',
      data: { status: 'DISABLED' },
    });
    expect(updated).toEqual(disabled);
  });

  it('previews and confirms enrollment import with xlsx content type', async () => {
    const contentTypes: Array<string | null> = [];
    const modes: Array<string | null> = [];

    server.use(
      http.post('*/course-offerings/off-1/enrollments/import', ({ request }) => {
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
                code: 'TST-0001',
                fullName: 'Estudiante 1 Prueba',
                status: 'VALID',
                studentOrigin: 'NEW',
                errors: [],
              },
            ],
            validCount: 1,
            invalidCount: 0,
            importedCount: mode === 'confirm' ? 1 : 0,
            createdStudentsCount: 1,
            reusedStudentsCount: 0,
          },
          { status: mode === 'confirm' ? 201 : 200 },
        );
      }),
    );

    const file = new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], 'matricula.xlsx', {
      type: ENROLLMENT_IMPORT_XLSX_MIME,
    });

    const preview = await previewEnrollmentImport({ courseOfferingId: 'off-1', file });
    const confirm = await confirmEnrollmentImport({ courseOfferingId: 'off-1', file });

    expect(preview.importedCount).toBe(0);
    expect(confirm.importedCount).toBe(1);
    expect(modes).toEqual(['preview', 'confirm']);
    expect(contentTypes).toEqual([ENROLLMENT_IMPORT_XLSX_MIME, ENROLLMENT_IMPORT_XLSX_MIME]);
  });

  it('downloads the enrollment excel template', async () => {
    server.use(
      http.get('*/course-offerings/enrollments/excel-template', () =>
        HttpResponse.arrayBuffer(new Uint8Array([0x50, 0x4b, 0x03, 0x04]).buffer, {
          status: 200,
          headers: {
            'Content-Type': ENROLLMENT_IMPORT_XLSX_MIME,
            'Content-Disposition': 'attachment; filename="plantilla-matricula.xlsx"',
          },
        }),
      ),
    );

    const result = await downloadEnrollmentImportTemplate();
    expect(result.fileName).toBe('plantilla-matricula.xlsx');
    const rawBlob: unknown = result.blob;
    const byteSize =
      typeof rawBlob === 'string'
        ? rawBlob.length
        : rawBlob instanceof Blob
          ? rawBlob.size
          : (rawBlob as { byteLength?: number }).byteLength;
    expect(byteSize).toBeGreaterThan(0);
  });
});
