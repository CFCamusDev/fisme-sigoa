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

  it('renders the children when its preview is not active', () => {
    const { getByText } = render(
      <TourPreviewSlot id="row-actions-sessions">
        <p>Estado vacío</p>
      </TourPreviewSlot>,
    );
    expect(getByText('Estado vacío')).toBeInTheDocument();

    act(() => useTourPreviewStore.getState().show('columns-results'));
    expect(getByText('Estado vacío')).toBeInTheDocument();
  });

  it('replaces the children while active and restores them when hidden', () => {
    const { queryByText, container } = render(
      <TourPreviewSlot id="row-actions-sessions">
        <p>Estado vacío</p>
      </TourPreviewSlot>,
    );

    act(() => useTourPreviewStore.getState().show('row-actions-sessions'));
    expect(queryByText('Estado vacío')).not.toBeInTheDocument();
    expect(container.querySelector('[data-tour-preview]')).not.toBeNull();

    act(() => useTourPreviewStore.getState().hide());
    expect(queryByText('Estado vacío')).toBeInTheDocument();
    expect(container.querySelector('[data-tour-preview]')).toBeNull();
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
