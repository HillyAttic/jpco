import Ionicons from '@expo/vector-icons/Ionicons';
import { usePathname, useRouter, type Href } from 'expo-router';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Animated,
  Dimensions,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useSession } from '@/contexts/auth';
import { useAccess } from '@/hooks/use-access';
import { FEATURES, SECTION_LABELS, type FeatureSection } from '@/lib/access';
import { colors, fonts, shadow } from '@/lib/theme';

interface SidebarControl {
  open: () => void;
  close: () => void;
}

const SidebarContext = createContext<SidebarControl | null>(null);

export function SidebarProvider({ children }: { children: ReactNode }) {
  const [visible, setVisible] = useState(false);
  const control = useMemo<SidebarControl>(
    () => ({ open: () => setVisible(true), close: () => setVisible(false) }),
    []
  );

  return (
    <SidebarContext.Provider value={control}>
      {children}
      <SidebarDrawer visible={visible} onClose={control.close} />
    </SidebarContext.Provider>
  );
}

/** Hamburger inside the tabs; a back button on pushed screens without one. */
export function SidebarButton() {
  const control = useContext(SidebarContext);
  const router = useRouter();
  if (!control && !router.canGoBack()) return null;
  return (
    <Pressable
      accessibilityLabel={control ? 'Open menu' : 'Go back'}
      accessibilityRole="button"
      hitSlop={10}
      onPress={control ? control.open : () => router.back()}
      style={({ pressed }) => [styles.menuButton, pressed && { opacity: 0.6 }]}>
      <Ionicons name={control ? 'menu' : 'chevron-back'} size={20} color={colors.text} />
    </Pressable>
  );
}

const SECTIONS: FeatureSection[] = ['main', 'management', 'admin'];

// The web sidebar files these under Management; Home tiles keep them under Main.
const WEB_SECTION: Partial<Record<string, FeatureSection>> = {
  clients: 'management',
  nonRecurring: 'management',
  recurring: 'management',
};

function SidebarDrawer({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const { session, signOut } = useSession();
  const { can, role } = useAccess();
  const [width] = useState(() => Math.min(320, Dimensions.get('window').width * 0.86));
  const slide = useRef(new Animated.Value(-1)).current;

  useEffect(() => {
    if (!visible) return;
    slide.setValue(-1);
    Animated.timing(slide, {
      toValue: 0,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [visible, slide]);

  const groups = useMemo(
    () =>
      SECTIONS.map((section) => ({
        section,
        items: Object.values(FEATURES).filter(
          (feature) =>
            (WEB_SECTION[feature.key] ?? feature.section) === section && can(feature.key)
        ),
      })).filter((group) => group.items.length > 0),
    [can]
  );

  const go = (href: string) => {
    onClose();
    if (pathname !== href) router.push(href as Href);
  };

  const name =
    session?.profile?.displayName || session?.user.displayName || session?.user.email || 'Account';
  const initials = name
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const translateX = slide.interpolate({ inputRange: [-1, 0], outputRange: [-width, 0] });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Animated.View style={[styles.panel, { width, transform: [{ translateX }] }]}>
          <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1 }}>
            <View style={styles.brandRow}>
              <Image
                source={require('../../assets/images/logo.png')}
                style={styles.brandMark}
                accessibilityLabel="JPCO logo"
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.brandName}>JPCO Panel</Text>
                <Text style={styles.brandSub}>Compliance workspace</Text>
              </View>
              <Pressable accessibilityLabel="Close menu" hitSlop={10} onPress={onClose}>
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingBottom: 16 }}>
              <Pressable
                onPress={() => go('/')}
                style={({ pressed }) => [
                  styles.item,
                  pathname === '/' && styles.itemActive,
                  pressed && styles.itemPressed,
                ]}>
                {pathname === '/' ? <View style={styles.activeBar} /> : null}
                <Ionicons
                  name="home-outline"
                  size={20}
                  color={pathname === '/' ? colors.brand : colors.muted}
                />
                <Text style={[styles.itemText, pathname === '/' && styles.itemTextActive]}>
                  Dashboard
                </Text>
              </Pressable>

              {groups.map((group) => (
                <View key={group.section} style={styles.group}>
                  <Text style={styles.groupLabel}>{SECTION_LABELS[group.section]}</Text>
                  {group.items.map((feature) => {
                    const active = pathname === feature.href;
                    return (
                      <Pressable
                        key={feature.key}
                        accessibilityRole="button"
                        onPress={() => go(feature.href)}
                        style={({ pressed }) => [
                          styles.item,
                          active && styles.itemActive,
                          pressed && styles.itemPressed,
                        ]}>
                        {active ? <View style={styles.activeBar} /> : null}
                        <Ionicons
                          name={feature.icon}
                          size={20}
                          color={active ? colors.brand : colors.muted}
                        />
                        <Text style={[styles.itemText, active && styles.itemTextActive]}>
                          {feature.title}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </ScrollView>

            <View style={styles.footer}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{initials}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.footerName} numberOfLines={1}>
                  {name}
                </Text>
                <Text style={styles.footerRole}>{role}</Text>
              </View>
              <Pressable
                accessibilityLabel="Sign out"
                hitSlop={10}
                onPress={() => {
                  onClose();
                  void signOut();
                }}>
                <Ionicons name="log-out-outline" size={22} color={colors.danger} />
              </Pressable>
            </View>
          </SafeAreaView>
        </Animated.View>

        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close menu" />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  menuButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlay: { flex: 1, flexDirection: 'row', backgroundColor: 'rgba(16, 24, 40, 0.45)' },
  backdrop: { flex: 1 },
  panel: {
    backgroundColor: colors.card,
    paddingHorizontal: 12,
    borderTopRightRadius: 24,
    borderBottomRightRadius: 24,
    borderRightWidth: 1,
    borderRightColor: colors.border,
    shadowColor: '#101828',
    shadowOffset: { width: 4, height: 0 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    elevation: 16,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 16,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    marginBottom: 6,
  },
  brandMark: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandMarkText: { color: '#fff', fontFamily: fonts.bold, fontSize: 15 },
  brandName: { fontSize: 15, fontFamily: fonts.bold, color: colors.text },
  brandSub: { fontSize: 11, color: colors.faint, fontFamily: fonts.regular },
  group: { paddingTop: 12 },
  groupLabel: {
    fontSize: 10,
    fontFamily: fonts.medium,
    color: colors.faint,
    letterSpacing: 1,
    textTransform: 'uppercase',
    paddingHorizontal: 10,
    paddingBottom: 6,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 11,
    paddingLeft: 14,
    paddingRight: 10,
    borderRadius: 10,
  },
  itemActive: { backgroundColor: colors.brandSoft },
  itemPressed: { opacity: 0.6 },
  activeBar: {
    position: 'absolute',
    left: 4,
    top: 8,
    bottom: 8,
    width: 3,
    borderRadius: 2,
    backgroundColor: colors.brand,
  },
  itemText: { fontSize: 14, fontFamily: fonts.regular, color: colors.text2 },
  itemTextActive: { fontFamily: fonts.medium, color: colors.brand },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 12, fontFamily: fonts.bold, color: colors.brand },
  footerName: { fontSize: 13, fontFamily: fonts.medium, color: colors.text },
  footerRole: { fontSize: 11, color: colors.muted, textTransform: 'capitalize' },
});
