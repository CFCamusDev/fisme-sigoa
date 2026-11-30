export const FILE_LIST_ENV: 'SIGOA_VITEST_FILE_LIST';
export const MAX_COMMAND_LENGTH: number;

export function resetFileListExitHandlersForTests(): void;

export function writeFileList(options?: {
  files?: string[];
  coverageInclude?: string[];
  packageDir?: string;
  packages?: Record<string, { files?: string[]; coverageInclude?: string[] }>;
  root?: string;
  cwd?: string;
}): {
  path: string;
  env: Record<string, string>;
  cleanup: () => void;
};

export function readFileList(env?: NodeJS.ProcessEnv): {
  files?: string[];
  coverageInclude?: string[];
  packages?: Record<string, { files?: string[]; coverageInclude?: string[] }>;
} | null;

export function narrowInclude(
  defaultInclude: string[],
  options?: {
    cwd?: string;
    env?: NodeJS.ProcessEnv;
    exclude?: string[];
  },
): string[];

export function narrowCoverageInclude(
  defaultInclude: string[],
  options?: {
    cwd?: string;
    env?: NodeJS.ProcessEnv;
  },
): string[];

export function assertListCoverage(
  files: string[],
  projects: Array<{ name: string; include: string[]; exclude?: string[] }>,
  options?: { cwd?: string },
): void;
