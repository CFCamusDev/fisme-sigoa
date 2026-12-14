import { useState } from 'react';
import type { EnrollmentDto, EnrollmentListResponseDto, EnrollmentStatusDto } from '@sigoa/shared';
import { ConfirmDialog } from '@/components/common';
import { Can } from '@/components/common/can';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { usePermission } from '@/hooks/use-permission';
import { useRestoreFocus } from '@/hooks/use-restore-focus';

const NUMBER_FORMAT = new Intl.NumberFormat('es-PE');

export interface EnrollmentsTableProps {
  readonly data: EnrollmentListResponseDto;
  readonly pendingEnrollmentId: string | null;
  readonly onPageChange: (page: number) => void;
  readonly onChangeStatus: (
    enrollment: EnrollmentDto,
    nextStatus: EnrollmentStatusDto,
  ) => Promise<void> | void;
}

export function EnrollmentsTable({
  data,
  pendingEnrollmentId,
  onPageChange,
  onChangeStatus,
}: EnrollmentsTableProps) {
  const { allowed: canEdit } = usePermission('academico.editar');
  const [confirmTarget, setConfirmTarget] = useState<EnrollmentDto | null>(null);
  const { remember, restore } = useRestoreFocus();
  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const isConfirmPending = confirmTarget !== null && pendingEnrollmentId === confirmTarget.id;

  async function handleConfirmDisable() {
    if (!confirmTarget) {
      return;
    }
    const target = confirmTarget;
    await onChangeStatus(target, 'DISABLED');
    setConfirmTarget(null);
    restore();
  }

  return (
    <section
      aria-labelledby="enrollments-table-heading"
      className="space-y-4 rounded-lg border border-border bg-card p-6 text-card-foreground"
    >
      <div className="space-y-1">
        <h2 id="enrollments-table-heading" className="text-lg font-semibold text-foreground">
          Estudiantes matriculados
        </h2>
        <p className="text-sm text-muted-foreground">
          {`${NUMBER_FORMAT.format(data.total)} estudiante(s) matriculados en este curso, ordenados por apellidos y nombres.`}
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th scope="col" className="py-2 pr-4 font-medium">
                Código
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Apellidos y nombres
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Estado
              </th>
              {canEdit && (
                <th scope="col" className="py-2 text-right font-medium">
                  Acción
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {data.items.map((item) => {
              const isActive = item.status === 'ACTIVE';
              const nextStatus: EnrollmentStatusDto = isActive ? 'DISABLED' : 'ACTIVE';
              const isPending = pendingEnrollmentId === item.id;

              return (
                <tr key={item.id}>
                  <td className="py-3 pr-4 font-mono font-medium text-foreground">
                    {item.student.code}
                  </td>
                  <td className="py-3 pr-4 text-foreground">{item.student.fullName}</td>
                  <td className="py-3 pr-4">
                    {isActive ? (
                      <StatusBadge status="ACTIVE" />
                    ) : (
                      <StatusBadge status="INACTIVE" label="Inhabilitado" />
                    )}
                  </td>
                  {canEdit && (
                    <td className="py-3 text-right">
                      <Can permission="academico.editar">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isPending}
                          aria-label={
                            isActive
                              ? `Inhabilitar a ${item.student.fullName}`
                              : `Habilitar a ${item.student.fullName}`
                          }
                          onClick={(event) => {
                            if (isActive) {
                              remember(event.currentTarget);
                              setConfirmTarget(item);
                              return;
                            }
                            void onChangeStatus(item, nextStatus);
                          }}
                        >
                          {isPending ? 'Actualizando…' : isActive ? 'Inhabilitar' : 'Habilitar'}
                        </Button>
                      </Can>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-border pt-4 text-sm text-muted-foreground">
          <span>
            {`Página ${NUMBER_FORMAT.format(data.page)} de ${NUMBER_FORMAT.format(totalPages)}`}
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={data.page <= 1}
              onClick={() => onPageChange(data.page - 1)}
            >
              Anterior
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={data.page >= totalPages}
              onClick={() => onPageChange(data.page + 1)}
            >
              Siguiente
            </Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmTarget !== null}
        onOpenChange={(open) => {
          if (!open && !isConfirmPending) {
            setConfirmTarget(null);
            restore();
          }
        }}
        title={confirmTarget ? `¿Inhabilitar a ${confirmTarget.student.fullName}?` : ''}
        description="Sus mediciones pendientes pasarán a «No evaluado – inhabilitado» y no podrá recibir puntajes. Podrás habilitarlo nuevamente."
        confirmLabel="Inhabilitar"
        pendingLabel="Inhabilitando…"
        cancelLabel="Cancelar"
        tone="destructive"
        isPending={isConfirmPending}
        onConfirm={handleConfirmDisable}
      />
    </section>
  );
}
