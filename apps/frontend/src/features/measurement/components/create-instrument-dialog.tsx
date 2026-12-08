import { useState } from 'react';
import {
  createInstrumentRequestSchema,
  type InstrumentDto,
  type InstrumentTypeDto,
} from '@sigoa/shared';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { useCreateInstrument } from '../hooks';
import { getInstrumentErrorMessage } from '../lib/instrument-error-message';

export interface CreateInstrumentDialogProps {
  readonly courseOfferingId: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onCreated: (instrument: InstrumentDto) => void;
}

export function CreateInstrumentDialog({
  courseOfferingId,
  open,
  onOpenChange,
  onCreated,
}: CreateInstrumentDialogProps) {
  const mutation = useCreateInstrument(courseOfferingId);
  const [type, setType] = useState<InstrumentTypeDto>('RUBRIC');
  const [title, setTitle] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setType('RUBRIC');
      setTitle('');
      setErrorMessage(null);
    }
    onOpenChange(nextOpen);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (mutation.isPending) {
      return;
    }

    setErrorMessage(null);
    const parsed = createInstrumentRequestSchema.safeParse({
      courseOfferingId,
      type,
      title,
    });

    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Revisa los datos ingresados.');
      return;
    }

    try {
      const created = await mutation.mutateAsync(parsed.data);
      onOpenChange(false);
      onCreated(created);
    } catch (error) {
      setErrorMessage(getInstrumentErrorMessage(error, 'No se pudo crear el instrumento.'));
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nuevo instrumento de evaluación</DialogTitle>
          <DialogDescription>
            Elige el tipo de instrumento y asígnale un título para comenzar en borrador.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {errorMessage ? (
            <Alert variant="destructive" role="alert">
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="create-instrument-type">Tipo de instrumento</Label>
            <Select
              id="create-instrument-type"
              value={type}
              onChange={(event) => setType(event.target.value as InstrumentTypeDto)}
              disabled={mutation.isPending}
            >
              <option value="RUBRIC">Rúbrica analítica</option>
              <option value="CHECKLIST">Lista de cotejo</option>
              <option value="OBSERVATION_GUIDE">Guía de observación</option>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="create-instrument-title">Título</Label>
            <Input
              id="create-instrument-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Ej. Rúbrica de evaluación de Tesis II"
              disabled={mutation.isPending}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={mutation.isPending}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? 'Creando…' : 'Crear instrumento'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
