import type { PopoverDOM } from 'driver.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ResolvedTourStep } from '../lib/build-role-tour';
import { renderTourPopover, type TourPopoverContext } from '../lib/tour-popover';

function buildPopover(): PopoverDOM {
  const wrapper = document.createElement('div');
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, parent: HTMLElement) => {
    const node = document.createElement(tag);
    parent.appendChild(node);
    return node;
  };
  const arrow = make('div', wrapper);
  const closeButton = make('button', wrapper);
  const title = make('header', wrapper);
  title.textContent = 'Ejecuciones y cronograma';
  const description = make('div', wrapper);
  description.textContent = 'Crea la ejecución.';
  const footer = make('footer', wrapper);
  const progress = make('span', footer);
  const footerButtons = make('span', footer);
  const previousButton = make('button', footerButtons);
  previousButton.textContent = 'Anterior';
  const nextButton = make('button', footerButtons);
  nextButton.textContent = 'Siguiente';
  document.body.appendChild(wrapper);
  return {
    wrapper,
    arrow,
    title,
    description,
    footer,
    progress,
    previousButton,
    nextButton,
    closeButton,
    footerButtons,
  };
}

const baseStep: ResolvedTourStep = {
  id: 'executions',
  target: { kind: 'nav', href: '/ejecuciones' },
  title: 'Ejecuciones y cronograma',
  text: 'Crea la ejecución.',
  needs: [],
};

function context(overrides: Partial<TourPopoverContext> = {}): TourPopoverContext {
  return {
    step: baseStep,
    index: 2,
    total: 8,
    eyebrow: 'Presidente del Comité',
    link: { href: '/ejecuciones', label: 'Ir a Ejecuciones' },
    onNavigate: vi.fn(),
    onSkip: vi.fn(),
    ...overrides,
  };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('renderTourPopover', () => {
  it('renders the eyebrow with role and position, progress, link and skip', () => {
    const popover = buildPopover();
    renderTourPopover(popover, context());

    expect(popover.wrapper).toHaveTextContent('Presidente del Comité · 3 de 8');
    expect(popover.wrapper.querySelectorAll('[aria-hidden="true"] > span')).toHaveLength(8);
    const filled = popover.wrapper.querySelectorAll('span.bg-brand-700');
    expect(filled).toHaveLength(3);
    expect(popover.wrapper.querySelector('a')).toHaveTextContent('Ir a Ejecuciones');
    expect(popover.footer.querySelector('button')).toHaveTextContent('Saltar recorrido');
  });

  it('marks who does the step with text, not only color', () => {
    const popover = buildPopover();
    renderTourPopover(
      popover,
      context({ step: { ...baseStep, lane: { roles: ['Presidente del Comité'], isYours: true } } }),
    );

    expect(popover.wrapper).toHaveTextContent('Lo hace: Presidente del Comité · Tú');
    expect(popover.wrapper.querySelector('svg')).not.toBeNull();
  });

  it('shows the lane without the «Tú» mark when another role does the step', () => {
    const popover = buildPopover();
    renderTourPopover(
      popover,
      context({ step: { ...baseStep, lane: { roles: ['Docente'], isYours: false } } }),
    );

    expect(popover.wrapper).toHaveTextContent('Lo hace: Docente');
    expect(popover.wrapper).not.toHaveTextContent('Tú');
  });

  it('exposes a labelled dialog', () => {
    const popover = buildPopover();
    renderTourPopover(popover, context());

    expect(popover.wrapper).toHaveAttribute('role', 'dialog');
    const labelledBy = popover.wrapper.getAttribute('aria-labelledby');
    const describedBy = popover.wrapper.getAttribute('aria-describedby');
    expect(document.getElementById(labelledBy ?? '')).toBe(popover.title);
    expect(document.getElementById(describedBy ?? '')).toBe(popover.description);
  });

  it('draws requirements with icon and text only when the step has them', () => {
    const withNeeds = buildPopover();
    renderTourPopover(
      withNeeds,
      context({
        step: {
          ...baseStep,
          needs: [
            { key: 'COMMITTEE_CURRENT', done: true },
            { key: 'CATALOG_CURRENT', done: false },
          ],
        },
      }),
    );
    expect(withNeeds.wrapper).toHaveTextContent('Antes necesitas');
    expect(withNeeds.wrapper).toHaveTextContent('Comité vigente: Listo');
    expect(withNeeds.wrapper).toHaveTextContent('Catálogo vigente: Pendiente');

    const without = buildPopover();
    renderTourPopover(without, context());
    expect(without.wrapper).not.toHaveTextContent('Antes necesitas');
  });

  it('omits the link when the step has none and keeps one set of extras on re-render', () => {
    const popover = buildPopover();
    renderTourPopover(popover, context({ link: null }));
    expect(popover.wrapper.querySelector('a')).toBeNull();

    renderTourPopover(popover, context());
    renderTourPopover(popover, context({ index: 3 }));
    expect(popover.wrapper.querySelectorAll('a')).toHaveLength(1);
    expect(popover.footer.querySelectorAll('button[data-sigoa-tour-extra]')).toHaveLength(1);
    expect(popover.wrapper).toHaveTextContent('Presidente del Comité · 4 de 8');
  });

  it('navigates from the link without a page load and skips from the footer', () => {
    const onNavigate = vi.fn();
    const onSkip = vi.fn();
    const popover = buildPopover();
    renderTourPopover(popover, context({ onNavigate, onSkip }));

    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    popover.wrapper.querySelector('a')?.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(onNavigate).toHaveBeenCalledWith('/ejecuciones');

    popover.footer.querySelector<HTMLButtonElement>('button[data-sigoa-tour-extra]')?.click();
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it('traps focus inside the popover with Tab and Shift+Tab', () => {
    const popover = buildPopover();
    renderTourPopover(popover, context());
    const items = Array.from(
      popover.wrapper.querySelectorAll<HTMLElement>('button, a[href]'),
    ).filter((node) => !(node as HTMLButtonElement).disabled);
    const first = items[0]!;
    const last = items.at(-1)!;
    expect(last).toBe(popover.nextButton);

    last.focus();
    const forward = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    popover.wrapper.dispatchEvent(forward);
    expect(forward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);

    const backward = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    popover.wrapper.dispatchEvent(backward);
    expect(backward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);
  });

  it('does not trap Tab in the middle of the popover', () => {
    const popover = buildPopover();
    renderTourPopover(popover, context());
    popover.previousButton.focus();
    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    popover.wrapper.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });
});

describe('flow step lane and status (HU-095, D13)', () => {
  it('shows who does it, where and the status', () => {
    const popover = buildPopover();
    renderTourPopover(
      popover,
      context({
        step: {
          ...baseStep,
          lane: {
            roles: ['Presidente del Comité'],
            isYours: false,
            where: 'Instrumentos por aprobar',
          },
          status: 'Hay instrumentos esperando aprobación',
        },
      }),
    );

    expect(popover.wrapper).toHaveTextContent(
      'Lo hace: Presidente del Comité · en Instrumentos por aprobar',
    );
    expect(popover.wrapper).toHaveTextContent('Estado: Hay instrumentos esperando aprobación');
  });

  it('omits the status when the step has none', () => {
    const popover = buildPopover();
    renderTourPopover(
      popover,
      context({ step: { ...baseStep, lane: { roles: ['Docente'], isYours: true } } }),
    );

    expect(popover.wrapper).toHaveTextContent('Lo hace: Docente · Tú');
    expect(popover.wrapper).not.toHaveTextContent('Estado:');
  });
});
