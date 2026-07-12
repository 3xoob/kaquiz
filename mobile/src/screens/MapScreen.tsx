import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Dimensions, Animated, Easing } from 'react-native';
import { WebView } from 'react-native-webview';
import * as Location from 'expo-location';
import { api, FriendItem } from '../api/client';
import { useActionCooldown } from '../hooks/useActionCooldown';
import { LocationUpdateStatus } from '../hooks/useLocationUpdates';
import { theme } from '../theme';

const DEFAULT_REGION = {
  latitude: 24.7136,
  longitude: 46.6753,
  latitudeDelta: 0.08,
  longitudeDelta: 0.08,
};

type MapScreenProps = {
  locationStatus?: LocationUpdateStatus;
};

export function MapScreen({ locationStatus = 'idle' }: MapScreenProps) {
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [myLocation, setMyLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [webKey, setWebKey] = useState(0);
  const enterAnim = useRef(new Animated.Value(0)).current;
  const refreshCooldown = useActionCooldown(1200);
  const reloadCooldown = useActionCooldown(1200);
  const friendsSigRef = useRef('');

  const toFriendsSig = (items: FriendItem[]) =>
    items
      .map((f) => {
        if (!f.location) return `${f.id}:none`;
        return `${f.id}:${f.location.latitude.toFixed(5)},${f.location.longitude.toFixed(5)}`;
      })
      .sort()
      .join('|');

  const distanceMeters = (aLat: number, aLon: number, bLat: number, bLon: number) => {
    const toRad = (v: number) => (v * Math.PI) / 180;
    const R = 6371000;
    const dLat = toRad(bLat - aLat);
    const dLon = toRad(bLon - aLon);
    const x =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  };

  const load = async () => {
    try {
      const res = await api.listFriends();
      const next = res || [];
      const nextSig = toFriendsSig(next);
      if (nextSig !== friendsSigRef.current) {
        friendsSigRef.current = nextSig;
        setFriends(next);
      }
      setError(null);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load map data');
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    const id = setInterval(() => {
      load();
    }, 15000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    let alive = true;

    const refreshMyLocation = async () => {
      try {
        const { status: perm } = await Location.getForegroundPermissionsAsync();
        if (perm !== 'granted') return;
        let pos: Location.LocationObject | null = null;
        try {
          pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        } catch {
          pos = await Location.getLastKnownPositionAsync({ maxAge: 60_000, requiredAccuracy: 1000 });
        }
        if (!pos) return;
        if (!alive) return;
        const next = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
        setMyLocation((prev) => {
          if (!prev) return next;
          const moved = distanceMeters(prev.latitude, prev.longitude, next.latitude, next.longitude);
          return moved > 20 ? next : prev;
        });
      } catch {
        // Keep map functional even if location lookup fails.
      }
    };

    refreshMyLocation();
    const id = setInterval(refreshMyLocation, 30000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  useEffect(() => {
    Animated.timing(enterAnim, {
      toValue: 1,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [enterAnim]);

  const markers = friends.filter((f): f is FriendItem & { location: NonNullable<FriendItem['location']> } => Boolean(f.location));
  const initialRegion = markers.length
    ? {
        latitude: markers[0].location.latitude,
        longitude: markers[0].location.longitude,
        latitudeDelta: 0.08,
        longitudeDelta: 0.08,
      }
    : myLocation
      ? {
          latitude: myLocation.latitude,
          longitude: myLocation.longitude,
          latitudeDelta: 0.02,
          longitudeDelta: 0.02,
        }
    : DEFAULT_REGION;

  const mapHtml = React.useMemo(() => {
    const markerData = markers.map((f) => ({
      id: f.id,
      name: f.name || `User #${f.id}`,
      latitude: f.location.latitude,
      longitude: f.location.longitude,
      timestamp: f.location.timestamp,
    }));

    const escapedData = JSON.stringify(markerData).replace(/</g, '\\u003c');

    return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
    <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
    <style>
      html, body, #map { height: 100%; margin: 0; padding: 0; background: #0B0C10; }
      .leaflet-popup-content-wrapper { font-family: sans-serif; }
      .leaflet-container { background: #0B0C10; }
      .my-pin {
        width: 22px;
        height: 22px;
        border-radius: 50% 50% 50% 0;
        background: #66FCF1;
        border: 2px solid #0B0C10;
        transform: rotate(-45deg);
        box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35);
      }
      .my-pin::after {
        content: '';
        position: absolute;
        width: 8px;
        height: 8px;
        left: 5px;
        top: 5px;
        border-radius: 50%;
        background: #0B0C10;
      }
    </style>
  </head>
  <body>
    <div id="map"></div>
    <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
    <script>
      const map = L.map('map', { zoomControl: true }).setView([${initialRegion.latitude}, ${initialRegion.longitude}], 12);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors'
      }).addTo(map);

      const markers = ${escapedData};
      const bounds = [];

      markers.forEach((m) => {
        const marker = L.marker([m.latitude, m.longitude]).addTo(map);
        marker.bindPopup('<b>' + m.name + '</b><br/>' + new Date(m.timestamp).toLocaleString() + '<br/>' + m.latitude.toFixed(4) + ', ' + m.longitude.toFixed(4));
        bounds.push([m.latitude, m.longitude]);
      });

      const myLocation = ${JSON.stringify(myLocation).replace(/</g, '\\u003c')};
      if (myLocation && typeof myLocation.latitude === 'number' && typeof myLocation.longitude === 'number') {
        const myPin = L.divIcon({
          className: '',
          html: '<div class="my-pin"></div>',
          iconSize: [22, 22],
          iconAnchor: [11, 22]
        });
        const me = L.marker([myLocation.latitude, myLocation.longitude], { icon: myPin }).addTo(map);
        me.bindPopup('<b>You are here</b><br/>' + myLocation.latitude.toFixed(4) + ', ' + myLocation.longitude.toFixed(4));
        bounds.push([myLocation.latitude, myLocation.longitude]);
      }

      if (bounds.length > 1) {
        map.fitBounds(bounds, { padding: [24, 24] });
      }
    </script>
  </body>
</html>`;
  }, [markers, initialRegion.latitude, initialRegion.longitude, myLocation]);

  return (
    <View style={styles.container}>
      <Animated.View
        style={[
          styles.header,
          {
            opacity: enterAnim,
            transform: [{ translateY: enterAnim.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
          },
        ]}
      >
        <Text style={styles.title}>Live Map</Text>
        <Pressable
          onPress={() => refreshCooldown.run(load)}
          disabled={refreshCooldown.coolingDown}
          style={({ pressed }) => [styles.refreshButton, pressed && styles.refreshPressed, refreshCooldown.coolingDown && styles.dimmed]}
        >
          <Text style={styles.refresh}>Refresh</Text>
        </Pressable>
      </Animated.View>
      <Text style={styles.subtitle}>Location updates: {locationStatus}</Text>
      {locationStatus === 'permission-denied' && <Text style={styles.warning}>Location permission is required for live updates.</Text>}
      {locationStatus === 'location-error' && <Text style={styles.warning}>This device location could not be read.</Text>}
      {locationStatus === 'upload-error' && <Text style={styles.warning}>This device location is visible locally but is not reaching the server.</Text>}
      {error && <Text style={styles.warning}>{error}</Text>}
      <WebView
        key={webKey}
        originWhitelist={['*']}
        source={{ html: mapHtml }}
        style={styles.map}
        javaScriptEnabled
        domStorageEnabled
        onError={() => setError('Map failed to load. Check internet access and try Reload map.')}
        onHttpError={() => setError('Map tiles failed to load. Check internet access and try Reload map.')}
      />
      <Pressable
        style={[styles.reloadMapButton, reloadCooldown.coolingDown && styles.dimmed]}
        onPress={() => reloadCooldown.run(async () => setWebKey((v) => v + 1))}
        disabled={reloadCooldown.coolingDown}
      >
        <Text style={styles.reloadMapText}>Reload map</Text>
      </Pressable>
    </View>
  );
}

const { width } = Dimensions.get('window');

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg },
  header: {
    padding: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: { color: theme.colors.text, fontSize: 22, fontWeight: '800' },
  refreshButton: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: theme.radius.md,
  },
  refresh: { color: theme.colors.accentStrong, fontWeight: '700' },
  dimmed: { opacity: 0.72 },
  refreshPressed: { opacity: 0.88, transform: [{ scale: 0.98 }] },
  subtitle: { color: theme.colors.textMuted, paddingHorizontal: 16, marginBottom: 8 },
  warning: { color: theme.colors.warning, paddingHorizontal: 16, marginBottom: 8 },
  map: { width, flex: 1 },
  reloadMapButton: {
    position: 'absolute',
    right: 14,
    bottom: 14,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: theme.radius.md,
  },
  reloadMapText: { color: theme.colors.accentStrong, fontWeight: '700' },
});
