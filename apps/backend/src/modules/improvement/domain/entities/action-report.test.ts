import { describe, expect, it } from 'vitest';
import { InvalidActionReportError } from '../errors/improvement-errors.js';
import { ActionReport } from './action-report.js';

const NOW = new Date('2027-06-20T16:00:00.000Z');

const input = {
  id: 'report-1',
  actionId: 'action-1',
  summary: '  Se actualizó el sílabo  ',
  results: ' Cobertura del 100 % ',
  evidences: [{ url: 'https://example.com/informe', description: ' Informe final ' }],
  createdBy: 'user-1',
  now: NOW,
};

describe('ActionReport (HU-067)', () => {
  it('registers a report trimming the texts and keeping the evidences', () => {
    const report = ActionReport.register(input);

    expect(report.toProps()).toEqual({
      id: 'report-1',
      actionId: 'action-1',
      summary: 'Se actualizó el sílabo',
      results: 'Cobertura del 100 %',
      evidences: [{ url: 'https://example.com/informe', description: 'Informe final' }],
      createdBy: 'user-1',
      createdAt: NOW,
    });
  });

  it.each([
    ['a blank summary', { summary: '  ' }],
    ['blank results', { results: '' }],
    ['no evidences', { evidences: [] }],
    [
      'six evidences',
      {
        evidences: Array.from({ length: 6 }, (_, index) => ({
          url: `https://example.com/${index}`,
          description: 'Evidencia',
        })),
      },
    ],
    ['an http link', { evidences: [{ url: 'http://example.com/a', description: 'Evidencia' }] }],
    [
      'a javascript link',
      { evidences: [{ url: 'javascript:alert(1)', description: 'Evidencia' }] },
    ],
    [
      'a link that is not a url',
      { evidences: [{ url: 'no es un enlace', description: 'Evidencia' }] },
    ],
    [
      'a blank evidence description',
      { evidences: [{ url: 'https://example.com/a', description: ' ' }] },
    ],
  ])('rejects %s', (_label, overrides) => {
    expect(() => ActionReport.register({ ...input, ...overrides })).toThrow(
      InvalidActionReportError,
    );
  });
});
