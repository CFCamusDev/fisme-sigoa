import { waitFor } from '@testing-library/react';
import type { Driver } from 'driver.js';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/render';
import { clearFlowResumeForTests, consumeFlowResume, saveFlowResume } from '../lib/flow-resume';
import { resetTourForTests, setDriverFactoryForTests } from '../lib/tour-runner';
import { FlowResume } from './flow-resume';

const drive = vi.fn();
const destroy = vi.fn();
const GRANTS = [
  { code: 'instrumento.aprobar', scope: 'GLOBAL' },
  { code: 'resultado.ver', scope: 'GLOBAL' },
] as const;
const USER = 'usr-test-default';

let rafSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  // Los fotogramas se resuelven al instante: la espera de enlaces no depende del reloj.
  rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    callback(0);
    return 1;
  });
  drive.mockClear();
  destroy.mockClear();
  clearFlowResumeForTests();
  setDriverFactoryForTests(() => ({ drive, destroy }) as unknown as Driver);
});

afterEach(() => {
  rafSpy.mockRestore();
  resetTourForTests();
  setDriverFactoryForTests(null);
  clearFlowResumeForTests();
});

function renderAt(path: string, strict = false) {
  const ui = <FlowResume />;
  return renderWithProviders(strict ? <StrictMode>{ui}</StrictMode> : ui, {
    permissions: GRANTS,
    initialEntries: [path],
  });
}

describe('FlowResume (HU-095, D13)', () => {
  it('resumes at the first step whose screen matches the new route', async () => {
    saveFlowResume({ userId: USER, flowId: 'F1', index: 0 });
    renderAt('/instrumentos-por-aprobar');

    await waitFor(() => expect(drive).toHaveBeenCalledTimes(1));
    // F1: el primer paso desde el índice cuya pantalla es /instrumentos-por-aprobar.
    expect(drive).toHaveBeenCalledWith(expect.any(Number));
    expect(drive.mock.calls[0]?.[0]).toBeGreaterThan(0);
    expect(consumeFlowResume(USER)).toBeNull();
  });

  it('drops the state when no step matches the route', async () => {
    saveFlowResume({ userId: USER, flowId: 'F1', index: 0 });
    renderAt('/usuarios');

    await waitFor(() => expect(consumeFlowResume(USER)).toBeNull());
    expect(drive).not.toHaveBeenCalled();
  });

  it("discards another user's state", async () => {
    saveFlowResume({ userId: 'someone-else', flowId: 'F1', index: 0 });
    renderAt('/instrumentos-por-aprobar');

    await waitFor(() => expect(sessionStorage.getItem('sigoa.onboarding.flow-resume')).toBeNull());
    expect(drive).not.toHaveBeenCalled();
  });

  it.each([1, 2, 3, 4, 5])('resumes once under StrictMode and remount (round %i)', async () => {
    saveFlowResume({ userId: USER, flowId: 'F1', index: 0 });
    const { unmount } = renderAt('/instrumentos-por-aprobar', true);

    await waitFor(() => expect(drive).toHaveBeenCalledTimes(1));
    unmount();
    renderAt('/instrumentos-por-aprobar', true);

    expect(drive).toHaveBeenCalledTimes(1);
  });

  it('ignores a resume while another tour is running', async () => {
    saveFlowResume({ userId: USER, flowId: 'F1', index: 0 });
    const { startTour } = await import('../lib/tour-runner');
    startTour([{ id: 'x', title: 'x', text: 'x', target: { kind: 'center' }, needs: [] }]);
    drive.mockClear();
    renderAt('/instrumentos-por-aprobar');

    await waitFor(() => expect(consumeFlowResume(USER)).toBeNull());
    expect(drive).not.toHaveBeenCalled();
  });
});
