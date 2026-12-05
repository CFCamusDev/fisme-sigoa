import { Router } from 'express';

export interface AcademicModuleDependencies {
  readonly [key: string]: unknown;
}

export function createAcademicModule(_deps?: AcademicModuleDependencies): Router {
  return Router();
}
