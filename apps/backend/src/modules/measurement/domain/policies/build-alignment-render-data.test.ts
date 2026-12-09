import { describe, expect, it } from 'vitest';
import { buildAlignmentRenderData } from './build-alignment-render-data.js';

describe('buildAlignmentRenderData', () => {
  it('maps attributes, courses and per-course attribute marks', () => {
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
        { courseId: 'c1', attributeId: 'a1', mark: 'I' },
        { courseId: 'c2', attributeId: 'a2', mark: 'D' },
      ],
    });

    expect(data.collections['attributes']).toEqual([
      { 'attributes.code': 'AG-C01', 'attributes.name': 'Atributo 1' },
      { 'attributes.code': 'AG-C02', 'attributes.name': 'Atributo 2' },
    ]);
    expect(data.collections['courses']).toEqual([
      {
        'courses.number': '1',
        'courses.cycle': '1',
        'courses.code': 'SI-101',
        'courses.name': 'Algoritmos',
        'courses.credits': '4',
      },
      {
        'courses.number': '2',
        'courses.cycle': '2',
        'courses.code': 'SI-201',
        'courses.name': 'Redes',
        'courses.credits': '3',
      },
    ]);
    expect(data.collections['courses[0].attributes']).toEqual([
      { 'courses.mark': 'I' },
      { 'courses.mark': '' },
    ]);
    expect(data.collections['courses[1].attributes']).toEqual([
      { 'courses.mark': '' },
      { 'courses.mark': 'D' },
    ]);
  });
});
