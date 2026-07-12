import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Alert, Animated, Easing } from 'react-native';
import { api, getToken, InviteItem } from '../api/client';
import { useActionCooldown } from '../hooks/useActionCooldown';
import { decodeClaims } from '../storage/session';
import { theme } from '../theme';

export function RequestsScreen() {
  const [incoming, setIncoming] = useState<InviteItem[]>([]);
  const [outgoing, setOutgoing] = useState<InviteItem[]>([]);
  const [userId, setUserId] = useState<number | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const enterAnim = useRef(new Animated.Value(0)).current;
  const actionCooldown = useActionCooldown(1200);

  const load = async () => {
    try {
      const token = await getToken();
      const claims = token ? decodeClaims(token) : null;
      if (!claims) {
        setLoadError('Please log in again to load requests.');
        return;
      }
      setUserId(claims.user_id);
      const res = await api.listInvites(claims.user_id);
      setIncoming(res.incoming || []);
      setOutgoing(res.outgoing || []);
      setLoadError(null);
    } catch (err: any) {
      setLoadError(err?.message ?? 'Could not load requests right now.');
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    Animated.timing(enterAnim, {
      toValue: 1,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [enterAnim]);

  const accept = async (senderId: number) => {
    await actionCooldown.run(async () => {
      setActionBusy(true);
      try {
        await api.acceptInvite(senderId);
        await load();
      } catch (err: any) {
        Alert.alert('Could not accept request', err?.message ?? 'Please try again.');
      } finally {
        setActionBusy(false);
      }
    });
  };

  const decline = async (senderId: number) => {
    await actionCooldown.run(async () => {
      setActionBusy(true);
      try {
        await api.declineInvite(senderId);
        await load();
      } catch (err: any) {
        Alert.alert('Could not decline request', err?.message ?? 'Please try again.');
      } finally {
        setActionBusy(false);
      }
    });
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 24 }}>
      <Text style={styles.title}>Incoming Requests</Text>
      {incoming.map((inv) => (
        <Animated.View
          key={inv.id}
          style={[
            styles.card,
            {
              opacity: enterAnim,
              transform: [{ translateY: enterAnim.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }],
            },
          ]}
        >
          <Text style={styles.name}>{inv.sender?.name || `User #${inv.sender?.id}`}</Text>
          <Text style={styles.email}>ID: {inv.sender?.id}</Text>
          <View style={styles.row}>
            <Pressable
              style={({ pressed }) => [styles.accept, pressed && styles.acceptPressed]}
              onPress={() => inv.sender?.id && accept(inv.sender.id)}
              disabled={actionBusy || actionCooldown.coolingDown}
            >
              <Text style={styles.btnText}>Accept</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.decline, pressed && styles.declinePressed]}
              onPress={() => inv.sender?.id && decline(inv.sender.id)}
              disabled={actionBusy || actionCooldown.coolingDown}
            >
              <Text style={styles.btnText}>Decline</Text>
            </Pressable>
          </View>
        </Animated.View>
      ))}
      {!incoming.length && <Text style={styles.empty}>No incoming invites.</Text>}

      <Text style={styles.title}>Outgoing Requests</Text>
      {outgoing.map((inv) => (
        <Animated.View
          key={inv.id}
          style={[
            styles.card,
            {
              opacity: enterAnim,
              transform: [{ translateY: enterAnim.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
            },
          ]}
        >
          <Text style={styles.name}>{inv.recipient?.name || `User #${inv.recipient?.id}`}</Text>
          <Text style={styles.email}>ID: {inv.recipient?.id}</Text>
          <Text style={styles.pending}>Pending</Text>
        </Animated.View>
      ))}
      {!outgoing.length && <Text style={styles.empty}>No outgoing invites.</Text>}

      {userId === null && <Text style={styles.empty}>Unable to load invites.</Text>}
      {loadError && <Text style={styles.empty}>{loadError}</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg, padding: 16 },
  title: { color: theme.colors.text, fontSize: 21, marginTop: 14, marginBottom: 10, fontWeight: '800' },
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
  row: { flexDirection: 'row', gap: 8, marginTop: 10 },
  accept: { backgroundColor: theme.colors.accent, padding: 9, borderRadius: theme.radius.md, minWidth: 88 },
  acceptPressed: { opacity: 0.9, transform: [{ scale: 0.98 }] },
  decline: {
    backgroundColor: theme.colors.danger,
    padding: 9,
    borderRadius: theme.radius.md,
    minWidth: 88,
  },
  declinePressed: { opacity: 0.92, transform: [{ scale: 0.98 }] },
  btnText: { color: theme.colors.bg, fontWeight: '700', textAlign: 'center' },
  pending: {
    color: theme.colors.info,
    marginTop: 8,
    backgroundColor: theme.colors.surfaceRaised,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  empty: { color: theme.colors.textMuted, marginBottom: 12 },
});
