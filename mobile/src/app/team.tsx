import { useEffect, useState } from 'react';

import { Badge, Card, Empty, Loader, Row, Screen, T } from '@/components/ui';
import { useAccess } from '@/hooks/use-access';
import { api } from '@/lib/api';
import { colors } from '@/lib/theme';
import type { Employee } from '@/lib/types';

export default function Team() {
  const { can } = useAccess();
  const allowed = can('employees');
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!allowed) {
      setLoading(false);
      return;
    }
    api
      .get<{ data: Employee[] }>('/api/employees')
      .then((res) => setEmployees(res.data ?? []))
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load team'))
      .finally(() => setLoading(false));
  }, [allowed]);

  if (!allowed) {
    return (
      <Screen>
        <Empty message="Only managers and admins can view employees." />
      </Screen>
    );
  }

  return (
    <Screen>
      {error ? <T style={{ color: colors.danger }}>{error}</T> : null}
      {loading ? <Loader /> : null}
      {!loading && employees.length === 0 ? <Empty message="No employees found." /> : null}

      {employees.map((employee) => (
        <Card key={employee.employeeId} style={{ paddingVertical: 12 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T style={{ fontWeight: '600' }}>{employee.name || employee.email}</T>
            <Badge
              label={employee.status}
              tone={employee.status === 'active' ? 'success' : 'muted'}
            />
          </Row>
          <T variant="muted" style={{ fontSize: 13 }}>
            {[employee.designation, employee.department].filter(Boolean).join(' · ') ||
              employee.role}
          </T>
          <T variant="muted" style={{ fontSize: 13 }}>
            {[employee.email, employee.phone].filter(Boolean).join(' · ')}
          </T>
        </Card>
      ))}
    </Screen>
  );
}
