import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { AlignmentMatrixPage } from './alignment-matrix-page';

const VIEW_PERMISSIONS = [{ code: 'matriz.ver', scope: 'GLOBAL' as const }];
const EDIT_PERMISSIONS = [
  { code: 'matriz.ver', scope: 'GLOBAL' as const },
  { code: 'matriz.editar', scope: 'GLOBAL' as const },
  { code: 'documento.descargar', scope: 'GLOBAL' as const },
];

function createView(overrides?: {
  status?: 'CURRENT' | 'HISTORICAL';
  matrix?: { id: string; markScale: string[] } | null;
  courses?: { id: string; cycle: number; code: string; name: string; credits: number }[];
  marks?: { courseId: string; attributeId: string; mark: string }[];
}) {
  return {
    studyPlan: {
      id: 'sp-1',
      curriculumNumber: 4,
      version: 1,
      status: overrides?.status ?? ('CURRENT' as const),
    },
    catalogVersion: { id: 'cat-1', number: 1 },
    matrix:
      overrides && 'matrix' in overrides
        ? overrides.matrix
        : { id: 'mat-1', markScale: ['I', 'R'] },
    attributes: [
      { id: 'attr-1', code: 'AG-C01', name: 'Atributo 1', order: 1 },
      { id: 'attr-2', code: 'AG-C02', name: 'Atributo 2', order: 2 },
    ],
    courses: overrides?.courses ?? [
      { id: 'cur-1', cycle: 1, code: 'SI-101', name: 'Algoritmos', credits: 4 },
      { id: 'cur-2', cycle: 2, code: 'SI-201', name: 'Redes', credits: 3 },
    ],
    marks: overrides?.marks ?? [],
  };
}

describe('AlignmentMatrixPage', () => {
  it('renders one column per graduate attribute and one row per course with cycle, code and credits', async () => {
    server.use(http.get('*/alignment-matrices/sp-1', () => HttpResponse.json(createView())));

    renderWithProviders(<AlignmentMatrixPage studyPlanId="sp-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    expect(await screen.findByText('SI-101')).toBeInTheDocument();
    expect(screen.getByText('Algoritmos')).toBeInTheDocument();
    expect(screen.getByText('SI-201')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'AG-C01' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'AG-C02' })).toBeInTheDocument();
  });

  it('marks a cell, cycles through the scale and clears with Delete', async () => {
    const user = userEvent.setup();
    let currentMarks: { courseId: string; attributeId: string; mark: string }[] = [];

    server.use(
      http.get('*/alignment-matrices/sp-1', () =>
        HttpResponse.json(createView({ marks: currentMarks })),
      ),
      http.put('*/alignment-matrices/mat-1/marks', async ({ request }) => {
        const body = (await request.json()) as {
          changes: { courseId: string; attributeId: string; mark: string | null }[];
        };
        const change = body.changes[0]!;
        currentMarks = currentMarks.filter(
          (m) => !(m.courseId === change.courseId && m.attributeId === change.attributeId),
        );
        if (change.mark !== null) {
          currentMarks.push({
            courseId: change.courseId,
            attributeId: change.attributeId,
            mark: change.mark,
          });
        }
        return HttpResponse.json({ view: createView({ marks: currentMarks }), changed: 1 });
      }),
    );

    renderWithProviders(<AlignmentMatrixPage studyPlanId="sp-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    const cell = await screen.findByRole('button', {
      name: /Curso SI-101 Algoritmos, AG-C01: sin marcar/i,
    });

    await user.click(cell);
    const markedI = await screen.findByRole('button', {
      name: /Curso SI-101 Algoritmos, AG-C01: marcado «I»/i,
    });
    expect(markedI).toHaveTextContent('I');

    await user.click(markedI);
    const markedR = await screen.findByRole('button', {
      name: /Curso SI-101 Algoritmos, AG-C01: marcado «R»/i,
    });
    expect(markedR).toHaveTextContent('R');

    markedR.focus();
    await user.keyboard('{Delete}');
    await screen.findByRole('button', {
      name: /Curso SI-101 Algoritmos, AG-C01: sin marcar/i,
    });
  });

  it('moves with the arrow keys and keeps a single tab stop', async () => {
    const user = userEvent.setup();
    server.use(http.get('*/alignment-matrices/sp-1', () => HttpResponse.json(createView())));

    renderWithProviders(<AlignmentMatrixPage studyPlanId="sp-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    const firstCell = await screen.findByRole('button', {
      name: /Curso SI-101 Algoritmos, AG-C01/i,
    });
    const rightCell = screen.getByRole('button', {
      name: /Curso SI-101 Algoritmos, AG-C02/i,
    });
    const downCell = screen.getByRole('button', {
      name: /Curso SI-201 Redes, AG-C02/i,
    });

    expect(firstCell).toHaveAttribute('tabindex', '0');
    expect(rightCell).toHaveAttribute('tabindex', '-1');

    firstCell.focus();
    await user.keyboard('{ArrowRight}');
    expect(rightCell).toHaveFocus();
    expect(rightCell).toHaveAttribute('tabindex', '0');
    expect(firstCell).toHaveAttribute('tabindex', '-1');

    await user.keyboard('{ArrowDown}');
    expect(downCell).toHaveFocus();
  });

  it('disables the cell while its request is pending and sends one request when clicked twice', async () => {
    const user = userEvent.setup();
    let putCalls = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    server.use(
      http.get('*/alignment-matrices/sp-1', () => HttpResponse.json(createView())),
      http.put('*/alignment-matrices/mat-1/marks', async () => {
        putCalls += 1;
        await gate;
        return HttpResponse.json({
          view: createView({ marks: [{ courseId: 'cur-1', attributeId: 'attr-1', mark: 'I' }] }),
          changed: 1,
        });
      }),
    );

    renderWithProviders(<AlignmentMatrixPage studyPlanId="sp-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    const cell = await screen.findByRole('button', {
      name: /Curso SI-101 Algoritmos, AG-C01: sin marcar/i,
    });

    await user.click(cell);
    await waitFor(() => expect(cell).toBeDisabled());
    expect(cell).toHaveAttribute('aria-busy', 'true');

    await user.click(cell);
    expect(putCalls).toBe(1);

    release();
    await waitFor(() => expect(cell).toBeEnabled());
  });

  it('create matrix sends one POST when double clicked', async () => {
    const user = userEvent.setup();
    let postCalls = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    server.use(
      http.get('*/alignment-matrices/sp-1', () => HttpResponse.json(createView({ matrix: null }))),
      http.post('*/alignment-matrices', async () => {
        postCalls += 1;
        await gate;
        return HttpResponse.json({ view: createView(), created: true }, { status: 201 });
      }),
    );

    renderWithProviders(<AlignmentMatrixPage studyPlanId="sp-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    const createButton = await screen.findByRole('button', { name: /Crear matriz/i });
    await user.click(createButton);
    await waitFor(() => expect(createButton).toBeDisabled());
    await user.click(createButton);
    expect(postCalls).toBe(1);

    release();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Crear matriz/i })).not.toBeInTheDocument(),
    );
  });

  it('is read only for a historical plan or without matriz.editar', async () => {
    server.use(
      http.get('*/alignment-matrices/sp-1', () =>
        HttpResponse.json(createView({ status: 'HISTORICAL' })),
      ),
    );

    renderWithProviders(<AlignmentMatrixPage studyPlanId="sp-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    expect(await screen.findByText('SI-101')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Curso SI-101 Algoritmos, AG-C01/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Configurar escala/i })).not.toBeInTheDocument();

    cleanup();

    server.use(http.get('*/alignment-matrices/sp-1', () => HttpResponse.json(createView())));

    renderWithProviders(<AlignmentMatrixPage studyPlanId="sp-1" />, {
      permissions: VIEW_PERMISSIONS,
    });

    expect(await screen.findByText('SI-101')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Curso SI-101 Algoritmos, AG-C01/i }),
    ).not.toBeInTheDocument();
  });

  it('downloads the PDF and disables the button while generating', async () => {
    const user = userEvent.setup();
    let pdfCalls = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const createObjectUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
    const revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    server.use(
      http.get('*/alignment-matrices/sp-1', () => HttpResponse.json(createView())),
      http.get('*/alignment-matrices/mat-1/pdf', async () => {
        pdfCalls += 1;
        await gate;
        return new HttpResponse(new Blob(['%PDF-1.4'], { type: 'application/pdf' }), {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': 'attachment; filename="anexo-8.pdf"',
          },
        });
      }),
    );

    renderWithProviders(<AlignmentMatrixPage studyPlanId="sp-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    const pdfButton = await screen.findByRole('button', { name: /Descargar PDF/i });
    await user.click(pdfButton);

    await waitFor(() => expect(pdfButton).toBeDisabled());
    expect(pdfButton).toHaveTextContent('Generando PDF…');
    await user.click(pdfButton);
    expect(pdfCalls).toBe(1);

    release();
    await waitFor(() => expect(pdfButton).toBeEnabled());
    await waitFor(() => expect(createObjectUrlSpy).toHaveBeenCalledTimes(1));

    createObjectUrlSpy.mockRestore();
    revokeObjectUrlSpy.mockRestore();
  });

  it('shows loading, empty plan and error with retry', async () => {
    const user = userEvent.setup();
    let mode: 'error' | 'empty' = 'error';
    let releaseFirstGet!: () => void;
    const firstGetGate = new Promise<void>((resolve) => {
      releaseFirstGet = resolve;
    });
    let firstCall = true;

    server.use(
      http.get('*/alignment-matrices/sp-1', async () => {
        if (firstCall) {
          firstCall = false;
          await firstGetGate;
        }
        if (mode === 'error') {
          return HttpResponse.json(
            {
              error: { code: 'INTERNAL', message: 'Fallo temporal', requestId: 'req-1' },
            },
            { status: 500 },
          );
        }
        return HttpResponse.json(createView({ courses: [] }));
      }),
    );

    renderWithProviders(<AlignmentMatrixPage studyPlanId="sp-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    expect(await screen.findByRole('status')).toHaveTextContent(/Cargando matriz de alineamiento/i);
    releaseFirstGet();

    const retryButton = await screen.findByRole('button', { name: /Reintentar/i });
    mode = 'empty';
    await user.click(retryButton);

    expect(await screen.findByText(/El plan de estudios aún no tiene cursos/i)).toBeInTheDocument();
  });
});
