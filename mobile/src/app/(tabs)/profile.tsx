import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import { AlertsButton } from '@/components/alerts-button';
import { Badge, Button, Card, Input, Row, Screen, ScreenHeader, T } from '@/components/ui';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSession } from '@/contexts/auth';
import { API_URL, api } from '@/lib/api';
import { colors, fonts, shadow } from '@/lib/theme';

interface Draft {
  displayName: string;
  department: string;
  phoneNumber: string;
  pan: string;
}

export default function Profile() {
  const insets = useSafeAreaInsets();
  const { session, signOut, reloadProfile } = useSession();
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const photoURL = session?.profile?.photoURL;

  const name = session?.profile?.displayName || session?.user.displayName || 'User';
  const initials = name
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const pan = session?.profile?.pan;

  const details: { label: string; value: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { label: 'Email', value: session?.user.email ?? '—', icon: 'mail-outline' },
    { label: 'Role', value: session?.role ?? '—', icon: 'shield-checkmark-outline' },
    { label: 'Department', value: session?.profile?.department || '—', icon: 'business-outline' },
    { label: 'Phone', value: session?.profile?.phoneNumber || '—', icon: 'call-outline' },
    ...(pan ? [{ label: 'PAN', value: pan, icon: 'card-outline' as const }] : []),
  ];

  const openEdit = () => {
    setDraft({
      displayName: session?.profile?.displayName || session?.user.displayName || '',
      department: session?.profile?.department ?? '',
      phoneNumber: session?.profile?.phoneNumber ?? '',
      pan: session?.profile?.pan ?? '',
    });
    setError(null);
  };

  const patch = (values: Partial<Draft>) =>
    setDraft((prev) => (prev ? { ...prev, ...values } : prev));

  const pickPhoto = async () => {
    if (!session) return;
    // Loaded on demand: the native module only exists in a build that includes it
    // (Expo Go or a dev client rebuilt after adding expo-image-picker).
    let ImagePicker: typeof import('expo-image-picker');
    try {
      ImagePicker = await import('expo-image-picker');
    } catch {
      setError('Photo upload needs the updated app build. Reinstall the app and try again.');
      return;
    }
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
      });
      if (result.canceled || !result.assets?.[0]) return;

      const asset = result.assets[0];
      const ext = (asset.mimeType?.split('/')[1] || asset.fileName?.split('.').pop() || 'jpg')
        .toLowerCase()
        .replace('jpeg', 'jpg');
      const form = new FormData();
      form.append('photo', {
        uri: asset.uri,
        name: asset.fileName || `photo.${ext}`,
        type: asset.mimeType || `image/${ext === 'jpg' ? 'jpeg' : ext}`,
      } as any);

      setUploading(true);
      setError(null);
      const token = await session.user.getIdToken();
      const res = await fetch(`${API_URL}/api/auth/profile`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      const text = await res.text();
      let data: any = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = null;
      }
      if (!res.ok) throw new Error(data?.error || `Upload failed (${res.status})`);
      await reloadProfile();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not upload photo');
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    if (!draft) return;
    if (!draft.displayName.trim()) return setError('Display name is required.');
    if (draft.pan.trim() && !/^[A-Z]{5}[0-9]{4}[A-Z]$/i.test(draft.pan.trim())) {
      return setError('PAN must look like ABCDE1234F.');
    }

    setSaving(true);
    setError(null);
    try {
      await api.put('/api/auth/profile', {
        displayName: draft.displayName.trim(),
        department: draft.department.trim(),
        phoneNumber: draft.phoneNumber.trim(),
        ...(draft.pan.trim() ? { pan: draft.pan.trim() } : {}),
      });
      await reloadProfile();
      setDraft(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update profile');
    } finally {
      setSaving(false);
    }
  };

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
          {photoURL ? (
            <Image
              source={{ uri: photoURL }}
              style={styles.avatarImage}
              contentFit="cover"
              transition={150}
            />
          ) : (
            <T style={styles.initials}>{initials}</T>
          )}
        </View>
        <T style={styles.name}>{name}</T>
        <T variant="muted">{session?.user.email}</T>
        <View style={{ width: '100%', alignItems: 'center', gap: 12 }}>
          <View>
            <Badge label={session?.role ?? 'employee'} tone="brand" />
          </View>
          <Pressable
            accessibilityLabel="Edit profile"
            onPress={openEdit}
            style={({ pressed }) => [styles.editButton, pressed && { opacity: 0.6 }]}>
            <Ionicons name="create-outline" size={15} color={colors.brand} />
            <T style={styles.editText}>Edit profile</T>
          </Pressable>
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

      <Modal
        visible={draft !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setDraft(null)}>
        <KeyboardAvoidingView
          style={styles.modal}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={styles.backdrop} onPress={() => setDraft(null)} />
          <View style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}>
            <View style={styles.grabber} />
            <Row style={styles.sheetHeader}>
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="h2">Edit profile</T>
                <T variant="muted">{session?.user.email}</T>
              </View>
              <Pressable
                accessibilityLabel="Close"
                hitSlop={10}
                onPress={() => setDraft(null)}>
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </Row>

            <ScrollView
              style={{ maxHeight: 430 }}
              contentContainerStyle={{ gap: 12, paddingBottom: 8 }}
              keyboardShouldPersistTaps="handled">
              <View style={styles.photoBlock}>
                <Pressable
                  accessibilityLabel="Change profile photo"
                  onPress={() => void pickPhoto()}>
                  <View style={styles.avatar}>
                    {photoURL ? (
                      <Image
                        source={{ uri: photoURL }}
                        style={styles.avatarImage}
                        contentFit="cover"
                        transition={150}
                      />
                    ) : (
                      <T style={styles.initials}>{initials}</T>
                    )}
                    <View style={styles.cameraBadge}>
                      <Ionicons name="camera" size={13} color="#fff" />
                    </View>
                  </View>
                </Pressable>
                <Button
                  title={uploading ? 'Uploading…' : photoURL ? 'Change photo' : 'Upload photo'}
                  variant="secondary"
                  onPress={() => void pickPhoto()}
                  loading={uploading}
                  disabled={uploading}
                  style={{ alignSelf: 'stretch' }}
                />
              </View>

              <Input
                label="Display name"
                value={draft?.displayName ?? ''}
                onChangeText={(displayName) => patch({ displayName })}
                placeholder="Your name"
              />
              <Input
                label="Department"
                value={draft?.department ?? ''}
                onChangeText={(department) => patch({ department })}
                placeholder="e.g. Compliance"
              />
              <Input
                label="Phone number"
                value={draft?.phoneNumber ?? ''}
                onChangeText={(phoneNumber) => patch({ phoneNumber })}
                placeholder="+91 98765 43210"
                keyboardType="phone-pad"
              />
              <Input
                label="PAN"
                value={draft?.pan ?? ''}
                onChangeText={(pan) => patch({ pan })}
                placeholder="ABCDE1234F"
                autoCapitalize="characters"
                autoCorrect={false}
              />

              {error ? (
                <T variant="muted" style={{ color: colors.danger }}>
                  {error}
                </T>
              ) : null}

              <Row style={{ gap: 10 }}>
                <Button
                  title="Cancel"
                  variant="secondary"
                  onPress={() => setDraft(null)}
                  style={{ flex: 1 }}
                />
                <Button
                  title="Save"
                  onPress={() => void save()}
                  loading={saving}
                  disabled={saving}
                  style={{ flex: 1 }}
                />
              </Row>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
    overflow: 'hidden',
  },
  avatarImage: { width: '100%', height: '100%' },
  photoBlock: { alignItems: 'center', gap: 10, paddingBottom: 4 },
  cameraBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.brand,
    borderWidth: 2,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { color: '#fff', fontFamily: fonts.bold, fontSize: 24 },
  name: { fontSize: 19, fontFamily: fonts.bold, color: colors.text, letterSpacing: -0.3 },
  editButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.brandSoft,
  },
  editText: { color: colors.brand, fontFamily: fonts.medium, fontSize: 13 },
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
  modal: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { flex: 1, backgroundColor: 'rgba(16, 24, 40, 0.45)' },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 20,
    gap: 10,
    maxHeight: '88%',
    ...shadow,
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
  },
  sheetHeader: { alignItems: 'center', gap: 8, paddingBottom: 2 },
});
