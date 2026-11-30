import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextProps,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '@/lib/theme';

export function Screen({
  children,
  refresh,
  contentStyle,
}: {
  children: ReactNode;
  refresh?: { refreshing: boolean; onRefresh: () => void };
  contentStyle?: StyleProp<ViewStyle>;
}) {
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={[styles.content, contentStyle]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          refresh ? (
            <RefreshControl refreshing={refresh.refreshing} onRefresh={refresh.onRefresh} />
          ) : undefined
        }>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function T({
  variant = 'body',
  style,
  ...rest
}: TextProps & { variant?: 'title' | 'h2' | 'body' | 'muted' | 'label' }) {
  return <Text {...rest} style={[styles[`text_${variant}`], style]} />;
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Row({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[styles.row, style]}>{children}</View>;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const blocked = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={blocked}
      onPress={onPress}
      style={({ pressed }) => [
        styles.btn,
        styles[`btn_${variant}`],
        pressed && { opacity: 0.75 },
        blocked && { opacity: 0.5 },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={variant === 'primary' || variant === 'danger' ? '#fff' : colors.brand} />
      ) : (
        <Text style={[styles.btnText, styles[`btnText_${variant}`]]}>{title}</Text>
      )}
    </Pressable>
  );
}

export function Input({
  label,
  style,
  ...rest
}: TextInputProps & { label?: string }) {
  return (
    <View style={{ gap: 6 }}>
      {label ? <T variant="label">{label}</T> : null}
      <TextInput
        placeholderTextColor={colors.muted}
        style={[styles.input, style]}
        {...rest}
      />
    </View>
  );
}

export function Badge({
  label,
  tone = 'muted',
}: {
  label: string;
  tone?: 'muted' | 'brand' | 'success' | 'warning' | 'danger';
}) {
  const bg = {
    muted: '#f3f4f6',
    brand: colors.brandSoft,
    success: '#ecfdf5',
    warning: '#fffbeb',
    danger: '#fef2f2',
  }[tone];
  const fg = {
    muted: colors.muted,
    brand: colors.brand,
    success: colors.success,
    warning: colors.warning,
    danger: colors.danger,
  }[tone];
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={{ color: fg, fontSize: 11, fontWeight: '600' }}>{label}</Text>
    </View>
  );
}

export function Empty({ message }: { message: string }) {
  return (
    <View style={styles.empty}>
      <T variant="muted">{message}</T>
    </View>
  );
}

export function Loader() {
  return (
    <View style={styles.empty}>
      <ActivityIndicator color={colors.brand} />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  text_title: { fontSize: 24, fontWeight: '700', color: colors.text },
  text_h2: { fontSize: 17, fontWeight: '700', color: colors.text },
  text_body: { fontSize: 15, color: colors.text },
  text_muted: { fontSize: 14, color: colors.muted },
  text_label: { fontSize: 13, fontWeight: '600', color: colors.muted },
  btn: {
    minHeight: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  btn_primary: { backgroundColor: colors.brand },
  btn_secondary: { backgroundColor: colors.brandSoft },
  btn_danger: { backgroundColor: colors.danger },
  btn_ghost: { backgroundColor: 'transparent' },
  btnText: { fontSize: 15, fontWeight: '600' },
  btnText_primary: { color: '#fff' },
  btnText_secondary: { color: colors.brand },
  btnText_danger: { color: '#fff' },
  btnText_ghost: { color: colors.muted },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: '#fff',
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: colors.text,
  },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, alignSelf: 'flex-start' },
  empty: { paddingVertical: 40, alignItems: 'center' },
});
