import { QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { queryClient } from '@/lib/query-client';
import { routeTree } from '@/routeTree.gen';
import { useAuthStore } from '@/stores/auth.store';
import { server } from '@/test/msw/server';

const ANNEX_URL = '/cursos-semestre/co-1/medicion/inst-1/anexo-11';

function signIn(permissions: readonly { code: string; scope: 'OWN' | 'GLOBAL' }[]) {
  useAuthStore.setState({
    accessToken: 'test-access-token',
    accessTokenExpiresAt: new Date(Date.now() + 900_000).toISOString(),
    refreshTokenExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    user: {
      id: 'teacher-1',
      names: 'Docente',
      firstSurname: 'Prueba',
      secondSurname: null,
      email: 'docente@example.test',
    },
  });
  server.use(
    http.get('*/me/permissions', () => HttpResponse.json({ permissions: [...permissions] })),
  );
}

function evaluatedStudents(total: number, achieved: number, notEvaluated: number) {
  const students = [];
  for (let index = 1; index <= total; index += 1) {
    const isNotEvaluated = index > total - notEvaluated;
    students.push({
      number: index,
      studentId: `st-${index}`,
      code: `2026${String(index).padStart(3, '0')}`,
      fullName: `Estudiante Ficticio ${index}`,
      status: isNotEvaluated ? ('NOT_EVALUATED' as const) : ('EVALUATED' as const),
      notEvaluatedReason: isNotEvaluated ? ('DID_NOT_SUBMIT' as const) : null,
      comment: null,
      scores: isNotEvaluated
        ? []
        : [
            {
              indicatorId: 'ind-1',
              normalizedScore: index <= achieved ? 16 : 10,
              achieved: index <= achieved,
            },
          ],
    });
  }
  return students;
}

function useReviewedMeasurement() {
  const evaluated = 20;
  const achieved = 15;
  server.use(
    http.get('*/course-offerings/co-1/instruments/inst-1/measurement', () =>
      HttpResponse.json({
        courseOffering: { id: 'co-1', courseName: 'Programación', semesterCode: '2026-I' },
        instrument: {
          id: 'inst-1',
          type: 'RUBRIC',
          title: 'Rúbrica Proyecto',
          version: 1,
          status: 'APPROVED',
          maxScore: 20,
          criteria: [],
          indicators: [],
        },
        measurement: {
          id: 'meas-1',
          courseOfferingId: 'co-1',
          instrumentId: 'inst-1',
          status: 'REVIEWED',
          createdAt: '2026-12-08T10:00:00.000Z',
        },
        threshold: 14,
        records: [],
      }),
    ),
    http.get('*/measurements/meas-1/annex-11', () =>
      HttpResponse.json({
        measurement: { id: 'meas-1', status: 'REVIEWED' },
        general: {
          attributeName: 'Análisis de problemas',
          courseName: 'Programación',
          cycleAndCurriculum: 'Ciclo 3 · Currículo 2',
          evidence: 'Rúbrica Proyecto',
          teacherName: null,
          semesterCode: '2026-I',
        },
        threshold: 14,
        goal: 70,
        indicators: [
          {
            indicatorId: 'ind-1',
            code: 'ID01',
            achievedCount: achieved,
            notAchievedCount: evaluated - achieved,
            evaluatedCount: evaluated,
            percentage: 75,
          },
        ],
        indirect: null,
        students: evaluatedStudents(22, achieved, 2),
      }),
    ),
  );
}

async function renderRoute() {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [ANNEX_URL] }),
  });
  await act(async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
  });
  return router;
}

describe('Annex 11 route (/cursos-semestre/:offeringId/medicion/:instrumentId/anexo-11)', () => {
  beforeEach(() => {
    queryClient.clear();
  });

  afterEach(() => {
    queryClient.clear();
    useAuthStore.getState().clearAuthSession();
    vi.restoreAllMocks();
  });

  it('renders the annex 11 view on its own route', async () => {
    signIn([{ code: 'medicion.ver', scope: 'OWN' }]);
    useReviewedMeasurement();

    const router = await renderRoute();

    expect(await screen.findByText('Resultados por indicador')).toBeInTheDocument();
    expect(screen.getByText('ID01', { selector: 'td' })).toBeInTheDocument();
    expect(screen.queryByText(/Medición: Rúbrica Proyecto/)).not.toBeInTheDocument();
    const matchIds = router.state.matches.map((match) => match.routeId);
    expect(matchIds).toContain(
      '/_app/cursos-semestre_/$offeringId/medicion/$instrumentId_/anexo-11',
    );
    expect(matchIds).not.toContain('/_app/cursos-semestre_/$offeringId/medicion/$instrumentId');
  });

  it('shows 75 percent with 20 evaluated and 15 achieved without counting not evaluated students', async () => {
    signIn([{ code: 'medicion.ver', scope: 'OWN' }]);
    useReviewedMeasurement();

    await renderRoute();

    expect(await screen.findByText('Resultados por indicador')).toBeInTheDocument();
    const row = screen.getByText('ID01', { selector: 'td' }).closest('tr');
    expect(row).not.toBeNull();
    const cells = Array.from(row!.querySelectorAll('td'), (cell) => cell.textContent).slice(0, 5);
    expect(cells).toEqual(['ID01', '15', '5', '20', '75 %']);
    expect(screen.getAllByText('No evaluado')).toHaveLength(2);
  });

  it('downloads the annex 11 pdf from the route', async () => {
    const user = userEvent.setup();
    signIn([
      { code: 'medicion.ver', scope: 'OWN' },
      { code: 'documento.descargar', scope: 'OWN' },
    ]);
    useReviewedMeasurement();
    let pdfCalls = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const createObjectUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    server.use(
      http.get('*/measurements/meas-1/annex-11/pdf', async () => {
        pdfCalls += 1;
        await gate;
        return new HttpResponse('%PDF-1.4', {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': 'attachment; filename="anexo-11.pdf"',
          },
        });
      }),
    );

    await renderRoute();

    const button = await screen.findByRole('button', { name: /Descargar PDF/i });
    await user.click(button);
    await waitFor(() => expect(button).toBeDisabled());
    release();
    await waitFor(() => expect(button).toBeEnabled());
    expect(pdfCalls).toBe(1);
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
  });

  it('does not render the annex without the medicion.ver permission', async () => {
    signIn([{ code: 'academico.ver', scope: 'GLOBAL' }]);
    useReviewedMeasurement();

    await renderRoute();

    await waitFor(() =>
      expect(screen.queryByText('Resultados por indicador')).not.toBeInTheDocument(),
    );
    expect(await screen.findByText('No tienes acceso a esta sección')).toBeInTheDocument();
  });
});
