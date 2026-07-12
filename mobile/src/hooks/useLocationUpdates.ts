import { useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import * as Location from 'expo-location';
import { api } from '../api/client';

export type LocationUpdateStatus = 'idle' | 'running' | 'permission-denied' | 'location-error' | 'upload-error';

export function useLocationUpdates(enabled: boolean) {
  const [status, setStatus] = useState<LocationUpdateStatus>('idle');
  const appState = useRef<AppStateStatus>(AppState.currentState);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    let mounted = true;

    const getReadableLocation = async () => {
      try {
        return await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
      } catch {
        const lastKnown = await Location.getLastKnownPositionAsync({
          maxAge: 60_000,
          requiredAccuracy: 1000,
        });
        if (lastKnown) return lastKnown;
        throw new Error('location unavailable');
      }
    };

    const publishLocation = async () => {
      let loc: Location.LocationObject;
      try {
        loc = await getReadableLocation();
      } catch {
        if (mounted) setStatus('location-error');
        return;
      }

      try {
        await api.submitLocation({
          latitude: loc.coords.latitude,
          longitude: loc.coords.longitude,
          accuracy: loc.coords.accuracy ?? 0,
        });
      } catch {
        if (mounted) setStatus('upload-error');
        return;
      }

      if (mounted) setStatus('running');
    };

    const start = async () => {
      if (!enabled) return;
      let perm: Location.PermissionStatus;
      try {
        ({ status: perm } = await Location.requestForegroundPermissionsAsync());
      } catch {
        setStatus('location-error');
        return;
      }
      if (!mounted) return;
      if (perm !== 'granted') {
        setStatus('permission-denied');
        return;
      }
      await publishLocation();
      stop();
      intervalRef.current = setInterval(async () => {
        await publishLocation();
      }, 5000);
    };

    const stop = () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };

    const onAppStateChange = (nextState: AppStateStatus) => {
      if (appState.current.match(/inactive|background/) && nextState === 'active') {
        start();
      }
      if (nextState.match(/inactive|background/)) {
        stop();
      }
      appState.current = nextState;
    };

    const sub = AppState.addEventListener('change', onAppStateChange);
    start();

    return () => {
      mounted = false;
      stop();
      sub.remove();
    };
  }, [enabled]);

  return status;
}
