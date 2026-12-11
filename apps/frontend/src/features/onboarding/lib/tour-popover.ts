import type { PopoverDOM } from 'driver.js';
import { MILESTONE_LABELS } from '../content/milestones';
import type { ResolvedTourStep } from './build-role-tour';

export interface TourPopoverContext {
  readonly step: ResolvedTourStep;
  readonly index: number;
  readonly total: number;
  readonly eyebrow: string;
  /** Enlace «Ir a …»: solo si el paso resalta una pantalla que el usuario puede abrir. */
  readonly link: { readonly href: string; readonly label: string } | null;
  readonly onNavigate: (href: string) => void;
  readonly onSkip: () => void;
}

export const TOUR_TITLE_ID = 'sigoa-tour-title';
export const TOUR_DESCRIPTION_ID = 'sigoa-tour-description';
const EXTRA_MARK = 'data-sigoa-tour-extra';
const SVG_NS = 'http://www.w3.org/2000/svg';

type IconName = 'compass' | 'map-pin' | 'help' | 'check' | 'circle';

const ICON_SHAPES: Readonly<Record<IconName, readonly Record<string, string>[]>> = {
  compass: [
    { tag: 'circle', cx: '12', cy: '12', r: '10' },
    { tag: 'polygon', points: '16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76' },
  ],
  'map-pin': [
    { tag: 'path', d: 'M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z' },
    { tag: 'circle', cx: '12', cy: '10', r: '3' },
  ],
  help: [
    { tag: 'circle', cx: '12', cy: '12', r: '10' },
    { tag: 'path', d: 'M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3' },
    { tag: 'path', d: 'M12 17h.01' },
  ],
  check: [
    { tag: 'circle', cx: '12', cy: '12', r: '10' },
    { tag: 'path', d: 'm9 12 2 2 4-4' },
  ],
  circle: [{ tag: 'circle', cx: '12', cy: '12', r: '10' }],
};

function icon(name: IconName, className: string): SVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', className);
  for (const { tag, ...attributes } of ICON_SHAPES[name]) {
    const shape = document.createElementNS(SVG_NS, tag ?? 'path');
    for (const [key, value] of Object.entries(attributes)) {
      shape.setAttribute(key, value);
    }
    svg.appendChild(shape);
  }
  return svg;
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.setAttribute(EXTRA_MARK, '');
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function stepIcon(step: ResolvedTourStep): IconName {
  if (step.target.kind === 'nav' || step.target.kind === 'page') return 'map-pin';
  if (step.target.kind === 'region') return 'help';
  return 'compass';
}

function buildHeader(ctx: TourPopoverContext): HTMLElement {
  const header = element('div', 'mb-2 flex items-center gap-3');
  const badge = element(
    'span',
    'inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-700',
  );
  badge.appendChild(icon(stepIcon(ctx.step), 'size-5'));
  const eyebrow = element(
    'span',
    'text-meta font-semibold uppercase tracking-wider text-muted-foreground',
    `${ctx.eyebrow} · ${ctx.index + 1} de ${ctx.total}`,
  );
  header.append(badge, eyebrow);
  return header;
}

function buildProgress(ctx: TourPopoverContext): HTMLElement {
  const bar = element('div', 'my-2 flex gap-1');
  bar.setAttribute('aria-hidden', 'true');
  for (let position = 0; position < ctx.total; position += 1) {
    bar.appendChild(
      element(
        'span',
        `h-1 flex-1 rounded-full transition-colors motion-color ${
          position <= ctx.index ? 'bg-brand-700' : 'bg-brand-100'
        }`,
      ),
    );
  }
  return bar;
}

function buildNeeds(step: ResolvedTourStep): HTMLElement | null {
  if (step.needs.length === 0) {
    return null;
  }
  const block = element('div', 'mt-3');
  block.appendChild(
    element(
      'p',
      'mb-1.5 text-meta font-semibold uppercase tracking-wider text-muted-foreground',
      'Antes necesitas',
    ),
  );
  const list = element('ul', 'flex flex-wrap gap-2');
  list.setAttribute('role', 'list');
  for (const need of step.needs) {
    const chip = element(
      'li',
      'inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-meta font-medium text-foreground',
    );
    chip.appendChild(icon(need.done ? 'check' : 'circle', 'size-3.5 shrink-0'));
    chip.appendChild(
      document.createTextNode(
        `${MILESTONE_LABELS[need.key]}: ${need.done ? 'Listo' : 'Pendiente'}`,
      ),
    );
    list.appendChild(chip);
  }
  block.appendChild(list);
  return block;
}

function buildLane(step: ResolvedTourStep): HTMLElement | null {
  if (!step.lane) {
    return null;
  }
  const { roles, isYours, where } = step.lane;
  const lane = element(
    'p',
    'mt-3 inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-meta font-medium text-foreground',
    `Lo hace: ${roles.join(' / ')}${isYours ? ' · Tú' : ''}${where ? ` · en ${where}` : ''}`,
  );
  lane.prepend(icon(isYours ? 'check' : 'circle', 'size-3.5 shrink-0'));
  return lane;
}

function buildStatus(step: ResolvedTourStep): HTMLElement | null {
  if (!step.status) {
    return null;
  }
  const status = element(
    'p',
    'mt-2 inline-flex items-start gap-1.5 text-label font-medium text-foreground',
    `Estado: ${step.status}`,
  );
  status.prepend(icon('circle', 'mt-0.5 size-3.5 shrink-0'));
  return status;
}

function buildLink(ctx: TourPopoverContext): HTMLElement | null {
  if (!ctx.link) {
    return null;
  }
  const { href, label } = ctx.link;
  const anchor = element(
    'a',
    'mt-3 inline-flex items-center gap-1 text-label font-semibold text-primary hover:underline focus-ring',
    `${label} →`,
  );
  anchor.setAttribute('href', href);
  anchor.addEventListener('click', (event) => {
    event.preventDefault();
    ctx.onNavigate(href);
  });
  return anchor;
}

function focusableIn(wrapper: HTMLElement): HTMLElement[] {
  return Array.from(wrapper.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]'));
}

/** Mantiene el foco dentro del popover mientras el tour está abierto (Tab y Mayús+Tab). */
function trapFocus(wrapper: HTMLElement): void {
  if (wrapper.dataset.sigoaTourTrap === '1') {
    return;
  }
  wrapper.dataset.sigoaTourTrap = '1';
  wrapper.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') {
      return;
    }
    const items = focusableIn(wrapper);
    const first = items[0];
    const last = items.at(-1);
    if (!first || !last) {
      return;
    }
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
}

/**
 * Completa el popover de Driver con el diseño del tour (HU-095): encabezado con icono y rol,
 * progreso, requisitos reales, enlace a la pantalla y «Saltar recorrido». Es idempotente: cada
 * paso retira lo que agregó el anterior.
 */
export function renderTourPopover(popover: PopoverDOM, ctx: TourPopoverContext): void {
  const { wrapper, title, description, footer } = popover;
  wrapper.querySelectorAll(`[${EXTRA_MARK}]`).forEach((node) => node.remove());

  wrapper.setAttribute('role', 'dialog');
  title.id = TOUR_TITLE_ID;
  description.id = TOUR_DESCRIPTION_ID;
  wrapper.setAttribute('aria-labelledby', TOUR_TITLE_ID);
  wrapper.setAttribute('aria-describedby', TOUR_DESCRIPTION_ID);

  title.before(buildHeader(ctx));
  title.after(buildProgress(ctx));

  const link = buildLink(ctx);
  if (link) {
    description.after(link);
  }
  const needs = buildNeeds(ctx.step);
  if (needs) {
    description.after(needs);
  }
  const status = buildStatus(ctx.step);
  if (status) {
    description.after(status);
  }
  const lane = buildLane(ctx.step);
  if (lane) {
    description.after(lane);
  }

  const skip = element(
    'button',
    'rounded-md px-1 text-label font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground focus-ring',
    'Saltar recorrido',
  );
  skip.type = 'button';
  skip.addEventListener('click', ctx.onSkip);
  footer.prepend(skip);

  trapFocus(wrapper);
}
