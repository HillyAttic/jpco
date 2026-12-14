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
import { authenticatedFetch } from '@/lib/api-client';
import { nrtInvoiceService } from '@/services/nrt-invoice.service';

interface UserInfo {
  uid: string;
  displayName?: string;
  name?: string;
  email: string;
  role?: string;
}

interface NrtAccessModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/** Admin dialog on Pending Invoices: choose who can see/use the NRT Invoices tab. */
export function NrtAccessModal({ isOpen, onClose }: NrtAccessModalProps) {
  const [users, setUsers] = useState<UserInfo[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [usersRes, access] = await Promise.all([
        authenticatedFetch('/api/admin/users'),
        nrtInvoiceService.getAccess(),
      ]);
      if (usersRes.ok) {
        const all = await usersRes.json();
        setUsers(
          all
            .filter((u: any) => u.role !== 'admin')
            .map((u: any) => ({
              uid: u.uid,
              displayName: u.displayName || u.name,
              email: u.email,
              role: u.role,
            }))
        );
      }
      setSelected(access.allowedUserIds);
    } catch {
      toast.error('Failed to load NRT access');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) load();
  }, [isOpen, load]);

  const toggle = (uid: string) => {
    setSelected((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const save = async () => {
    setSaving(true);
    try {
      await nrtInvoiceService.setAccess(selected);
      toast.success('NRT invoice access updated');
      onClose();
    } catch {
      toast.error('Failed to update NRT invoice access');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg w-[95vw] sm:w-full max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-lg">NRT Invoice Access</DialogTitle>
          <DialogDescription className="text-sm">
            Choose which employees can see the NRT Invoices tab and add invoices.
          </DialogDescription>
        </DialogHeader>

        <div className="py-2">
          {loading ? (
            <div className="flex items-center justify-center py-10">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
            </div>
          ) : users.length === 0 ? (
            <p className="text-sm text-gray-500 dark:text-gray-400 py-6 text-center">
              No employees found.
            </p>
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-700">
              {users.map((user) => (
                <li key={user.uid}>
                  <label className="flex items-center gap-3 py-3 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800 rounded px-2">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                      checked={selected.includes(user.uid)}
                      onChange={() => toggle(user.uid)}
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-gray-900 dark:text-white truncate">
                        {user.displayName || user.email}
                      </span>
                      <span className="block text-xs text-gray-500 dark:text-gray-400 truncate">
                        {user.email} · {user.role || 'employee'}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button onClick={save} loading={saving} disabled={saving || loading} className="w-full sm:w-auto">
            Save Access
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
