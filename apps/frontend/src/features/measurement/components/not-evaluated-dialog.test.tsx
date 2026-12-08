import { QueryClientProvider } from '@tanstack/react-query';
import type { MeasurementRecordDetailDto } from '@sigoa/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { NotEvaluatedDialog } from './not-evaluated-dialog';

function createGate() {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { ready, release };
}

const SAMPLE_RECORD: MeasurementRecordDetailDto = {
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
    fullName: 'Ana Pérez',
    enrollmentStatus: 'ACTIVE',
  },
};

describe('NotEvaluatedDialog (HU-058, T-058-30)', () => {
  it('requires detail only for OTHER and displays server 409 error', async () => {
    server.use(
      http.post('*/measurements/meas-1/records/stu-1/not-evaluated', () =>
        HttpResponse.json(
          { error: { code: 'CONFLICT', message: 'La medición ya fue enviada.', requestId: 'r1' } },
          { status: 409 },
        ),
      ),
    );

    const user = userEvent.setup();
    const queryClient = createTestQueryClient();
    const onOpenChange = vi.fn();

    render(
      <QueryClientProvider client={queryClient}>
        <NotEvaluatedDialog
          open
          measurementId="meas-1"
          record={SAMPLE_RECORD}
          onOpenChange={onOpenChange}
        />
      </QueryClientProvider>,
    );

    expect(screen.queryByLabelText('Detalle del motivo')).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Motivo de no evaluado'), 'OTHER');
    const detailInput = screen.getByLabelText('Detalle del motivo');
    expect(detailInput).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Confirmar no evaluado/i }));
    expect(
      await screen.findByText(/Debes ingresar un detalle cuando el motivo es «Otro»/i),
    ).toBeInTheDocument();

    await user.type(detailInput, 'Licencia médica');
    await user.click(screen.getByRole('button', { name: /Confirmar no evaluado/i }));

    expect(await screen.findByText('La medición ya fue enviada.')).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it('sends a single request when submitted twice', async () => {
    let postCount = 0;
    const gate = createGate();

    server.use(
      http.post('*/measurements/meas-1/records/stu-1/not-evaluated', async () => {
        postCount += 1;
        await gate.ready;
        const { student: _student, ...baseRecord } = SAMPLE_RECORD;
        return HttpResponse.json({
          ...baseRecord,
          status: 'NOT_EVALUATED',
          notEvaluatedReason: 'DID_NOT_SUBMIT',
        });
      }),
    );

    const user = userEvent.setup();
    const queryClient = createTestQueryClient();
    const onOpenChange = vi.fn();

    render(
      <QueryClientProvider client={queryClient}>
        <NotEvaluatedDialog
          open
          measurementId="meas-1"
          record={SAMPLE_RECORD}
          onOpenChange={onOpenChange}
        />
      </QueryClientProvider>,
    );

    const submitButton = screen.getByRole('button', { name: /Confirmar no evaluado/i });
    await user.click(submitButton);
    await waitFor(() => expect(postCount).toBe(1));
    expect(submitButton).toBeDisabled();

    gate.release();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(postCount).toBe(1);
  });
});
