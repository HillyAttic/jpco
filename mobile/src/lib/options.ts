import type { FormOption } from './access';
import { api } from './api';

export async function loadEmployeeOptions(): Promise<FormOption[]> {
  const res = await api.get<{ data: any[] }>('/api/employees');
  return (res?.data ?? []).map((employee) => ({
    label: employee.name || employee.email || 'Employee',
    value: employee.id ?? employee.employeeId,
    meta: {
      name: employee.name || '',
      email: employee.email || '',
      designation: employee.designation || '',
      department: employee.department || '',
    },
  }));
}

export const OPTION_LOADERS: Record<string, () => Promise<FormOption[]>> = {
  employees: loadEmployeeOptions,
  users: async () => {
    const res = await api.get<any[]>('/api/admin/users');
    return (res ?? []).map((user) => ({
      label: user.displayName || user.name || user.email || 'User',
      value: user.uid ?? user.id,
      meta: { name: user.displayName || user.name || '', email: user.email || '' },
    }));
  },
  clients: async () => {
    const res = await api.get<{ data: any[] }>('/api/clients');
    return (res?.data ?? []).map((client) => ({
      label: client.clientName || client.businessName || 'Client',
      value: client.id,
    }));
  },
  categories: async () => {
    const res = await api.get<any[]>('/api/categories');
    return (res ?? []).map((category) => ({ label: category.name || 'Category', value: category.id }));
  },
  teams: async () => {
    const res = await api.get<{ data: any[] }>('/api/teams');
    return (res?.data ?? []).map((team) => ({ label: team.name || 'Team', value: team.id }));
  },
};
