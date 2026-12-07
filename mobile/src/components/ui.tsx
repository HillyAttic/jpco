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
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { SidebarButton } from '@/components/sidebar';
import { colors, fonts, shadow } from '@/lib/theme';

export function Screen({
  children,
  header,
  refresh,
  contentStyle,
}: {
  children: ReactNode;
  header?: ReactNode;
  refresh?: { refreshing: boolean; onRefresh: () => void };
  contentStyle?: StyleProp<ViewStyle>;
}) {
  const insets = useSafeAreaInsets();
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {header}
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 40 + insets.bottom },
          contentStyle,
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          refresh ? (
            <RefreshControl
              refreshing={refresh.refreshing}
              onRefresh={refresh.onRefresh}
              tintColor={colors.brand}
            />
          ) : undefined
        }>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function ScreenHeader({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  return (
    <View style={styles.header}>
      <SidebarButton />
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="title">{title}</T>
        {subtitle ? <T variant="muted">{subtitle}</T> : null}
      </View>
      {right}
    </View>
  );
}

export function SectionHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <View style={styles.sectionHeader}>
      <T variant="h2">{title}</T>
      {action}
    </View>
  );
}

export function T({
  variant = 'body',
  style,
  ...rest
}: TextProps & { variant?: 'title' | 'h2' | 'body' | 'muted' | 'label' | 'hero' }) {
  return <Text {...rest} style={[styles[`text_${variant}`], style]} />;
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.divider, style]} />;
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
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'onBrand';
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
        pressed && { transform: [{ scale: 0.98 }], opacity: 0.9 },
        blocked && { opacity: 0.5 },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator
          color={variant === 'primary' || variant === 'danger' ? '#fff' : colors.brand}
        />
      ) : (
        <Text style={[styles.btnText, styles[`btnText_${variant}`]]}>{title}</Text>
      )}
    </Pressable>
  );
}

export function Input({ label, style, ...rest }: TextInputProps & { label?: string }) {
  return (
    <View style={{ gap: 6 }}>
      {label ? <T variant="label">{label}</T> : null}
      <TextInput placeholderTextColor={colors.faint} style={[styles.input, style]} {...rest} />
    </View>
  );
}

export function Badge({
  label,
  tone = 'muted',
}: {
  label: string;
  tone?: 'muted' | 'brand' | 'success' | 'warning' | 'danger' | 'onBrand';
}) {
  const bg = {
    muted: '#F3F4F6',
    brand: colors.brandSoft,
    success: colors.successSoft,
    warning: colors.warningSoft,
    danger: colors.dangerSoft,
    onBrand: 'rgba(255,255,255,0.18)',
  }[tone];
  const fg = {
    muted: colors.muted,
    brand: colors.brand,
    success: colors.success,
    warning: colors.warning,
    danger: colors.danger,
    onBrand: '#FFFFFF',
  }[tone];
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={{ color: fg, fontSize: 11, fontFamily: fonts.medium }}>{label}</Text>
    </View>
  );
}

export function StatCard({
  title,
  value,
  icon,
  tint = colors.brandSoft,
  iconColor = colors.brand,
  style,
}: {
  title: string;
  value: string | number;
  icon: ReactNode;
  tint?: string;
  iconColor?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Card style={[styles.stat, style]}>
      <View style={[styles.iconTile, { backgroundColor: tint }]}>
        <View style={{ transform: [{ scale: 0.95 }] }}>{icon}</View>
      </View>
      <T style={[styles.statValue, { color: iconColor }]} numberOfLines={1}>
        {value}
      </T>
      <T variant="label" style={styles.statTitle} numberOfLines={1}>
        {title}
      </T>
    </Card>
  );
}

export function Segmented({
  options,
  value,
  onChange,
}: {
  options: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <View style={styles.segmentTrack}>
      {options.map((option) => {
        const active = option === value;
        return (
          <Pressable
            key={option}
            onPress={() => onChange(option)}
            style={[styles.segment, active && styles.segmentActive]}>
            <Text
              style={[
                styles.segmentText,
                { color: active ? colors.text : colors.muted, fontFamily: active ? fonts.medium : fonts.regular },
              ]}>
              {option}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Empty({ message, icon }: { message: string; icon?: ReactNode }) {
  return (
    <View style={styles.empty}>
      {icon}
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
  content: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 40, gap: 16 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  text_title: { fontSize: 26, fontFamily: fonts.bold, color: colors.text, letterSpacing: -0.6 },
  text_h2: { fontSize: 16, fontFamily: fonts.bold, color: colors.text, letterSpacing: -0.2 },
  text_body: { fontSize: 15, fontFamily: fonts.regular, color: colors.text2, lineHeight: 21 },
  text_muted: { fontSize: 13, fontFamily: fonts.regular, color: colors.muted, lineHeight: 19 },
  text_label: { fontSize: 11.5, fontFamily: fonts.medium, color: colors.muted, letterSpacing: 0.2 },
  text_hero: { fontSize: 30, fontFamily: fonts.bold, color: '#fff', letterSpacing: -0.8 },
  btn: {
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  btn_primary: { backgroundColor: colors.brand },
  btn_secondary: { backgroundColor: colors.brandSoft },
  btn_danger: { backgroundColor: colors.danger },
  btn_ghost: { backgroundColor: 'transparent' },
  btn_onBrand: { backgroundColor: '#FFFFFF' },
  btnText: { fontSize: 15, fontFamily: fonts.medium },
  btnText_primary: { color: '#fff' },
  btnText_secondary: { color: colors.brand },
  btnText_danger: { color: '#fff' },
  btnText_ghost: { color: colors.muted },
  btnText_onBrand: { color: colors.brand },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: '#fff',
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
    fontFamily: fonts.regular,
    color: colors.text,
  },
  badge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, alignSelf: 'flex-start' },
  stat: { flex: 1, gap: 8, padding: 14, borderRadius: 14 },
  statTitle: { flex: 1 },
  statValue: { fontSize: 22, fontFamily: fonts.bold, letterSpacing: -0.4 },
  iconTile: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentTrack: {
    flexDirection: 'row',
    backgroundColor: '#EEF0F4',
    borderRadius: 12,
    padding: 3,
    gap: 2,
  },
  segment: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 9,
  },
  segmentActive: {
    backgroundColor: '#fff',
    shadowColor: '#101828',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  segmentText: { fontSize: 13 },
  empty: { paddingVertical: 44, alignItems: 'center', gap: 8 },
});
