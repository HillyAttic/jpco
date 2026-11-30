import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge, Button, Card, Row, Screen, T } from '@/components/ui';
import { useSession } from '@/contexts/auth';
import { colors } from '@/lib/theme';

export default function Profile() {
  const { session, signOut } = useSession();
  const [busy, setBusy] = useState(false);

  const name = session?.profile?.displayName || session?.user.displayName || 'User';
  const initials = name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const details = [
    ['Email', session?.user.email ?? '—'],
    ['Role', session?.role ?? '—'],
    ['Department', session?.profile?.department || '—'],
  ];

  return (
    <Screen>
      <T variant="title">Profile</T>

      <Card>
        <Row>
          <View style={styles.avatar}>
            <T style={styles.initials}>{initials}</T>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <T variant="h2">{name}</T>
            <T variant="muted">{session?.user.email}</T>
          </View>
          <Badge label={session?.role ?? 'employee'} tone="brand" />
        </Row>
      </Card>

      <Card>
        {details.map(([label, value], i) => (
          <Row key={label} style={[styles.detailRow, i > 0 ? styles.border : undefined]}>
            <T variant="label" style={{ width: 110 }}>
              {label}
            </T>
            <T style={{ flex: 1 }}>{value}</T>
          </Row>
        ))}
      </Card>

      <Button
        title="Sign out"
        variant="danger"
        loading={busy}
        onPress={async () => {
          setBusy(true);
          await signOut();
        }}
      />
      <T variant="muted" style={{ textAlign: 'center', fontSize: 12 }}>
        JPCO Panel mobile · v1.0.0
      </T>
    </Screen>
  );
}

const styles = StyleSheet.create({
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { color: '#fff', fontWeight: '700', fontSize: 20 },
  detailRow: { paddingVertical: 10 },
  border: { borderTopWidth: 1, borderTopColor: colors.border },
});
