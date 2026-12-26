'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  PencilIcon,
  TrashIcon,
  InboxArrowDownIcon,
  DocumentTextIcon,
} from '@heroicons/react/24/outline';
import { nrtInvoiceService, type NrtInvoice } from '@/services/nrt-invoice.service';
import { NrtInvoiceModal } from './NrtInvoiceModal';

const formatDate = (value?: string | null) => {
  if (!value) return '—';
  const d = new Date(`${value}T00:00:00`);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

const formatCurrency = (amount?: number | null) => {
  if (amount == null) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);
};

/**
 * Admin review block on Pending Invoices: employee-submitted NRT invoices,
 * with edit / delete / move-to-tray actions.
 */
export function NrtReviewSection({ onMoved }: { onMoved?: () => void }) {
  const [invoices, setInvoices] = useState<NrtInvoice[]>([]);
  const [editingInvoice, setEditingInvoice] = useState<NrtInvoice | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [confirm, setConfirm] = useState<{
    type: 'delete' | 'tray';
    invoice: NrtInvoice;
    isLoading: boolean;
  } | null>(null);

  const load = useCallback(async () => {
    try {
      setInvoices(await nrtInvoiceService.list());
    } catch {
      // The main Pending Invoices page already surfaces load errors.
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openEdit = (invoice: NrtInvoice) => {
    setEditingInvoice(invoice);
    setIsModalOpen(true);
  };

  const runConfirm = async () => {
    if (!confirm?.invoice.id) return;
    setConfirm({ ...confirm, isLoading: true });
    try {
      if (confirm.type === 'tray') {
        await nrtInvoiceService.moveToTray(confirm.invoice.id);
        toast.success('Moved to Pending Invoices');
      } else {
        await nrtInvoiceService.remove(confirm.invoice.id);
        toast.success('NRT invoice deleted');
      }
      setConfirm(null);
      await load();
      onMoved?.();
    } catch {
      toast.error(confirm.type === 'tray' ? 'Failed to move to tray' : 'Failed to delete NRT invoice');
      setConfirm({ ...confirm, isLoading: false });
    }
  };

  if (invoices.length === 0) return null;

  return (
    <section className="mt-10">
      <div className="mb-3">
        <h2 className="text-base sm:text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
          <DocumentTextIcon className="w-5 h-5 text-primary" />
          NRT Invoices
          <span className="bg-primary text-white text-xs px-2 py-0.5 rounded-full">
            {invoices.length}
          </span>
        </h2>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
          Submitted by employees — review, edit, or move to the tray
        </p>
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden shadow-sm">
        <div className="hidden lg:grid grid-cols-[105px_130px_minmax(0,1fr)_minmax(0,1.15fr)_105px_minmax(0,1.1fr)_120px_250px] gap-3 bg-gray-50 dark:bg-gray-900/40 border-b border-gray-200 dark:border-gray-700 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
          <span>Date</span>
          <span>Submitted By</span>
          <span>Client</span>
          <span>Nature of Work</span>
          <span>Amount</span>
          <span>Remark</span>
          <span>Submitted Date</span>
          <span className="text-right">Actions</span>
        </div>

        {invoices.map((invoice) => (
          <div
            key={invoice.id}
            className="grid grid-cols-1 lg:grid-cols-[105px_130px_minmax(0,1fr)_minmax(0,1.15fr)_105px_minmax(0,1.1fr)_120px_250px] gap-3 px-4 py-4 border-b border-gray-100 dark:border-gray-700 last:border-b-0 lg:items-center"
          >
            <Cell label="Date">
              <span className="font-medium text-gray-900 dark:text-white">
                {formatDate(invoice.date)}
              </span>
            </Cell>
            <Cell label="Submitted By">
              <span className="text-gray-900 dark:text-white break-words">
                {invoice.submittedByName || '—'}
              </span>
            </Cell>
            <Cell label="Client">
              <span className="text-gray-900 dark:text-white break-words">{invoice.client}</span>
            </Cell>
            <Cell label="Nature of Work">
              <span className="text-gray-900 dark:text-white font-medium break-words">
                {invoice.natureOfWork}
              </span>
            </Cell>
            <Cell label="Amount">
              <span className="font-semibold text-gray-900 dark:text-white">
                {formatCurrency(invoice.amount)}
              </span>
            </Cell>
            <Cell label="Remark">
              <span className="text-gray-600 dark:text-gray-300 break-words">
                {invoice.remark || '—'}
              </span>
            </Cell>
            <Cell label="Submitted Date">
              <span className="text-gray-900 dark:text-white">
                {formatDate(invoice.createdAt?.slice(0, 10) || invoice.date)}
              </span>
            </Cell>

            <div className="flex flex-wrap lg:justify-end gap-1.5 pt-1 lg:pt-0">
              <Button
                variant="outline"
                size="sm"
                onClick={() => openEdit(invoice)}
                className="flex items-center gap-1 text-xs"
              >
                <PencilIcon className="w-3.5 h-3.5" />
                Edit
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setConfirm({ type: 'tray', invoice, isLoading: false })}
                className="flex items-center gap-1 text-xs text-amber-600 hover:text-amber-700 border-amber-200 hover:border-amber-300 dark:text-amber-400"
              >
                <InboxArrowDownIcon className="w-3.5 h-3.5" />
                Move to Tray
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setConfirm({ type: 'delete', invoice, isLoading: false })}
                className="flex items-center gap-1 text-xs text-red-600 hover:text-red-700 border-red-200 hover:border-red-300 dark:text-red-400"
              >
                <TrashIcon className="w-3.5 h-3.5" />
                Delete
              </Button>
            </div>
          </div>
        ))}
      </div>

      <NrtInvoiceModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        editingInvoice={editingInvoice}
        submitterLabel={editingInvoice?.submittedByName || ''}
        onSaved={load}
      />

      <Dialog open={!!confirm} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent className="sm:max-w-md w-[95vw] sm:w-full">
          <DialogHeader>
            <DialogTitle className="text-lg">
              {confirm?.type === 'tray' ? 'Move to Pending Invoices' : 'Delete NRT Invoice'}
            </DialogTitle>
            <DialogDescription className="text-sm">
              {confirm?.type === 'tray'
                ? 'This NRT invoice will be moved to the Pending Invoices tray. You can complete or delete it there.'
                : 'Are you sure you want to delete this NRT invoice? This action cannot be undone.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button
              variant="outline"
              onClick={() => setConfirm(null)}
              disabled={confirm?.isLoading}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              variant={confirm?.type === 'delete' ? 'danger' : 'default'}
              onClick={runConfirm}
              loading={confirm?.isLoading}
              disabled={confirm?.isLoading}
              className="w-full sm:w-auto"
            >
              {confirm?.type === 'tray' ? 'Move to Tray' : 'Delete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 lg:block">
      <span className="lg:hidden text-xs font-medium uppercase tracking-wide text-gray-400 dark:text-gray-500 shrink-0 pt-0.5">
        {label}
      </span>
      <span className="text-sm text-right lg:text-left min-w-0">{children}</span>
    </div>
  );
}
