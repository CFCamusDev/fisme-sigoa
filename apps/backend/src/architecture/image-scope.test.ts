import { describe, expect, it } from 'vitest';
import {
  decideImageJobScope,
  touchesImageOrPdfScope,
  // @ts-expect-error script sin archivo de declaraciones .d.ts
} from '../../../../scripts/ci/image-scope.mjs';
// @ts-expect-error script sin archivo de declaraciones .d.ts
import { touchesImageOrPdfScope as localTouchesImageOrPdfScope } from '../../../../scripts/ci/verify-pr-local.mjs';

describe('image-scope shared logic (T-088-08)', () => {
  it('shares one scope list with the local verifier', () => {
    expect(localTouchesImageOrPdfScope).toBe(touchesImageOrPdfScope);
    expect(touchesImageOrPdfScope('apps/backend/Dockerfile')).toBe(true);
    expect(touchesImageOrPdfScope('apps/backend/src/shared/pdf/generator.ts')).toBe(true);
    expect(touchesImageOrPdfScope('apps/frontend/src/App.tsx')).toBe(false);
  });

  it('skips outside the scope', () => {
    const decision = decideImageJobScope({
      eventName: 'pull_request',
      baseRef: 'develop',
      labels: [],
      changedFiles: ['apps/frontend/src/App.tsx', 'docs/historias.md'],
    });
    expect(decision.run).toBe(false);
    expect(decision.reason).toContain('omitido por alcance');
  });

  it('always runs in push, release and force-all', () => {
    expect(
      decideImageJobScope({
        eventName: 'push',
        baseRef: '',
        changedFiles: ['apps/frontend/src/App.tsx'],
      }).run,
    ).toBe(true);

    expect(
      decideImageJobScope({
        eventName: 'pull_request',
        baseRef: 'main',
        changedFiles: ['apps/frontend/src/App.tsx'],
      }).run,
    ).toBe(true);

    expect(
      decideImageJobScope({
        eventName: 'pull_request',
        baseRef: 'develop',
        labels: ['force-all'],
        changedFiles: ['apps/frontend/src/App.tsx'],
      }).run,
    ).toBe(true);
  });

  it('runs everything when the diff cannot be computed', () => {
    expect(
      decideImageJobScope({
        eventName: 'pull_request',
        baseRef: 'develop',
        changedFiles: null,
        diffError: 'API rate limit',
      }).run,
    ).toBe(true);
  });
});
