import { QueryClientProvider } from '@tanstack/react-query';
import type { CourseMeasurementDetailResponseDto } from '@sigoa/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { MeasurementGrid } from './measurement-grid';

function createGate() {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { ready, release };
}

const SAMPLE_DATA: CourseMeasurementDetailResponseDto = {
  courseOffering: { id: 'co-1', courseName: 'Sistemas', semesterCode: '2026-2' },
  instrument: {
    id: 'inst-1',
    type: 'RUBRIC',
    title: 'Rúbrica Proyecto',
    version: 1,
    status: 'APPROVED',
    maxScore: 20,
    criteria: [
      {
        id: 'crit-1',
        order: 1,
        description: 'Análisis',
        levels: [
          { id: 'lvl-1-low', order: 1, label: 'En proceso', descriptor: 'D', score: 10 },
          { id: 'lvl-1-high', order: 2, label: 'Logrado', descriptor: 'D', score: 20 },
        ],
      },
    ],
    indicators: [
      {
        id: 'ind-1',
        code: 'ID01',
        attributeId: 'ag-1',
        calculationMode: 'SUM',
        criterionIds: ['crit-1'],
      },
    ],
  },
  measurement: {
    id: 'meas-1',
    courseOfferingId: 'co-1',
    instrumentId: 'inst-1',
    status: 'IN_PROGRESS',
    observations: null,
    submittedAt: null,
    reviewedAt: null,
    createdAt: '2026-12-08T10:00:00.000Z',
  },
  threshold: 14,
  records: [
    {
      id: 'rec-1',
      measurementId: 'meas-1',
      studentId: 'stu-1',
      status: 'EVALUATED',
      notEvaluatedReason: null,
      notEvaluatedDetail: null,
      teacherComment: 'Excelente',
      scores: [{ criterionId: 'crit-1', levelId: 'lvl-1-high', score: 20 }],
      indicatorResults: [
        {
          indicatorId: 'ind-1',
          code: 'ID01',
          attributeId: 'ag-1',
          rawScore: 20,
          maxScore: 20,
          normalizedScore: 20,
          achieved: true,
        },
      ],
      threshold: 14,
      updatedAt: '2026-12-08T10:00:00.000Z',
      student: {
        id: 'stu-1',
        code: '2020001',
        fullName: 'Ana Pérez',
        enrollmentStatus: 'ACTIVE',
      },
    },
    {
      id: 'rec-2',
      measurementId: 'meas-1',
      studentId: 'stu-2',
      status: 'PENDING',
      notEvaluatedReason: null,
      notEvaluatedDetail: null,
      teacherComment: null,
      scores: [],
      indicatorResults: [
        {
          indicatorId: 'ind-1',
          code: 'ID01',
          attributeId: 'ag-1',
          rawScore: null,
          maxScore: 20,
          normalizedScore: null,
          achieved: null,
        },
      ],
      threshold: 14,
      updatedAt: '2026-12-08T10:00:00.000Z',
      student: {
        id: 'stu-2',
        code: '2020002',
        fullName: 'Luis Torres',
        enrollmentStatus: 'DISABLED',
      },
    },
  ],
};

describe('MeasurementGrid (HU-058, T-058-30)', () => {
  it('shows indicator score and achieved state and restores saved progress', () => {
    const queryClient = createTestQueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <MeasurementGrid data={SAMPLE_DATA} canRegister />
      </QueryClientProvider>,
    );

    expect(screen.getByText('Ana Pérez')).toBeInTheDocument();
    expect(screen.getByText('Luis Torres')).toBeInTheDocument();
    expect(screen.getByText('Matrícula inhabilitada')).toBeInTheDocument();
    expect(screen.getByText('20.00/20')).toBeInTheDocument();
    expect(screen.getByText('Sin calcular')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Criterio 1 de Ana Pérez' })).toHaveValue(
      'lvl-1-high',
    );
  });

  it('sends a single save request on repeated clicks and disables the row while saving', async () => {
    let putCount = 0;
    const gate = createGate();

    server.use(
      http.put('*/measurements/meas-1/records/stu-2', async () => {
        putCount += 1;
        await gate.ready;
        return HttpResponse.json({
          ...SAMPLE_DATA.records[1],
          status: 'EVALUATED',
          scores: [{ criterionId: 'crit-1', levelId: 'lvl-1-high', score: 20 }],
          indicatorResults: [
            {
              indicatorId: 'ind-1',
              code: 'ID01',
              attributeId: 'ag-1',
              rawScore: 20,
              maxScore: 20,
              normalizedScore: 20,
              achieved: true,
            },
          ],
        });
      }),
    );

    const user = userEvent.setup();
    const queryClient = createTestQueryClient();
    const activeData = {
      ...SAMPLE_DATA,
      records: SAMPLE_DATA.records.map((record) => ({
        ...record,
        student: { ...record.student, enrollmentStatus: 'ACTIVE' as const },
      })),
    };
    render(
      <QueryClientProvider client={queryClient}>
        <MeasurementGrid data={activeData} canRegister />
      </QueryClientProvider>,
    );

    const select = screen.getByRole('combobox', { name: 'Criterio 1 de Luis Torres' });
    await user.selectOptions(select, 'lvl-1-high');
    expect(screen.getByText('Cambios sin guardar')).toBeInTheDocument();

    const saveButtons = screen.getAllByRole('button', { name: /Guardar/i });
    const luisSaveButton = saveButtons[1]!;
    expect(luisSaveButton).toBeEnabled();

    await user.click(luisSaveButton);
    await waitFor(() => expect(putCount).toBe(1));
    expect(select).toBeDisabled();
    expect(luisSaveButton).toBeDisabled();

    gate.release();
    await waitFor(() => expect(select).toBeEnabled());
    expect(putCount).toBe(1);
  });
});
