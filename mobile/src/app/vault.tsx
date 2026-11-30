import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Badge, Card, Empty, Loader, Row, Screen, T } from '@/components/ui';
import { api } from '@/lib/api';
import { colors } from '@/lib/theme';
import type { Credential } from '@/lib/types';

const CATEGORIES = ['all', 'gst', 'income-tax', 'mca'] as const;
type Category = (typeof CATEGORIES)[number];

const LABELS: Record<Category, string> = {
  all: 'All',
  gst: 'GST',
  'income-tax': 'Income Tax',
  mca: 'MCA',
};

export default function Vault() {
  const [items, setItems] = useState<Credential[]>([]);
  const [category, setCategory] = useState<Category>('all');
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<{ data: Credential[] }>('/api/password-manager/vault')
      .then((res) => setItems(res.data ?? []))
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load vault'))
      .finally(() => setLoading(false));
  }, []);

  const visible = useMemo(
    () => (category === 'all' ? items : items.filter((i) => i.category === category)),
    [items, category]
  );

  const toggle = async (item: Credential) => {
    if (revealed[item.id]) {
      setRevealed((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      return;
    }
    try {
      const res = await api.get<{ password: string }>(
        `/api/password-manager/vault/${item.id}/reveal`
      );
      setRevealed((prev) => ({ ...prev, [item.id]: res.password }));
      setTimeout(() => {
        setRevealed((prev) => {
          const next = { ...prev };
          delete next[item.id];
          return next;
        });
      }, 30_000);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not reveal password');
    }
  };

  const copy = async (password: string) => {
    await Clipboard.setStringAsync(password);
  };

  return (
    <Screen>
      <Row style={styles.chips}>
        {CATEGORIES.map((c) => (
          <Pressable
            key={c}
            onPress={() => setCategory(c)}
            style={[styles.chip, category === c && styles.chipActive]}>
            <T
              style={{
                fontSize: 13,
                fontWeight: '600',
                color: category === c ? colors.brand : colors.muted,
              }}>
              {LABELS[c]}
            </T>
          </Pressable>
        ))}
      </Row>

      {error ? <T style={{ color: colors.danger }}>{error}</T> : null}
      {loading ? <Loader /> : null}
      {!loading && visible.length === 0 ? <Empty message="No credentials shared with you." /> : null}

      {visible.map((item) => (
        <Card key={item.id} style={{ paddingVertical: 12 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T style={{ fontWeight: '600', flex: 1 }}>{item.clientName}</T>
            <Badge label={LABELS[item.category]} tone="brand" />
          </Row>
          <T variant="muted" style={{ fontSize: 13 }}>
            {item.username}
            {item.gstNumber ? ` · ${item.gstNumber}` : ''}
            {item.panNumber ? ` · ${item.panNumber}` : ''}
            {item.membershipDin ? ` · DIN ${item.membershipDin}` : ''}
          </T>
          <Row>
            <Pressable onPress={() => void toggle(item)} style={styles.action} hitSlop={8}>
              <Ionicons
                name={revealed[item.id] ? 'eye-off-outline' : 'eye-outline'}
                size={18}
                color={colors.brand}
              />
              <T style={{ color: colors.brand, fontSize: 13, fontWeight: '600' }}>
                {revealed[item.id] ? 'Hide' : 'Reveal'}
              </T>
            </Pressable>
            {revealed[item.id] ? (
              <>
                <T style={styles.password}>{revealed[item.id]}</T>
                <Pressable onPress={() => void copy(revealed[item.id])} hitSlop={8}>
                  <Ionicons name="copy-outline" size={18} color={colors.muted} />
                </Pressable>
              </>
            ) : null}
          </Row>
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexWrap: 'wrap' },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#fff',
  },
  chipActive: { backgroundColor: colors.brandSoft, borderColor: colors.brandSoft },
  action: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  password: {
    fontFamily: 'monospace',
    backgroundColor: '#f3f4f6',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    flex: 1,
  },
});
