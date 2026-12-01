import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SurveyBuilderPage } from '@/features/surveys';
import { Route } from './sesiones_.$sessionId.encuestas';

describe('SessionSurveysRoute (/sesiones/$sessionId/encuestas) (HU-034, T-034-02)', () => {
  it('redirects to the dashboard without the encuesta.ver permission', async () => {
    const beforeLoad = Route.options.beforeLoad as (() => Promise<unknown>) | undefined;
    expect(typeof beforeLoad).toBe('function');
    await expect(beforeLoad?.()).rejects.toBeDefined();
  }, 2_000);

  it('renders the survey builder heading and the empty state for the session', () => {
    render(<SurveyBuilderPage sessionId="sess-1" />);

    expect(screen.getByRole('heading', { name: 'Encuestas de la sesión' })).toBeInTheDocument();
    expect(screen.getByText('Aún no hay encuestas registradas')).toBeInTheDocument();
  }, 2_000);
});
