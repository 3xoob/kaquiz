import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, Alert, Animated, Easing } from 'react-native';
import { api, SearchUserResponse } from '../api/client';
import { useActionCooldown } from '../hooks/useActionCooldown';
import { theme } from '../theme';

export function SearchScreen() {
  const [email, setEmail] = useState('');
  const [result, setResult] = useState<SearchUserResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [inviting, setInviting] = useState(false);
  const enterAnim = useRef(new Animated.Value(0)).current;
  const searchCooldown = useActionCooldown(1000);
  const inviteCooldown = useActionCooldown(1500);

  useEffect(() => {
    Animated.timing(enterAnim, {
      toValue: 1,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [enterAnim]);

  const handleSearch = async () => {
    if (!email.trim()) return;
    setLoading(true);
    try {
      const res = await api.searchUser(email.trim());
      setResult(res);
    } catch (err: any) {
      setResult(null);
      Alert.alert('Not found', err?.message ?? 'User not found');
    } finally {
      setLoading(false);
    }
  };

  const handleInvite = async () => {
    if (!result?.id) return;
    setInviting(true);
    try {
      await api.sendInvite(result.id);
      Alert.alert('Invite sent', 'Your friend request was sent successfully.');
    } catch (err: any) {
      Alert.alert('Could not send invite', err?.message ?? 'Please try again.');
    } finally {
      setInviting(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Find Friends</Text>
      <Text style={styles.subtitle}>Search by email to send an invite instantly.</Text>
      <Animated.View
        style={[
          styles.searchPanel,
          {
            opacity: enterAnim,
            transform: [{ translateY: enterAnim.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
          },
        ]}
      >
        <View style={styles.row}>
          <TextInput
            style={styles.input}
            autoCapitalize="none"
            placeholder="friend@email.com"
            placeholderTextColor={theme.colors.textMuted}
            value={email}
            onChangeText={setEmail}
          />
          <Pressable
            style={({ pressed }) => [styles.button, pressed && styles.buttonPressed, loading && styles.disabled]}
            onPress={() => searchCooldown.run(handleSearch)}
            disabled={loading || searchCooldown.coolingDown}
          >
            <Text style={styles.buttonText}>{loading ? '...' : 'Search'}</Text>
          </Pressable>
        </View>
      </Animated.View>
      {result && (
        <Animated.View
          style={[
            styles.card,
            {
              opacity: enterAnim,
              transform: [{ translateY: enterAnim.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }],
            },
          ]}
        >
          <Text style={styles.name}>{result.name || result.email}</Text>
          <Text style={styles.email}>{result.email}</Text>
          <Pressable
            style={({ pressed }) => [styles.invite, pressed && styles.invitePressed, (inviting || inviteCooldown.coolingDown) && styles.disabled]}
            onPress={() => inviteCooldown.run(handleInvite)}
            disabled={inviting || inviteCooldown.coolingDown}
          >
            <Text style={styles.inviteText}>{inviting ? 'Sending...' : 'Send Invite'}</Text>
          </Pressable>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, backgroundColor: theme.colors.bg },
  title: { color: theme.colors.text, fontSize: 28, marginBottom: 6, fontWeight: '800' },
  subtitle: { color: theme.colors.textMuted, marginBottom: 12 },
  searchPanel: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 12,
  },
  row: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1,
    backgroundColor: theme.colors.surfaceRaised,
    color: theme.colors.text,
    padding: 10,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  button: {
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 14,
    borderRadius: theme.radius.md,
    justifyContent: 'center',
    minHeight: 44,
  },
  buttonPressed: { transform: [{ scale: 0.98 }] },
  disabled: { opacity: 0.75 },
  buttonText: { color: theme.colors.bg, fontWeight: '800' },
  card: {
    marginTop: 16,
    backgroundColor: theme.colors.surface,
    padding: 16,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  name: { color: theme.colors.text, fontSize: 18, fontWeight: '700' },
  email: { color: theme.colors.textMuted, marginTop: 4 },
  invite: {
    marginTop: 12,
    backgroundColor: theme.colors.surfaceRaised,
    padding: 10,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.accent,
  },
  invitePressed: { opacity: 0.9, transform: [{ scale: 0.99 }] },
  inviteText: { color: theme.colors.accentStrong, textAlign: 'center', fontWeight: '700' },
});
