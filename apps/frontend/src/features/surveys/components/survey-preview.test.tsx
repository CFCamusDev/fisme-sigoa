import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/render';
import { SAMPLE_RESPONSE_SCALES, SAMPLE_SURVEY_DTO } from '../test/surveys-fixtures';
import { SurveyPreview } from './SurveyPreview';

describe('SurveyPreview (HU-034, T-034-34)', () => {
  it('renders the sections in order as the stakeholder will see them', () => {
    const unorderedSurvey = {
      ...SAMPLE_SURVEY_DTO,
      sections: [
        SAMPLE_SURVEY_DTO.sections[3]!,
        SAMPLE_SURVEY_DTO.sections[0]!,
        SAMPLE_SURVEY_DTO.sections[2]!,
        SAMPLE_SURVEY_DTO.sections[1]!,
      ],
    };

    renderWithProviders(
      <SurveyPreview survey={unorderedSurvey} scales={SAMPLE_RESPONSE_SCALES} />,
      {
        withRouter: false,
      },
    );

    const groups = screen.getAllByRole('group');
    expect(groups.map((group) => group.querySelector('legend')?.textContent)).toEqual([
      'Datos del encuestado y declaración',
      'Revisión OE 2026',
      'Medición indirecta AG 2026',
      'Preguntas abiertas de mejora continua',
    ]);
  });

  it('shows the scale levels as disabled radio options', () => {
    renderWithProviders(
      <SurveyPreview survey={SAMPLE_SURVEY_DTO} scales={SAMPLE_RESPONSE_SCALES} />,
      { withRouter: false },
    );

    const oeRadioGroup = screen.getByRole('radiogroup', { name: '¿Considera vigente el OEP1?' });
    const radios = within(oeRadioGroup).getAllByRole('radio');
    expect(radios).toHaveLength(5);
    for (const radio of radios) {
      expect(radio).toBeDisabled();
    }
    expect(within(oeRadioGroup).getByText('Totalmente de acuerdo')).toBeInTheDocument();
  });

  it('marks required questions', () => {
    renderWithProviders(
      <SurveyPreview survey={SAMPLE_SURVEY_DTO} scales={SAMPLE_RESPONSE_SCALES} />,
      { withRouter: false },
    );

    expect(screen.getAllByText('(obligatoria)').length).toBeGreaterThanOrEqual(6);
  });

  it('shows a missing scale notice', () => {
    renderWithProviders(
      <SurveyPreview survey={SAMPLE_SURVEY_DTO} scales={SAMPLE_RESPONSE_SCALES} />,
      { withRouter: false },
    );

    expect(screen.getByText('Falta escala')).toBeInTheDocument();
  });

  it('exposes each section as a labelled group', () => {
    renderWithProviders(
      <SurveyPreview survey={SAMPLE_SURVEY_DTO} scales={SAMPLE_RESPONSE_SCALES} />,
      { withRouter: false },
    );

    expect(
      screen.getByRole('group', { name: 'Datos del encuestado y declaración' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Revisión OE 2026' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Medición indirecta AG 2026' })).toBeInTheDocument();
    expect(
      screen.getByRole('group', { name: 'Preguntas abiertas de mejora continua' }),
    ).toBeInTheDocument();
  });
});
