import { authenticatedFetch } from '@/lib/api-client';

export interface NrtInvoice {
  id?: string;
  date: string; // YYYY-MM-DD
  natureOfWork: string;
  client: string;
  amount?: number | null;
  remark?: string | null;
  submittedBy?: string;
  submittedByName?: string;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export type NrtInvoiceInput = Pick<
  NrtInvoice,
  'date' | 'natureOfWork' | 'client' | 'amount' | 'remark'
>;

export interface NrtAccessState {
  hasAccess: boolean;
  allowedUserIds: string[];
}

export const nrtInvoiceService = {
  async getAccess(): Promise<NrtAccessState> {
    const res = await authenticatedFetch('/api/nrt-invoices/access');
    if (!res.ok) return { hasAccess: false, allowedUserIds: [] };
    return res.json();
  },

  async setAccess(allowedUserIds: string[]): Promise<void> {
    const res = await authenticatedFetch('/api/nrt-invoices/access', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ allowedUserIds }),
    });
    if (!res.ok) throw new Error('Failed to save NRT invoice access');
  },

  async list(): Promise<NrtInvoice[]> {
    const res = await authenticatedFetch('/api/nrt-invoices');
    if (!res.ok) throw new Error('Failed to fetch NRT invoices');
    return res.json();
  },

  async create(invoice: NrtInvoiceInput): Promise<NrtInvoice> {
    const res = await authenticatedFetch('/api/nrt-invoices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(invoice),
    });
    if (!res.ok) throw new Error('Failed to create NRT invoice');
    return res.json();
  },

  async update(id: string, invoice: Partial<NrtInvoiceInput>): Promise<void> {
    const res = await authenticatedFetch(`/api/nrt-invoices/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(invoice),
    });
    if (!res.ok) throw new Error('Failed to update NRT invoice');
  },

  async remove(id: string): Promise<void> {
    const res = await authenticatedFetch(`/api/nrt-invoices/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Failed to delete NRT invoice');
  },

  async moveToTray(id: string): Promise<void> {
    const res = await authenticatedFetch(`/api/nrt-invoices/${id}/tray`, { method: 'POST' });
    if (!res.ok) throw new Error('Failed to move NRT invoice to tray');
  },
};
