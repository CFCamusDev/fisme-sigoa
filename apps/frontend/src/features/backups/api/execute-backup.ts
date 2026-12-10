import { backupSchema, type BackupDto } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

/** Inicia un backup manual (HU-072, RF-072): responde de inmediato con el registro en curso. */
export async function executeBackup(): Promise<BackupDto> {
  const response = await apiClient.post<unknown>('/backups', {});
  return backupSchema.parse(response.data);
}
