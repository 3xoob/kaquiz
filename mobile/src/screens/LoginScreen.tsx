import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, Alert, Animated, Easing } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import { Ionicons } from '@expo/vector-icons';
import { api, setToken } from '../api/client';
import { useActionCooldown } from '../hooks/useActionCooldown';
import { theme } from '../theme';

WebBrowser.maybeCompleteAuthSession();

export function LoginScreen({ onAuth }: { onAuth: () => void }) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const enterAnim = useRef(new Animated.Value(0)).current;
  const submitCooldown = useActionCooldown(1200);
  const googleCooldown = useActionCooldown(1800);

  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    clientId: process.env.EXPO_PUBLIC_GOOGLE_EXPO_CLIENT_ID,
    androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    scopes: ['openid', 'profile', 'email'],
  });

  const isSignup = mode === 'signup';
  const actionLabel = useMemo(() => {
    if (loading) return 'Working...';
    return isSignup ? 'Create Account' : 'Login';
  }, [isSignup, loading]);

  const handleSubmit = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    const trimmedName = name.trim();

    if (!normalizedEmail || !password.trim()) {
      Alert.alert('Missing fields', 'Email and password are required.');
      return;
    }

    if (isSignup) {
      if (!trimmedName) {
        Alert.alert('Missing fields', 'Name is required for sign up.');
        return;
      }
      if (!confirmPassword) {
        Alert.alert('Missing fields', 'Please confirm your password.');
        return;
      }
      if (password !== confirmPassword) {
        Alert.alert('Password mismatch', 'Password and confirm password must match.');
        return;
      }
    }

    setLoading(true);
    try {
      const res = isSignup
        ? await api.signup({ name: trimmedName, email: normalizedEmail, password })
        : await api.login({ email: normalizedEmail, password });
      await setToken(res.access_token);
      onAuth();
    } catch (err: any) {
      Alert.alert(isSignup ? 'Could not sign up' : 'Could not log in', err?.message ?? 'Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    if (!request) {
      Alert.alert('Google Sign-In unavailable', 'Set Google OAuth client IDs in .env and restart the app.');
      return;
    }

    setLoading(true);
    try {
      await promptAsync();
    } catch (err: any) {
      Alert.alert('Google Sign-In failed', err?.message ?? 'Please try again.');
      setLoading(false);
    }
  };

  React.useEffect(() => {
    const processGoogleResponse = async () => {
      if (response?.type !== 'success') return;

      const idToken = response.params?.id_token;
      if (!idToken) {
        Alert.alert('Google Sign-In failed', 'Google did not return a valid token. Please try again.');
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const res = isSignup
          ? await api.signup({ name: name.trim(), id_token: idToken })
          : await api.login({ id_token: idToken });
        await setToken(res.access_token);
        onAuth();
      } catch (err: any) {
        Alert.alert(isSignup ? 'Could not sign up' : 'Could not log in', err?.message ?? 'Please try again.');
      } finally {
        setLoading(false);
      }
    };

    processGoogleResponse();
  }, [response, isSignup, name]);

  useEffect(() => {
    Animated.timing(enterAnim, {
      toValue: 1,
      duration: 320,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [enterAnim]);

  return (
    <View style={styles.container}>
      <Animated.View
        style={[
          styles.hero,
          {
            opacity: enterAnim,
            transform: [{ translateY: enterAnim.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }],
          },
        ]}
      >
        <Text style={styles.kicker}>SOCIAL RADAR</Text>
        <Text style={styles.title}>KaQuiz</Text>
        <Text style={styles.subtitle}>Find your people, coordinate fast, and stay connected in real time.</Text>
      </Animated.View>

      <Animated.View
        style={[
          styles.panel,
          {
            opacity: enterAnim,
            transform: [{ translateY: enterAnim.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
          },
        ]}
      >
        <View style={styles.modeRow}>
          <Pressable
            style={({ pressed }) => [styles.modeButton, mode === 'login' && styles.modeButtonActive, pressed && styles.pressed]}
            onPress={() => setMode('login')}
          >
            <Text style={[styles.modeText, mode === 'login' && styles.modeTextActive]}>Login</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.modeButton, mode === 'signup' && styles.modeButtonActive, pressed && styles.pressed]}
            onPress={() => setMode('signup')}
          >
            <Text style={[styles.modeText, mode === 'signup' && styles.modeTextActive]}>Sign Up</Text>
          </Pressable>
        </View>

        {isSignup && (
          <TextInput
            style={styles.input}
            autoCapitalize="words"
            placeholder="Name"
            placeholderTextColor={theme.colors.textMuted}
            value={name}
            onChangeText={setName}
          />
        )}

        <TextInput
          style={styles.input}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          placeholder="Email"
          placeholderTextColor={theme.colors.textMuted}
          value={email}
          onChangeText={setEmail}
        />
        <Pressable
          style={[styles.input, styles.passwordRow]}
        >
          <TextInput
            style={styles.passwordInput}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="Password"
            placeholderTextColor={theme.colors.textMuted}
            value={password}
            onChangeText={setPassword}
          />
          <Ionicons name="lock-closed-outline" size={16} color={theme.colors.textMuted} />
        </Pressable>

        {isSignup && (
          <TextInput
            style={styles.input}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="Confirm Password"
            placeholderTextColor={theme.colors.textMuted}
            value={confirmPassword}
            onChangeText={setConfirmPassword}
          />
        )}

        <Pressable
          style={({ pressed }) => [styles.button, pressed && styles.pressed, loading && styles.buttonDisabled]}
          onPress={() => submitCooldown.run(handleSubmit)}
          disabled={loading || submitCooldown.coolingDown}
        >
          <Text style={styles.buttonText}>{actionLabel}</Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.googleButton, pressed && styles.pressed, loading && styles.buttonDisabled]}
          onPress={() => googleCooldown.run(handleGoogle)}
          disabled={loading || googleCooldown.coolingDown}
        >
          <Ionicons name="logo-google" size={18} color={theme.colors.text} />
          <Text style={styles.googleButtonText}>{isSignup ? 'Sign up with Google' : 'Continue with Google'}</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    backgroundColor: theme.colors.bg,
  },
  hero: {
    marginBottom: 18,
  },
  kicker: {
    color: theme.colors.accentStrong,
    fontSize: 11,
    letterSpacing: 2,
    marginBottom: 8,
    fontWeight: '700',
  },
  title: { color: theme.colors.text, fontSize: 42, fontWeight: '800' },
  subtitle: { color: theme.colors.textMuted, marginTop: 8, lineHeight: 20 },
  panel: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 10,
  },
  modeRow: {
    flexDirection: 'row',
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius: theme.radius.md,
    padding: 4,
    gap: 4,
  },
  modeButton: {
    flex: 1,
    borderRadius: theme.radius.sm,
    paddingVertical: 10,
  },
  modeButtonActive: {
    backgroundColor: theme.colors.accentStrong,
  },
  modeText: {
    textAlign: 'center',
    color: theme.colors.textMuted,
    fontWeight: '600',
  },
  modeTextActive: {
    color: theme.colors.bg,
  },
  input: {
    backgroundColor: theme.colors.surfaceRaised,
    color: theme.colors.text,
    padding: 12,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: 12,
  },
  passwordInput: {
    flex: 1,
    color: theme.colors.text,
  },
  button: {
    backgroundColor: theme.colors.accent,
    padding: 12,
    borderRadius: theme.radius.md,
    marginTop: 4,
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  pressed: { opacity: 0.92, transform: [{ scale: 0.985 }] },
  buttonText: { textAlign: 'center', fontWeight: '800', color: theme.colors.bg },
  googleButton: {
    backgroundColor: theme.colors.surfaceRaised,
    padding: 12,
    borderRadius: theme.radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  googleButtonText: {
    color: theme.colors.text,
    textAlign: 'center',
    fontWeight: '700',
  },
});
