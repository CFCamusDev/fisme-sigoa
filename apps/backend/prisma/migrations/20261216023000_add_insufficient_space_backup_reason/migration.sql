-- Agrega el motivo INSUFFICIENT_SPACE al enum BackupFailureReason para distinguir ENOSPC de permisos (T-096-55).
ALTER TYPE "BackupFailureReason" ADD VALUE IF NOT EXISTS 'INSUFFICIENT_SPACE';
