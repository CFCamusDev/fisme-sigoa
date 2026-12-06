import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/render';
import { OpenCourseOfferingForm } from './open-course-offering-form';

const COURSES = [
  {
    id: 'course-1',
    studyPlanId: 'sp-1',
    cycle: 6,
    code: 'SI-301',
    name: 'Gobierno de TI',
    credits: 4,
    createdBy: 'actor-1',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

const TEACHERS = [{ id: 'teacher-1', fullName: 'Ana Torres' }];

describe('OpenCourseOfferingForm', () => {
  it('submits valid payload with optional group and null teacher', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    renderWithProviders(
      <OpenCourseOfferingForm
        semesterId="sem-1"
        courses={COURSES}
        coursesTotal={1}
        hasCurrentStudyPlan={true}
        teachers={TEACHERS}
        isSubmitting={false}
        serverError={null}
        onCancel={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    await user.selectOptions(screen.getByLabelText('Curso'), 'course-1');
    await user.click(screen.getByRole('button', { name: 'Abrir curso' }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        courseId: 'course-1',
        semesterId: 'sem-1',
        teacherId: null,
      }),
    );
  });

  it('shows warning when there is no current study plan', () => {
    renderWithProviders(
      <OpenCourseOfferingForm
        semesterId="sem-1"
        courses={[]}
        coursesTotal={0}
        hasCurrentStudyPlan={false}
        teachers={TEACHERS}
        isSubmitting={false}
        serverError={null}
        onCancel={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    expect(screen.getByText('Primero marca un plan de estudios como vigente.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abrir curso' })).toBeDisabled();
  });
});
