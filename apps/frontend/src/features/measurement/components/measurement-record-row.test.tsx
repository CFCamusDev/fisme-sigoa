import type { CourseMeasurementDetailResponseDto, MeasurementRecordDetailDto } from '@sigoa/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Table, TableBody } from '@/components/ui/table';
import { createTestQueryClient } from '@/test/render';
import { MeasurementRecordRow } from './measurement-record-row';

const CRITERIA: CourseMeasurementDetailResponseDto['instrument']['criteria'] = [
  {
    id: 'crit-1',
    order: 1,
    description: 'Criterio 1',
    levels: [{ id: 'lvl-1', order: 1, label: 'Logrado', descriptor: 'Cumple', score: 20 }],
  },
];

const INDICATORS: CourseMeasurementDetailResponseDto['instrument']['indicators'] = [
  {
    id: 'ind-1',
    code: 'ID01',
    description: 'Indicador 1',
    attributeId: 'ag-1',
    calculationMode: 'AVERAGE',
  },
];

function makeRecord(
  overrides: Partial<MeasurementRecordDetailDto> = {},
): MeasurementRecordDetailDto {
  return {
    id: 'rec-1',
    measurementId: 'meas-1',
    studentId: 'stu-1',
    status: 'PENDING',
    notEvaluatedReason: null,
    notEvaluatedDetail: null,
    teacherComment: null,
    scores: [],
    indicatorResults: [],
    threshold: 14,
    updatedAt: '2026-12-08T10:00:00.000Z',
    student: {
      id: 'stu-1',
      code: '2020001',
      fullName: 'Luis Torres',
      enrollmentStatus: 'ACTIVE',
    },
    ...overrides,
  };
}

function renderRow(record: MeasurementRecordDetailDto, canRegister = true) {
  const queryClient = createTestQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <Table>
        <TableBody>
          <MeasurementRecordRow
            measurementId="meas-1"
            record={record}
            criteria={CRITERIA}
            indicators={INDICATORS}
            canRegister={canRegister}
            onOpenNotEvaluated={vi.fn()}
          />
        </TableBody>
      </Table>
    </QueryClientProvider>,
  );
}

describe('MeasurementRecordRow (HU-096, T-096-26)', () => {
  it('locks controls and shows disabled badge for a student with DISABLED enrollment', () => {
    renderRow(
      makeRecord({
        status: 'NOT_EVALUATED',
        notEvaluatedReason: 'DISABLED',
        student: {
          id: 'stu-2',
          code: '2020002',
          fullName: 'Luis Torres',
          enrollmentStatus: 'DISABLED',
        },
      }),
    );

    expect(screen.getByRole('row')).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('No evaluado – inhabilitado')).toBeInTheDocument();
    expect(screen.getByText('Matrícula inhabilitada')).toBeInTheDocument();
    expect(screen.getByText('Inhabilitado')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Criterio 1 de Luis Torres' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Guardar/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Comentario/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /No evaluado/i })).not.toBeInTheDocument();
  });

  it('keeps controls enabled for an ACTIVE student when canRegister is true', () => {
    renderRow(makeRecord());

    expect(screen.getByRole('row')).not.toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('combobox', { name: 'Criterio 1 de Luis Torres' })).toBeEnabled();
    expect(screen.getByRole('button', { name: /Guardar/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Comentario/i })).toBeEnabled();
    expect(screen.getByRole('button', { name: /No evaluado/i })).toBeEnabled();
  });
});
