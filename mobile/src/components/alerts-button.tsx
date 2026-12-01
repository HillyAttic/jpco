import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { colors } from '@/lib/theme';

export function AlertsButton() {
  const router = useRouter();
  return (
    <Pressable
      accessibilityLabel="Alerts"
      hitSlop={10}
      onPress={() => router.push('/notifications')}
      style={({ pressed }) => [styles.button, pressed && { opacity: 0.6 }]}>
      <Ionicons name="notifications-outline" size={22} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { paddingHorizontal: 8, paddingVertical: 4 },
});
