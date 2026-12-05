import { getWorkerSeeder, type SeedSurveySessionResult } from './seeder';

/**
 * Siembra una sesión de empleadores vinculada a dos ejecuciones abiertas (OE y AG) junto con las
 * versiones publicadas del catálogo, escalas, parámetros y plantillas oficiales.
 */
export async function seedSurveySession(): Promise<SeedSurveySessionResult> {
  return getWorkerSeeder().seedSurveySession();
}
