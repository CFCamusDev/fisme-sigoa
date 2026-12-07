import { describe, expect, it } from 'vitest';
import { buildAlignmentRenderData } from './modules/measurement/domain/policies/build-alignment-render-data.js';
import { renderTemplateHtml } from './modules/templates/domain/policies/template-renderer.js';
import { ANNEX_TEMPLATES_5_TO_8 } from './modules/templates/infrastructure/prisma/seed/annexes-5-8.js';

describe('FO-08 alignment matrix template rendering', () => {
  it('renders marks in the right cells without leaving unresolved placeholders', () => {
    const fo08 = ANNEX_TEMPLATES_5_TO_8.find((template) => template.code === 'FO-08');
    expect(fo08).toBeDefined();

    const data = buildAlignmentRenderData({
      attributes: [
        { id: 'a1', code: 'AG-C01', name: 'Atributo 1' },
        { id: 'a2', code: 'AG-C02', name: 'Atributo 2' },
      ],
      courses: [
        { id: 'c1', cycle: 1, code: 'SI-101', name: 'Algoritmos', credits: 4 },
        { id: 'c2', cycle: 2, code: 'SI-201', name: 'Redes', credits: 3 },
      ],
      marks: [
        { courseId: 'c1', attributeId: 'a2', mark: 'X' },
        { courseId: 'c2', attributeId: 'a1', mark: 'R' },
      ],
    });

    const rendered = renderTemplateHtml(fo08!.content, {
      ...data,
      scalars: { ...data.scalars, 'logo.url': 'https://example.test/logo.png' },
    });

    expect(rendered).toContain('<th>AG-C01</th><th>AG-C02</th>');
    expect(rendered).toContain('<td>SI-101</td><td>Algoritmos</td><td>4</td><td></td><td>X</td>');
    expect(rendered).toContain('<td>SI-201</td><td>Redes</td><td>3</td><td>R</td><td></td>');
    expect(rendered).not.toMatch(/\{\{[^}]+\}\}/);
  });
});
