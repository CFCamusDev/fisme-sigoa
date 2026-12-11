import { act, render } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { resetTourPreviewForTests, useTourPreviewStore } from '../stores/tour-preview.store';
import { TourPreviewSlot } from './tour-preview-slot';

afterEach(() => {
  resetTourPreviewForTests();
});

describe('TourPreviewSlot (HU-095, T-095-33)', () => {
  it('renders only while its preview is active', () => {
    const { container } = render(<TourPreviewSlot id="row-actions-sessions" />);
    expect(container).toBeEmptyDOMElement();

    act(() => useTourPreviewStore.getState().show('columns-results'));
    expect(container).toBeEmptyDOMElement();

    act(() => useTourPreviewStore.getState().show('row-actions-sessions'));
    expect(
      container.querySelector('[data-tour="page:preview-row-actions-sessions"]'),
    ).not.toBeNull();

    act(() => useTourPreviewStore.getState().hide());
    expect(container).toBeEmptyDOMElement();
  });

  it.each([1, 2, 3, 4, 5])('mounts a single preview under StrictMode (round %i)', () => {
    resetTourPreviewForTests();
    const { container } = render(
      <StrictMode>
        <TourPreviewSlot id="columns-results" />
      </StrictMode>,
    );

    act(() => {
      useTourPreviewStore.getState().show('columns-results');
      useTourPreviewStore.getState().show('columns-results');
    });

    expect(container.querySelectorAll('[data-tour-preview]')).toHaveLength(1);
  });
});
