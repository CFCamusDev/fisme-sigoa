import { useRef, useState } from 'react';
import type { StakeholderListMemberDto, StakeholderListTypeValue } from '@sigoa/shared';
import { Can } from '@/components/common/can';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  STAKEHOLDER_LIST_COLUMNS,
  STAKEHOLDER_LIST_TYPE_LABELS,
} from '../lib/stakeholder-list-labels';
import { EditRepresentativeDialog } from './edit-representative-dialog';

export interface StakeholderListMembersTableProps {
  readonly listId?: string;
  readonly type: StakeholderListTypeValue;
  readonly year: number;
  readonly members: readonly StakeholderListMemberDto[];
}

export function StakeholderListMembersTable({
  listId,
  type,
  year,
  members,
}: StakeholderListMembersTableProps) {
  const columns = STAKEHOLDER_LIST_COLUMNS[type];
  const [editingMember, setEditingMember] = useState<StakeholderListMemberDto | null>(null);
  const triggerRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const lastTriggerMemberIdRef = useRef<string | null>(null);

  const resolvedListId = listId ?? members[0]?.listId ?? '';

  return (
    <>
      <div className="overflow-x-auto rounded-lg border border-border bg-card text-card-foreground">
        <Table>
          <caption className="sr-only">
            Miembros de la lista de {STAKEHOLDER_LIST_TYPE_LABELS[type]} {year}
          </caption>
          <TableHeader>
            <TableRow>
              {columns.map((column) => (
                <TableHead key={column.key} scope="col">
                  {column.label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.map((member) => (
              <TableRow key={member.id}>
                {columns.map((column, index) => {
                  const raw = member[column.key];
                  const display = raw === null || raw === undefined ? '—' : String(raw);

                  if (type === 'EMPLOYER' && column.key === 'representative') {
                    return (
                      <TableCell key={column.key} className="text-foreground">
                        <div className="space-y-1">
                          <div>
                            <span>{display}</span>
                            {member.representativeDni ? (
                              <span className="block text-xs text-muted-foreground">
                                DNI {member.representativeDni}
                              </span>
                            ) : null}
                          </div>
                          {member.missingRepresentativeDni ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <StatusBadge
                                status="MISSING_DATA"
                                label="Falta DNI del representante"
                              />
                              <Can permission="constituyente.editar">
                                <Button
                                  ref={(el) => {
                                    triggerRefs.current[member.id] = el;
                                  }}
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  aria-label={`Completar DNI de ${member.fullName}`}
                                  onClick={() => {
                                    lastTriggerMemberIdRef.current = member.id;
                                    setEditingMember(member);
                                  }}
                                >
                                  Completar DNI
                                </Button>
                              </Can>
                            </div>
                          ) : null}
                        </div>
                      </TableCell>
                    );
                  }

                  return (
                    <TableCell
                      key={column.key}
                      className={index === 0 ? 'font-medium text-foreground' : 'text-foreground'}
                    >
                      {display}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <EditRepresentativeDialog
        listId={resolvedListId}
        member={editingMember}
        onClose={() => setEditingMember(null)}
        onRestoreFocus={() => {
          const triggerId = lastTriggerMemberIdRef.current;
          if (triggerId) {
            triggerRefs.current[triggerId]?.focus();
          }
        }}
      />
    </>
  );
}
