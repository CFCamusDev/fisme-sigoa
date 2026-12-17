import { waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Config, Driver } from 'driver.js';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/render';
import { FLOW_TOURS } from '../content/flow-tours';
import { useFlowTours } from '../hooks/use-flow-tours';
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
const TEACHER_GRANTS = [{ code: 'instrumento.editar', scope: 'OWN' }] as const;
let driverConfig: Config = {};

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

/** Arranca F1 desde el paso indicado, como lo hace el botón «Cómo funciona». */
function StartF1({ index }: { readonly index: number }) {
  const { isReady, startFlow } = useFlowTours('/mis-cursos');
  const flow = FLOW_TOURS.find((candidate) => candidate.id === 'F1')!;
  return (
    <button type="button" disabled={!isReady} onClick={() => startFlow(flow, index)}>
      start
    </button>
  );
}

function addInstrumentsLink(): HTMLAnchorElement {
  const link = document.createElement('a');
  link.setAttribute('data-tour', 'page:my-courses-instruments-button');
  link.getClientRects = () => [{}] as unknown as DOMRectList;
  link.getBoundingClientRect = () =>
    ({ left: 10, right: 200, top: 20, width: 190, height: 30 }) as DOMRect;
  link.addEventListener('click', (event) => event.preventDefault());
  document.body.appendChild(link);
  return link;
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

  it.each([1, 2, 3, 4, 5])(
    'continues at create-instrument after clicking the highlighted instruments link (round %i)',
    async () => {
      const user = userEvent.setup();
      const steps = FLOW_TOURS.find((candidate) => candidate.id === 'F1')!.steps;
      const myCourses = steps.findIndex((entry) => entry.id === 'my-courses');
      const create = steps.findIndex((entry) => entry.id === 'create-instrument');
      setDriverFactoryForTests(((config: Config) => {
        driverConfig = config;
        return { drive, destroy };
      }) as unknown as typeof import('driver.js').driver);
      const link = addInstrumentsLink();
      const first = renderWithProviders(<StartF1 index={myCourses} />, {
        permissions: TEACHER_GRANTS,
        initialEntries: ['/mis-cursos'],
      });
      const start = await first.findByRole('button', { name: 'start' });
      await waitFor(() => expect(start).toBeEnabled());
      await user.click(start);
      await waitFor(() => expect(drive).toHaveBeenCalledWith(myCourses));

      const popover = {
        wrapper: document.createElement('div'),
        title: document.createElement('div'),
        description: document.createElement('div'),
        footer: document.createElement('div'),
        footerButtons: document.createElement('div'),
        previousButton: document.createElement('button'),
        nextButton: document.createElement('button'),
        closeButton: document.createElement('button'),
        progress: document.createElement('span'),
        arrow: document.createElement('div'),
      };
      (driverConfig.onPopoverRender as unknown as (...args: unknown[]) => void)(popover, {
        state: { activeIndex: myCourses },
      });
      await user.click(link);
      expect(destroy).toHaveBeenCalledTimes(1);
      (driverConfig.onDestroyed as unknown as () => void)();
      first.unmount();
      link.remove();
      drive.mockClear();

      renderAt('/cursos-semestre/c1/instrumentos', true);

      await waitFor(() => expect(drive).toHaveBeenCalledTimes(1));
      expect(drive).toHaveBeenCalledWith(create);
      expect(consumeFlowResume(USER)).toBeNull();
    },
    10000,
  );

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
