import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { narrowInclude } from '../../scripts/ci/vitest-file-list.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    environment: 'node',
    include: narrowInclude(['src/**/*.test.ts'], { cwd: __dirname }),
  },
});
