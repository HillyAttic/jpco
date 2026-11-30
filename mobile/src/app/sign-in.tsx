import { useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Input, T } from '@/components/ui';
import { useSession } from '@/contexts/auth';
import { colors } from '@/lib/theme';

export default function SignIn() {
  const { signIn } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setError(null);
    setLoading(true);
    try {
      await signIn(email, password);
    } catch (e) {
      const code = (e as { code?: string }).code;
      const message =
        code === 'auth/invalid-credential' || code === 'auth/wrong-password'
          ? 'Wrong email or password.'
          : code === 'auth/too-many-requests'
            ? 'Too many attempts. Try again in a few minutes.'
            : e instanceof Error
              ? e.message
              : 'Sign in failed';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}>
        <View style={styles.body}>
          <View style={styles.head}>
            <Image
              source={require('../../assets/images/logo.png')}
              style={styles.logo}
              accessibilityLabel="JPCO logo"
            />
            <T variant="title">Welcome back</T>
            <T variant="muted">Sign in with your panel account.</T>
          </View>

          <Card style={{ gap: 14 }}>
            <Input
              label="Email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              placeholder="you@company.com"
            />
            <Input
              label="Password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete="password"
              placeholder="••••••••"
              onSubmitEditing={submit}
            />
            {error ? <T style={{ color: colors.danger, fontSize: 14 }}>{error}</T> : null}
            <Button
              title="Sign in"
              onPress={submit}
              loading={loading}
              disabled={!email.trim() || !password}
              style={{ minHeight: 50 }}
            />
          </Card>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  body: { flex: 1, justifyContent: 'center', padding: 24, gap: 24 },
  head: { alignItems: 'center', gap: 6 },
  logo: { width: 64, height: 64, marginBottom: 10 },
});
