import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config, Driver } from 'driver.js';
import {
  isTourRunning,
  resetTourForTests,
  setDriverFactoryForTests,
  startTour,
} from '../lib/tour-runner';

const drive = vi.fn();
const destroy = vi.fn();
let onDestroyed: (() => void) | undefined;
const driverFactory = vi.fn((config: Config = {}) => {
  onDestroyed = config.onDestroyed as (() => void) | undefined;
  return { drive, destroy } as unknown as Driver;
});

const steps = [
  { id: 'welcome', title: 'Bienvenida', description: 'Hola' },
  { id: 'sidebar', selector: '[data-tour="sidebar"]', title: 'Menú', description: 'Menú' },
];

beforeEach(() => {
  drive.mockClear();
  destroy.mockClear();
  driverFactory.mockClear();
  onDestroyed = undefined;
  setDriverFactoryForTests(driverFactory);
});

afterEach(() => {
  resetTourForTests();
  setDriverFactoryForTests(null);
  document.body.innerHTML = '';
});

describe('tour runner', () => {
  it('starts a single tour when called many times at once', () => {
    for (let round = 0; round < 5; round += 1) {
      resetTourForTests();
      driverFactory.mockClear();
      drive.mockClear();

      const results = Array.from({ length: 10 }, () => startTour(steps));

      expect(results.filter(Boolean)).toHaveLength(1);
      expect(driverFactory).toHaveBeenCalledTimes(1);
      expect(drive).toHaveBeenCalledTimes(1);
    }
  });

  it('allows a new tour after the previous one is destroyed', () => {
    expect(startTour(steps)).toBe(true);
    expect(isTourRunning()).toBe(true);

    onDestroyed?.();

    expect(isTourRunning()).toBe(false);
    expect(startTour(steps)).toBe(true);
  });

  it('does not start a tour without steps', () => {
    expect(startTour([])).toBe(false);
    expect(driverFactory).not.toHaveBeenCalled();
  });

  it('centers steps whose element is not visible', () => {
    const sidebar = document.createElement('div');
    sidebar.setAttribute('data-tour', 'sidebar');
    document.body.appendChild(sidebar);
    // jsdom no calcula layout: getClientRects() es vacío, igual que un elemento oculto.

    startTour(steps);

    const config = driverFactory.mock.calls[0]?.[0] as unknown as {
      steps: { element?: unknown }[];
    };
    expect(config.steps[1]?.element).toBeUndefined();
  });
});
