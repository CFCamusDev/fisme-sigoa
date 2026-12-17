import { backupPageSchema, type BackupListQueryDto, type BackupPageDto } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export type GetBackupsParams = Partial<Pick<BackupListQueryDto, 'page' | 'pageSize'>>;

export async function getBackups(params: GetBackupsParams = {}): Promise<BackupPageDto> {
  const response = await apiClient.get<unknown>('/backups', { params });
  return backupPageSchema.parse(response.data);
}
