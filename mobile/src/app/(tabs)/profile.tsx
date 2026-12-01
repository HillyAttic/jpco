import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Badge, Card, Row, Screen, ScreenHeader, T } from '@/components/ui';
import { AlertsButton } from '@/components/alerts-button';
import { useSession } from '@/contexts/auth';
import { colors, fonts } from '@/lib/theme';

export default function Profile() {
  const { session, signOut } = useSession();
  const [busy, setBusy] = useState(false);

  const name = session?.profile?.displayName || session?.user.displayName || 'User';
  const initials = name
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const details: { label: string; value: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { label: 'Email', value: session?.user.email ?? '—', icon: 'mail-outline' },
    { label: 'Role', value: session?.role ?? '—', icon: 'shield-checkmark-outline' },
    { label: 'Department', value: session?.profile?.department || '—', icon: 'business-outline' },
  ];

  return (
    <Screen
      header={
        <ScreenHeader
          title="Profile"
          subtitle="Account and session"
          right={<AlertsButton />}
        />
      }>
      <Card style={{ alignItems: 'center', paddingVertical: 22, gap: 8 }}>
        <View style={styles.avatar}>
          <T style={styles.initials}>{initials}</T>
        </View>
        <T style={styles.name}>{name}</T>
        <T variant="muted">{session?.user.email}</T>
        <View style={{ width: '100%', alignItems: 'center' }}>
          <Badge label={session?.role ?? 'employee'} tone="brand" />
        </View>
      </Card>

      <Card style={{ paddingVertical: 2, paddingHorizontal: 0, gap: 0 }}>
        {details.map((detail, index) => (
          <Row key={detail.label} style={[styles.detailRow, index > 0 && styles.border]}>
            <View style={styles.detailIcon}>
              <Ionicons name={detail.icon} size={17} color={colors.brand} />
            </View>
            <View style={{ flex: 1 }}>
              <T variant="label">{detail.label}</T>
              <T style={styles.detailValue}>{detail.value}</T>
            </View>
          </Row>
        ))}
      </Card>

      <Card style={{ paddingVertical: 2, paddingHorizontal: 0, gap: 0 }}>
        <Pressable
          disabled={busy}
          onPress={async () => {
            setBusy(true);
            await signOut();
          }}
          style={({ pressed }) => [styles.actionRow, pressed && { backgroundColor: '#FAFBFC' }]}>
          <View style={[styles.detailIcon, { backgroundColor: colors.dangerSoft }]}>
            <Ionicons name="log-out-outline" size={18} color={colors.danger} />
          </View>
          <T style={{ flex: 1, color: colors.danger, fontFamily: fonts.medium, fontSize: 15 }}>
            {busy ? 'Signing out…' : 'Sign out'}
          </T>
          <Ionicons name="chevron-forward" size={16} color={colors.faint} />
        </Pressable>
      </Card>

      <T variant="muted" style={styles.version}>
        JPCO Panel · v1.0.0
      </T>
    </Screen>
  );
}

const styles = StyleSheet.create({
  avatar: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { color: '#fff', fontFamily: fonts.bold, fontSize: 24 },
  name: { fontSize: 19, fontFamily: fonts.bold, color: colors.text, letterSpacing: -0.3 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  border: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  detailIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailValue: { fontSize: 14.5, fontFamily: fonts.medium, color: colors.text, marginTop: 1 },
  version: { textAlign: 'center', fontSize: 11, color: colors.faint },
});
