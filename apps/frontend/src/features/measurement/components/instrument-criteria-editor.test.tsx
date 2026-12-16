import { screen } from '@testing-library/react';
import { INSTRUMENT_MAX_CRITERIA, type InstrumentDto, type InstrumentTypeDto } from '@sigoa/shared';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/render';
import { InstrumentCriteriaEditor } from './instrument-criteria-editor';

function makeInstrument(type: InstrumentTypeDto, count: number): InstrumentDto {
  return {
    id: 'inst-1',
    courseOfferingId: type === 'OBSERVATION_GUIDE' ? null : 'off-1',
    exampleCode: type === 'OBSERVATION_GUIDE' ? 'GO-EJ-01' : null,
    type,
    title: 'Instrumento de prueba',
    version: 1,
    status: 'DRAFT',
    maxScore: type === 'OBSERVATION_GUIDE' ? 0 : count * (type === 'RUBRIC' ? 2 : 1),
    sourceInstrumentId: null,
    observation: null,
    criteria: Array.from({ length: count }, (_, index) => ({
      id: `crit-${index + 1}`,
      order: index + 1,
      description: `Elemento registrado ${index + 1}`,
      levels:
        type === 'RUBRIC'
          ? [
              { id: `lvl-${index}-1`, order: 1, label: 'Inicial', descriptor: 'Desc 1', score: 1 },
              { id: `lvl-${index}-2`, order: 2, label: 'Logrado', descriptor: 'Desc 2', score: 2 },
            ]
          : type === 'CHECKLIST'
            ? [{ id: `lvl-${index}-1`, order: 1, label: 'Sí', descriptor: '', score: 1 }]
            : [{ id: `lvl-${index}-1`, order: 1, label: 'Observado', descriptor: '', score: 0 }],
    })),
    createdAt: '2026-12-10T10:00:00.000Z',
    updatedAt: '2026-12-10T10:00:00.000Z',
  };
}

describe('InstrumentCriteriaEditor (HU-096, T-096-59)', () => {
  it('shows the registered count with the maximum and lists every criterion', () => {
    renderWithProviders(
      <InstrumentCriteriaEditor
        instrument={makeInstrument('OBSERVATION_GUIDE', INSTRUMENT_MAX_CRITERIA)}
        readOnly={false}
        saving={false}
        saveError={null}
        onSave={vi.fn()}
      />,
      {
        withRouter: false,
        permissions: [{ code: 'instrumento.editar', scope: 'OWN' }],
      },
    );

    expect(
      screen.getByText('30 aspectos registrados (máximo 30). Alcanzaste el máximo.'),
    ).toBeInTheDocument();
    expect(screen.getByDisplayValue('Elemento registrado 1')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Elemento registrado 30')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Agregar criterio' })).toBeDisabled();
  });

  it('uses the noun of the instrument type', () => {
    const rubric = renderWithProviders(
      <InstrumentCriteriaEditor
        instrument={makeInstrument('RUBRIC', 1)}
        readOnly={false}
        saving={false}
        saveError={null}
        onSave={vi.fn()}
      />,
      { withRouter: false },
    );
    expect(screen.getByText('1 criterio registrado (máximo 30).')).toBeInTheDocument();
    rubric.unmount();

    const checklist = renderWithProviders(
      <InstrumentCriteriaEditor
        instrument={makeInstrument('CHECKLIST', 10)}
        readOnly={false}
        saving={false}
        saveError={null}
        onSave={vi.fn()}
      />,
      { withRouter: false },
    );
    expect(screen.getByText('10 ítems registrados (máximo 30).')).toBeInTheDocument();
    checklist.unmount();

    renderWithProviders(
      <InstrumentCriteriaEditor
        instrument={makeInstrument('OBSERVATION_GUIDE', 10)}
        readOnly={false}
        saving={false}
        saveError={null}
        onSave={vi.fn()}
      />,
      { withRouter: false },
    );
    expect(screen.getByText('10 aspectos registrados (máximo 30).')).toBeInTheDocument();
  });
});
