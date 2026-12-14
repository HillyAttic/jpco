'use client';

import { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  nrtInvoiceService,
  type NrtInvoice,
  type NrtInvoiceInput,
} from '@/services/nrt-invoice.service';

type FormState = {
  date: string;
  natureOfWork: string;
  client: string;
  amount: string;
  remark: string;
};

const todayLocal = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const emptyForm = (): FormState => ({
  date: todayLocal(),
  natureOfWork: '',
  client: '',
  amount: '',
  remark: '',
});

interface NrtInvoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingInvoice: NrtInvoice | null;
  submitterLabel: string;
  onSaved: () => void;
}

/** Create/edit form for an NRT invoice, shared by the NRT page and Pending Invoices review section. */
export function NrtInvoiceModal({
  isOpen,
  onClose,
  editingInvoice,
  submitterLabel,
  onSaved,
}: NrtInvoiceModalProps) {
  const [form, setForm] = useState<FormState>(emptyForm());
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setForm(
      editingInvoice
        ? {
            date: editingInvoice.date || todayLocal(),
            natureOfWork: editingInvoice.natureOfWork || '',
            client: editingInvoice.client || '',
            amount: editingInvoice.amount != null ? String(editingInvoice.amount) : '',
            remark: editingInvoice.remark || '',
          }
        : emptyForm()
    );
  }, [isOpen, editingInvoice]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.natureOfWork.trim() || !form.client.trim()) {
      toast.error('Nature of work and client are required');
      return;
    }

    const payload: NrtInvoiceInput = {
      date: form.date || todayLocal(),
      natureOfWork: form.natureOfWork.trim(),
      client: form.client.trim(),
      amount: form.amount.trim() === '' ? null : Number(form.amount),
      remark: form.remark.trim() || null,
    };
    if (payload.amount !== null && !Number.isFinite(payload.amount)) {
      toast.error('Amount must be a valid number');
      return;
    }

    setIsSaving(true);
    try {
      if (editingInvoice?.id) {
        await nrtInvoiceService.update(editingInvoice.id, payload);
        toast.success('NRT invoice updated');
      } else {
        await nrtInvoiceService.create(payload);
        toast.success('NRT invoice added');
      }
      onClose();
      onSaved();
    } catch {
      toast.error('Failed to save NRT invoice');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg w-[95vw] sm:w-full max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-lg">
            {editingInvoice ? 'Edit NRT Invoice' : 'New NRT Invoice'}
          </DialogTitle>
          <DialogDescription className="text-sm">
            Date and submitted by are filled automatically.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Date"
              type="date"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
              required
            />
            <Input label="Submitted By" value={submitterLabel} disabled readOnly />
          </div>

          <Input
            label="Nature of Work"
            value={form.natureOfWork}
            onChange={(e) => setForm({ ...form, natureOfWork: e.target.value })}
            placeholder="e.g. GST filing"
            required
          />

          <Input
            label="Client"
            value={form.client}
            onChange={(e) => setForm({ ...form, client: e.target.value })}
            placeholder="Client name"
            required
          />

          <Input
            label="Amount (optional)"
            type="number"
            min="0"
            step="any"
            value={form.amount}
            onChange={(e) => setForm({ ...form, amount: e.target.value })}
            placeholder="0"
          />

          <Textarea
            label="Remark (optional)"
            value={form.remark}
            onChange={(e) => setForm({ ...form, remark: e.target.value })}
            placeholder="Any note about this invoice"
          />

          <DialogFooter className="flex-col sm:flex-row gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isSaving}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button type="submit" loading={isSaving} disabled={isSaving} className="w-full sm:w-auto">
              {editingInvoice ? 'Save Changes' : 'Add Invoice'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
