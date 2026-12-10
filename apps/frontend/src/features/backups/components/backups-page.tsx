import { PageHeader } from '@/components/common/page-header';

/**
 * Backups de la base de datos (HU-072, RF-072). Esta versión inicial solo fija el título de la
 * ruta; la tabla, el botón de backup manual y la descarga llegan en T-072-14.
 */
export function BackupsPage() {
  return (
    <PageHeader
      title="Backups"
      description="Historial de copias de seguridad de la base de datos del sistema."
    />
  );
}
