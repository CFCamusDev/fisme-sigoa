import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FLOW_TOURS } from '../content/flow-tours';
import { PAGE_ANCHORS } from '../content/page-anchors';

const SRC = resolve(import.meta.dirname, '../../..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return sourceFiles(path);
    }
    return entry.name.endsWith('.tsx') && !entry.name.endsWith('.test.tsx') ? [path] : [];
  });
}

const sources = sourceFiles(join(SRC, 'features')).map((path) => ({
  path,
  text: readFileSync(path, 'utf8'),
}));

describe('page anchors (HU-095, D13)', () => {
  it.each(Object.keys(PAGE_ANCHORS))('anchor %s is rendered by a screen component', (id) => {
    const users = sources.filter((source) => source.text.includes(`tourAnchor('${id}')`));

    expect(users.length, `ninguna pantalla dibuja el ancla ${id}`).toBeGreaterThan(0);
  });

  it('every anchor used by a flow step is registered and used by a screen', () => {
    for (const tour of FLOW_TOURS) {
      for (const step of tour.steps) {
        if (!step.anchor) continue;
        expect(PAGE_ANCHORS[step.anchor], `${tour.id}/${step.id}`).toBeDefined();
        expect(PAGE_ANCHORS[step.anchor].screen, `${tour.id}/${step.id}`).toBe(step.screen);
      }
    }
  });

  it('no screen draws an anchor that is not registered', () => {
    for (const source of sources) {
      for (const match of source.text.matchAll(/tourAnchor\('([^']+)'\)/g)) {
        expect(Object.keys(PAGE_ANCHORS), `${source.path} -> ${match[1]}`).toContain(match[1]);
      }
    }
  });
});
