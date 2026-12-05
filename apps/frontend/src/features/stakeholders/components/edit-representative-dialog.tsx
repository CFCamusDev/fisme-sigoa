import { useState } from 'react';
import { STAKEHOLDER_DNI_PATTERN, type StakeholderListMemberDto } from '@sigoa/shared';
import { FormDialog } from '@/components/common/form-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useEditListMemberRepresentative } from '../hooks/use-edit-list-member-representative';
import {
  getRepresentativeDniFieldError,
  getStakeholderListErrorMessage,
} from '../lib/stakeholder-list-error-message';

export interface EditRepresentativeDialogProps {
  readonly listId: string;
  readonly member: StakeholderListMemberDto | null;
  readonly onClose: () => void;
  readonly onRestoreFocus?: () => void;
}

interface EditRepresentativeFormProps {
  readonly listId: string;
  readonly member: StakeholderListMemberDto;
  readonly onClose: () => void;
  readonly onBusyChange: (busy: boolean) => void;
}

function EditRepresentativeForm({
  listId,
  member,
  onClose,
  onBusyChange,
}: EditRepresentativeFormProps) {
  const [representative, setRepresentative] = useState(member.representative ?? '');
  const [representativeDni, setRepresentativeDni] = useState('');
  const [representativeError, setRepresentativeError] = useState<string | null>(null);
  const [dniError, setDniError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const mutation = useEditListMemberRepresentative();

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();

    const trimmedRep = representative.trim();
    const trimmedDni = representativeDni.trim();
    let hasError = false;

    if (!trimmedRep) {
      setRepresentativeError('Ingresa el nombre del representante legal.');
      hasError = true;
    } else {
      setRepresentativeError(null);
    }

    if (!STAKEHOLDER_DNI_PATTERN.test(trimmedDni)) {
      setDniError('Ingresa un DNI válido de 8 dígitos.');
      hasError = true;
    } else {
      setDniError(null);
    }

    if (hasError) {
      return;
    }

    setSubmitError(null);
    onBusyChange(true);
    try {
      await mutation.mutateAsync({
        listId,
        memberId: member.id,
        representative: trimmedRep,
        representativeDni: trimmedDni,
      });
      onClose();
    } catch (error) {
      const fieldError = getRepresentativeDniFieldError(error);
      if (fieldError) {
        setDniError(fieldError);
      } else {
        setSubmitError(getStakeholderListErrorMessage(error));
      }
    } finally {
      onBusyChange(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {submitError ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{submitError}</AlertDescription>
        </Alert>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="edit-rep-name">Representante legal</Label>
        <Input
          id="edit-rep-name"
          type="text"
          value={representative}
          onChange={(event) => {
            setRepresentative(event.target.value);
            if (representativeError) {
              setRepresentativeError(null);
            }
          }}
          aria-invalid={representativeError ? true : undefined}
          aria-describedby={representativeError ? 'edit-rep-name-error' : undefined}
        />
        {representativeError ? (
          <p id="edit-rep-name-error" role="alert" className="text-xs text-destructive">
            {representativeError}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="edit-rep-dni">DNI del representante legal</Label>
        <Input
          id="edit-rep-dni"
          type="text"
          inputMode="numeric"
          maxLength={8}
          autoComplete="off"
          value={representativeDni}
          onChange={(event) => {
            setRepresentativeDni(event.target.value);
            if (dniError) {
              setDniError(null);
            }
          }}
          aria-invalid={dniError ? true : undefined}
          aria-describedby={dniError ? 'edit-rep-dni-error' : undefined}
          placeholder="Ej. 70000001"
        />
        {dniError ? (
          <p id="edit-rep-dni-error" role="alert" className="text-xs text-destructive">
            {dniError}
          </p>
        ) : null}
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" disabled={mutation.isPending} onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? 'Guardando…' : 'Guardar'}
        </Button>
      </div>
    </form>
  );
}

export function EditRepresentativeDialog({
  listId,
  member,
  onClose,
  onRestoreFocus,
}: EditRepresentativeDialogProps) {
  const [busy, setBusy] = useState(false);

  return (
    <FormDialog
      open={member !== null}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
      title="Completar DNI del representante"
      description={member ? member.fullName : undefined}
      size="sm"
      busy={busy}
      onRestoreFocus={onRestoreFocus}
    >
      {member ? (
        <EditRepresentativeForm
          key={member.id}
          listId={listId}
          member={member}
          onClose={onClose}
          onBusyChange={setBusy}
        />
      ) : null}
    </FormDialog>
  );
}
