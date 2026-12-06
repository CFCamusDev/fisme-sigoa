import { COURSE_IMPORT_XLSX_MIME } from '@sigoa/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import * as blobDownload from '@/lib/blob-download';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { CourseImportDialog } from './course-import-dialog';

function createXlsxFile(name = 'cursos.xlsx'): File {
  return new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], name, {
    type: COURSE_IMPORT_XLSX_MIME,
  });
}

describe('CourseImportDialog', () => {
  it('shows the preview with errors before confirming', async () => {
    const user = userEvent.setup();
    server.use(
      http.post('*/study-plans/sp-1/courses/import', () =>
        HttpResponse.json({
          mode: 'preview',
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
            {
              rowNumber: 3,
              status: 'INVALID',
              cycle: null,
              code: null,
              name: 'Curso sin ciclo',
              credits: null,
              errors: ['Indica el ciclo del curso', 'Indica el código del curso'],
            },
          ],
          validCount: 1,
          invalidCount: 1,
          importedCount: 0,
        }),
      ),
    );

    renderWithProviders(
      <CourseImportDialog studyPlanId="sp-1" open={true} onOpenChange={vi.fn()} />,
    );

    const fileInput = await screen.findByLabelText(/Archivo Excel/i);
    await user.upload(fileInput, createXlsxFile());

    expect(
      await screen.findByText(/Vista previa: 1 válida\(s\) · 1 con error/i),
    ).toBeInTheDocument();
    expect(screen.getByText('SI-101')).toBeInTheDocument();
    expect(screen.getByText(/Indica el ciclo del curso/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirmar importación' })).toBeEnabled();
  });

  it('cancelling the preview sends no confirm request', async () => {
    const user = userEvent.setup();
    let confirmCalls = 0;

    server.use(
      http.post('*/study-plans/sp-1/courses/import', ({ request }) => {
        const mode = new URL(request.url).searchParams.get('mode');
        if (mode === 'confirm') {
          confirmCalls += 1;
        }
        return HttpResponse.json({
          mode: 'preview',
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
          importedCount: 0,
        });
      }),
    );

    const onOpenChange = vi.fn();
    renderWithProviders(
      <CourseImportDialog studyPlanId="sp-1" open={true} onOpenChange={onOpenChange} />,
    );

    await user.upload(await screen.findByLabelText(/Archivo Excel/i), createXlsxFile());
    await screen.findByText(/Vista previa: 1 válida\(s\)/i);

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(confirmCalls).toBe(0);
  });

  it('confirms and shows the imported count', async () => {
    const user = userEvent.setup();
    const onImported = vi.fn();

    server.use(
      http.post('*/study-plans/sp-1/courses/import', ({ request }) => {
        const mode = new URL(request.url).searchParams.get('mode');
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

    renderWithProviders(
      <CourseImportDialog
        studyPlanId="sp-1"
        open={true}
        onOpenChange={vi.fn()}
        onImported={onImported}
      />,
    );

    await user.upload(await screen.findByLabelText(/Archivo Excel/i), createXlsxFile());
    await screen.findByText(/Vista previa: 1 válida\(s\)/i);

    await user.click(screen.getByRole('button', { name: 'Confirmar importación' }));

    expect(await screen.findByText(/1 curso\(s\) importados correctamente/i)).toBeInTheDocument();
    expect(onImported).toHaveBeenCalledWith(1);
  });

  it('disables confirm without valid rows', async () => {
    const user = userEvent.setup();
    server.use(
      http.post('*/study-plans/sp-1/courses/import', () =>
        HttpResponse.json({
          mode: 'preview',
          rows: [
            {
              rowNumber: 2,
              status: 'INVALID',
              cycle: 99,
              code: 'SI-101',
              name: 'Invalido',
              credits: 4,
              errors: ['El ciclo no puede superar 12'],
            },
          ],
          validCount: 0,
          invalidCount: 1,
          importedCount: 0,
        }),
      ),
    );

    renderWithProviders(
      <CourseImportDialog studyPlanId="sp-1" open={true} onOpenChange={vi.fn()} />,
    );

    await user.upload(await screen.findByLabelText(/Archivo Excel/i), createXlsxFile());
    await screen.findByText(/0 válida\(s\) · 1 con error/i);

    expect(screen.getByRole('button', { name: 'Confirmar importación' })).toBeDisabled();
  });

  it('shows the typed error for a wrong template', async () => {
    const user = userEvent.setup();
    server.use(
      http.post('*/study-plans/sp-1/courses/import', () =>
        HttpResponse.json(
          {
            error: {
              code: 'VALIDATION_ERROR',
              message:
                'Los encabezados del archivo no corresponden a la plantilla de cursos (Ciclo, Código, Nombre, Créditos).',
            },
          },
          { status: 400 },
        ),
      ),
    );

    renderWithProviders(
      <CourseImportDialog studyPlanId="sp-1" open={true} onOpenChange={vi.fn()} />,
    );

    await user.upload(await screen.findByLabelText(/Archivo Excel/i), createXlsxFile());

    expect(
      await screen.findByText(
        /Los encabezados del archivo no corresponden a la plantilla de cursos/i,
      ),
    ).toBeInTheDocument();
  });

  it('sends a single confirm request on double click', async () => {
    const user = userEvent.setup();
    let confirmCalls = 0;
    let releaseConfirm!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseConfirm = resolve;
    });

    server.use(
      http.post('*/study-plans/sp-1/courses/import', async ({ request }) => {
        const mode = new URL(request.url).searchParams.get('mode');
        if (mode === 'confirm') {
          confirmCalls += 1;
          await gate;
          return HttpResponse.json(
            {
              mode: 'confirm',
              rows: [],
              validCount: 1,
              invalidCount: 0,
              importedCount: 1,
            },
            { status: 201 },
          );
        }

        return HttpResponse.json({
          mode: 'preview',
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
          importedCount: 0,
        });
      }),
    );

    renderWithProviders(
      <CourseImportDialog studyPlanId="sp-1" open={true} onOpenChange={vi.fn()} />,
    );

    await user.upload(await screen.findByLabelText(/Archivo Excel/i), createXlsxFile());
    const confirmBtn = await screen.findByRole('button', { name: 'Confirmar importación' });

    await user.dblClick(confirmBtn);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Importando…' })).toBeDisabled());
    expect(confirmCalls).toBe(1);

    releaseConfirm();
    expect(await screen.findByText(/1 curso\(s\) importados correctamente/i)).toBeInTheDocument();
  });

  it('downloads the template', async () => {
    const user = userEvent.setup();
    const saveSpy = vi.spyOn(blobDownload, 'saveBlobFile').mockImplementation(() => {});

    server.use(
      http.get('*/study-plans/courses/excel-template', () =>
        HttpResponse.arrayBuffer(new Uint8Array([0x50, 0x4b, 0x03, 0x04]).buffer, {
          status: 200,
          headers: {
            'Content-Type': COURSE_IMPORT_XLSX_MIME,
            'Content-Disposition': 'attachment; filename="plantilla-cursos.xlsx"',
          },
        }),
      ),
    );

    renderWithProviders(
      <CourseImportDialog studyPlanId="sp-1" open={true} onOpenChange={vi.fn()} />,
    );

    await user.click(await screen.findByRole('button', { name: 'Descargar plantilla' }));

    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));
    expect(saveSpy).toHaveBeenCalledWith(expect.any(Blob), 'plantilla-cursos.xlsx');
    saveSpy.mockRestore();
  });
});
