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
  PlusCircleIcon,
  PencilIcon,
  TrashIcon,
  DocumentTextIcon,
  LockClosedIcon,
} from '@heroicons/react/24/outline';
import {
  nrtInvoiceService,
  type NrtInvoice,
} from '@/services/nrt-invoice.service';
import { NrtInvoiceModal } from '@/components/admin/NrtInvoiceModal';
import { useEnhancedAuth } from '@/contexts/enhanced-auth.context';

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

const ROW_GRID =
  'lg:grid lg:grid-cols-[105px_135px_minmax(0,1.15fr)_minmax(0,1fr)_115px_minmax(0,1.2fr)_250px] lg:items-center';

export default function NrtInvoicesPage() {
  const { user, userProfile, isAdmin } = useEnhancedAuth();
  const [hasAccess, setHasAccess] = useState<boolean | null>(null);
  const [invoices, setInvoices] = useState<NrtInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<NrtInvoice | null>(null);
  const [confirm, setConfirm] = useState<{
    invoice: NrtInvoice;
    isLoading: boolean;
  } | null>(null);

  const fetchInvoices = useCallback(async () => {
    setLoading(true);
    try {
      setInvoices(await nrtInvoiceService.list());
    } catch {
      toast.error('Failed to load NRT invoices');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const access = await nrtInvoiceService.getAccess();
      if (cancelled) return;
      setHasAccess(access.hasAccess);
      if (access.hasAccess) {
        await fetchInvoices();
      } else {
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchInvoices]);

  const openCreate = () => {
    setEditingInvoice(null);
    setIsModalOpen(true);
  };

  const openEdit = (invoice: NrtInvoice) => {
    setEditingInvoice(invoice);
    setIsModalOpen(true);
  };

  const runConfirm = async () => {
    if (!confirm?.invoice.id) return;
    setConfirm({ ...confirm, isLoading: true });
    try {
      await nrtInvoiceService.remove(confirm.invoice.id);
      toast.success('NRT invoice deleted');
      setConfirm(null);
      await fetchInvoices();
    } catch {
      toast.error('Failed to delete NRT invoice');
      setConfirm({ ...confirm, isLoading: false });
    }
  };

  const canModify = (invoice: NrtInvoice) =>
    isAdmin || (!!user?.uid && invoice.submittedBy === user.uid);

  const submitterLabel =
    editingInvoice?.submittedByName ||
    userProfile?.displayName ||
    user?.displayName ||
    user?.email ||
    'You';

  if (hasAccess === false) {
    return (
      <div className="p-4 sm:p-6">
        <div className="text-center py-20">
          <LockClosedIcon className="w-14 h-14 mx-auto text-gray-300 dark:text-gray-600 mb-4" />
          <h1 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
            NRT Invoices
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 max-w-md mx-auto">
            You don&apos;t have access to NRT Invoices. Ask an admin to grant access from the
            Pending Invoices page.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">
            NRT Invoices
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Non-recurring task invoices
          </p>
        </div>
        <Button onClick={openCreate} className="flex items-center justify-center gap-2 w-full sm:w-auto">
          <PlusCircleIcon className="w-5 h-5" />
          New Invoice
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary" />
        </div>
      ) : invoices.length === 0 ? (
        <div className="text-center py-16">
          <DocumentTextIcon className="w-14 h-14 mx-auto text-gray-300 dark:text-gray-600 mb-4" />
          <h3 className="text-base font-medium text-gray-900 dark:text-white mb-1">
            No NRT invoices
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Create a new invoice to get started
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden shadow-sm">
          {/* Column headers (desktop) */}
          <div
            className={`hidden lg:grid bg-gray-50 dark:bg-gray-900/40 border-b border-gray-200 dark:border-gray-700 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 gap-3 ${ROW_GRID}`}
          >
            <span>Date</span>
            <span>Submitted By</span>
            <span>Nature of Work</span>
            <span>Client</span>
            <span>Amount</span>
            <span>Remark</span>
            <span className="text-right">Actions</span>
          </div>

          {invoices.map((invoice) => (
            <div
              key={invoice.id}
              className={`px-4 py-4 gap-3 border-b border-gray-100 dark:border-gray-700 last:border-b-0 ${ROW_GRID}`}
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
              <Cell label="Nature of Work">
                <span className="text-gray-900 dark:text-white font-medium break-words">
                  {invoice.natureOfWork}
                </span>
              </Cell>
              <Cell label="Client">
                <span className="text-gray-900 dark:text-white break-words">{invoice.client}</span>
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

              <div className="flex flex-wrap lg:justify-end gap-1.5 pt-1 lg:pt-0">
                {canModify(invoice) && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openEdit(invoice)}
                    className="flex items-center gap-1 text-xs"
                  >
                    <PencilIcon className="w-3.5 h-3.5" />
                    Edit
                  </Button>
                )}
                {canModify(invoice) && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirm({ invoice, isLoading: false })}
                    className="flex items-center gap-1 text-xs text-red-600 hover:text-red-700 border-red-200 hover:border-red-300 dark:text-red-400"
                  >
                    <TrashIcon className="w-3.5 h-3.5" />
                    Delete
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit modal */}
      <NrtInvoiceModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        editingInvoice={editingInvoice}
        submitterLabel={submitterLabel}
        onSaved={fetchInvoices}
      />

      {/* Delete confirm */}
      <Dialog open={!!confirm} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent className="sm:max-w-md w-[95vw] sm:w-full">
          <DialogHeader>
            <DialogTitle className="text-lg">Delete NRT Invoice</DialogTitle>
            <DialogDescription className="text-sm">
              Are you sure you want to delete this NRT invoice? This action cannot be undone.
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
              variant="danger"
              onClick={runConfirm}
              loading={confirm?.isLoading}
              disabled={confirm?.isLoading}
              className="w-full sm:w-auto"
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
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
