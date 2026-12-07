import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';

import { fonts } from '@/lib/theme';

// Play one opening animation per app launch; tab switches never show it again.
let played = false;

export function AnimatedSplash() {
  const [visible, setVisible] = useState(!played);

  const fade = useRef(new Animated.Value(1)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.72)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const ring = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return;
    played = true;

    Animated.parallel([
      Animated.timing(logoOpacity, {
        toValue: 1,
        duration: 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(logoScale, {
        toValue: 1,
        friction: 6,
        tension: 70,
        useNativeDriver: true,
      }),
      Animated.timing(textOpacity, {
        toValue: 1,
        duration: 420,
        delay: 240,
        useNativeDriver: true,
      }),
      Animated.timing(ring, {
        toValue: 1,
        duration: 1400,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();

    const timer = setTimeout(() => {
      Animated.timing(fade, {
        toValue: 0,
        duration: 320,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }).start(() => setVisible(false));
    }, 1400);

    return () => clearTimeout(timer);
  }, [visible, fade, logoOpacity, logoScale, textOpacity, ring]);

  if (!visible) return null;

  return (
    <Animated.View style={[styles.root, { opacity: fade }]}>
      <StatusBar style="light" />
      <View style={styles.center}>
        <Animated.View
          style={[
            styles.ring,
            {
              opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }),
              transform: [
                { scale: ring.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.9] }) },
              ],
            },
          ]}
        />
        <Animated.Image
          source={require('../../assets/images/logo-glow.png')}
          style={[styles.glow, { opacity: logoOpacity }]}
        />
        <Animated.Image
          source={require('../../assets/images/logo.png')}
          style={[styles.logo, { opacity: logoOpacity, transform: [{ scale: logoScale }] }]}
        />
        <Animated.View style={[styles.caption, { opacity: textOpacity }]}>
          <Text style={styles.name}>JPCO Panel</Text>
          <Text style={styles.sub}>Compliance workspace</Text>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#020d1a',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9999,
    elevation: 9999,
  },
  center: { alignItems: 'center', justifyContent: 'center' },
  ring: {
    position: 'absolute',
    width: 230,
    height: 230,
    borderRadius: 115,
    borderWidth: 1.5,
    borderColor: 'rgba(91, 124, 255, 0.65)',
  },
  glow: { position: 'absolute', width: 320, height: 320, opacity: 0.9 },
  logo: { width: 124, height: 124, borderRadius: 30 },
  caption: { marginTop: 22, alignItems: 'center', gap: 4 },
  name: { color: '#fff', fontSize: 22, fontFamily: fonts.bold, letterSpacing: -0.4 },
  sub: { color: 'rgba(255,255,255,0.55)', fontSize: 12, fontFamily: fonts.medium, letterSpacing: 0.3 },
});
