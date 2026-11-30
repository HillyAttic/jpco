import { useEffect, useMemo, useState } from 'react';

import { Badge, Card, Empty, Input, Loader, Row, Screen, T } from '@/components/ui';
import { api } from '@/lib/api';
import { colors } from '@/lib/theme';
import type { Client } from '@/lib/types';

export default function Clients() {
  const [clients, setClients] = useState<Client[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<{ data: Client[] }>('/api/clients?limit=1000')
      .then((res) => setClients(res.data ?? []))
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load clients'))
      .finally(() => setLoading(false));
  }, []);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter((c) =>
      [c.clientName, c.businessName, c.contact?.phone, c.contact?.email]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [clients, query]);

  return (
    <Screen>
      <Input value={query} onChangeText={setQuery} placeholder="Search clients…" />
      {error ? <T style={{ color: colors.danger }}>{error}</T> : null}
      {loading ? <Loader /> : null}
      {!loading && visible.length === 0 ? <Empty message="No clients found." /> : null}

      {visible.map((client) => (
        <Card key={client.id} style={{ paddingVertical: 12 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T style={{ fontWeight: '600', flex: 1 }}>{client.clientName}</T>
            {client.status ? (
              <Badge
                label={client.status}
                tone={client.status === 'active' ? 'success' : 'muted'}
              />
            ) : null}
          </Row>
          {client.businessName ? <T variant="muted">{client.businessName}</T> : null}
          {client.contact?.phone || client.contact?.email ? (
            <T variant="muted" style={{ fontSize: 13 }}>
              {[client.contact?.phone, client.contact?.email].filter(Boolean).join(' · ')}
            </T>
          ) : null}
          {client.address?.city ? (
            <T variant="muted" style={{ fontSize: 13 }}>
              {[client.address.line1, client.address.city, client.address.state]
                .filter(Boolean)
                .join(', ')}
            </T>
          ) : null}
        </Card>
      ))}
    </Screen>
  );
}
