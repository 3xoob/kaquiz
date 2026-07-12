import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, TextInput, Alert, Animated, Easing } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { api, FriendItem } from '../api/client';
import { useActionCooldown } from '../hooks/useActionCooldown';
import { theme } from '../theme';

export function FriendsScreen() {
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const enterAnim = useRef(new Animated.Value(0)).current;
  const refreshCooldown = useActionCooldown(1200);
  const actionCooldown = useActionCooldown(1200);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await api.listFriends();
      setFriends(res || []);
      setLoadError(null);
    } catch (err: any) {
      setLoadError(err?.message ?? 'Failed to load friends');
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useEffect(() => {
    Animated.timing(enterAnim, {
      toValue: 1,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [enterAnim]);

  const updateProfile = async () => {
    await actionCooldown.run(async () => {
      try {
        await api.updateUser({ name: name || undefined, avatar: avatar || undefined });
        Alert.alert('Profile updated', 'Your profile changes were saved.');
      } catch (err: any) {
        Alert.alert('Could not save profile', err?.message ?? 'Please try again.');
      }
    });
  };

  const removeFriend = async (id: number) => {
    await actionCooldown.run(async () => {
      try {
        await api.deleteFriend(id);
        await load();
      } catch (err: any) {
        Alert.alert('Could not remove friend', err?.message ?? 'Please try again.');
      }
    });
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 24 }}>
      <Text style={styles.title}>Profile</Text>
      <Animated.View
        style={[
          styles.panel,
          {
            opacity: enterAnim,
            transform: [{ translateY: enterAnim.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
          },
        ]}
      >
        <TextInput
          style={styles.input}
          placeholder="Name"
          placeholderTextColor={theme.colors.textMuted}
          value={name}
          onChangeText={setName}
        />
        <TextInput
          style={styles.input}
          placeholder="Avatar URL"
          placeholderTextColor={theme.colors.textMuted}
          value={avatar}
          onChangeText={setAvatar}
        />
        <Pressable
          style={({ pressed }) => [styles.button, pressed && styles.buttonPressed, actionCooldown.coolingDown && styles.buttonDisabled]}
          onPress={updateProfile}
          disabled={actionCooldown.coolingDown}
        >
          <Text style={styles.buttonText}>Save</Text>
        </Pressable>
      </Animated.View>

      <View style={styles.headerRow}>
        <Text style={styles.title}>Friends</Text>
        <Pressable
          onPress={() => refreshCooldown.run(load)}
          disabled={refreshing || refreshCooldown.coolingDown}
        >
          <Text style={styles.refresh}>{refreshing ? 'Refreshing...' : 'Refresh'}</Text>
        </Pressable>
      </View>
      {loadError && <Text style={styles.error}>{loadError}</Text>}
      {friends.map((f) => (
        <Animated.View
          key={f.id}
          style={[
            styles.card,
            {
              opacity: enterAnim,
              transform: [{ translateY: enterAnim.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }],
            },
          ]}
        >
          <Text style={styles.name}>{f.name || f.id}</Text>
          <Text style={styles.email}>{f.location ? 'Last seen' : 'No location'}</Text>
          {f.location && (
            <Text style={styles.location}>
              {f.location.latitude.toFixed(4)}, {f.location.longitude.toFixed(4)}
            </Text>
          )}
          <Pressable
            style={({ pressed }) => [styles.remove, pressed && styles.removePressed, actionCooldown.coolingDown && styles.buttonDisabled]}
            onPress={() => removeFriend(f.id)}
            disabled={actionCooldown.coolingDown}
          >
            <Text style={styles.removeText}>Remove</Text>
          </Pressable>
        </Animated.View>
      ))}
      {!friends.length && <Text style={styles.empty}>No friends yet.</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg, padding: 16 },
  title: { color: theme.colors.text, fontSize: 21, marginTop: 12, marginBottom: 10, fontWeight: '800' },
  panel: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 12,
    marginBottom: 14,
  },
  input: {
    backgroundColor: theme.colors.surfaceRaised,
    color: theme.colors.text,
    padding: 10,
    borderRadius: theme.radius.md,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  button: { backgroundColor: theme.colors.accent, padding: 10, borderRadius: theme.radius.md, marginBottom: 2 },
  buttonDisabled: { opacity: 0.72 },
  buttonPressed: { opacity: 0.9, transform: [{ scale: 0.98 }] },
  buttonText: { color: theme.colors.bg, textAlign: 'center', fontWeight: '800' },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  refresh: { color: theme.colors.accentStrong, fontWeight: '700' },
  error: { color: theme.colors.warning, marginBottom: 8 },
  card: {
    backgroundColor: theme.colors.surface,
    padding: 12,
    borderRadius: theme.radius.lg,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  name: { color: theme.colors.text, fontWeight: '700' },
  email: { color: theme.colors.textMuted },
  location: { color: theme.colors.info, marginTop: 4 },
  remove: { marginTop: 10, backgroundColor: theme.colors.danger, padding: 8, borderRadius: theme.radius.md },
  removePressed: { opacity: 0.9, transform: [{ scale: 0.98 }] },
  removeText: { color: theme.colors.bg, textAlign: 'center', fontWeight: '700' },
  empty: { color: theme.colors.textMuted, marginTop: 10 },
});
