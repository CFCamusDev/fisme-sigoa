import type { MyPermissionGrant } from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import { getImprovementPlansDescription } from './get-improvement-plans-description';

const grant = (code: string): MyPermissionGrant => ({ code, scope: 'GLOBAL' });

describe('getImprovementPlansDescription', () => {
  it('describes consult only without plan_mejora.editar', () => {
    expect(getImprovementPlansDescription([grant('plan_mejora.ver')])).toBe(
      'Consulta el plan de mejora del año y el estado de cada acción.',
    );
    expect(getImprovementPlansDescription(undefined)).toContain('Consulta');
  });

  it('proposes the plan without registering the resolution', () => {
    const text = getImprovementPlansDescription([
      grant('plan_mejora.ver'),
      grant('plan_mejora.editar'),
    ]);

    expect(text).toContain('propón el plan');
    expect(text).toContain('la registra el Presidente del Comité');
    expect(text).not.toContain('envía el plan a aprobación');
  });

  it('registers the resolution and evaluates the impact with both permissions', () => {
    const text = getImprovementPlansDescription([
      grant('plan_mejora.editar'),
      grant('resolucion.registrar'),
    ]);

    expect(text).toContain('registra la resolución del Decano');
    expect(text).toContain('evalúa el impacto');
  });
});
