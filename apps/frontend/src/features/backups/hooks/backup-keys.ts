import type { GetBackupsParams } from '../api/get-backups';

export const backupKeys = {
  all: ['backups'] as const,
  list: (params: GetBackupsParams) => ['backups', 'list', params] as const,
};
