import Feather from '@expo/vector-icons/Feather';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PressableScale } from '../components/ui';
import { regionLabelsText, regionMapText } from '../data/region';
import { radius, space, usePalette } from '../theme';
import { MapBridge, type MapBridgeHandle } from './MapBridge';
import type { MapCommand } from './html';

const CHUNK = 200_000;

export interface MapCamera {
  lat: number;
  lon: number;
  zoom: number;
  bearing?: number;
  pitch?: number;
  anchorY?: number;
  snap?: boolean;
}

export interface MapPin {
  lat: number;
  lon: number;
  kind: 'pickup' | 'dropoff';
}

interface Props {
  night: boolean;
  camera: MapCamera;
  route?: number[] | null;
  routeProgress?: number;
  pins?: MapPin[];
  userLocation?: { lat: number; lon: number } | null;
  car?: { lat: number; lon: number; bearing: number } | null;
  gray?: boolean;
  onReady?: () => void;
  /** Fired once a drag ends, with the new map centre. */
  onCameraChange?: (lat: number, lon: number) => void;
  showRecenter?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function MapSurface({
  night,
  camera,
  route,
  routeProgress,
  pins,
  userLocation,
  car,
  gray,
  onReady,
  onCameraChange,
  showRecenter = true,
  style,
}: Props) {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const ref = useRef<MapBridgeHandle>(null);
  const [ready, setReady] = useState(false);
  const [freeCam, setFreeCam] = useState(false);
  const sentData = useRef(false);
  const cameraRef = useRef(camera);

  useEffect(() => {
    cameraRef.current = camera;
  }, [camera]);

  const send = useCallback(
    (cmd: MapCommand) => {
      if (!ready) return;
      ref.current?.send(cmd);
    },
    [ready],
  );

  useEffect(() => {
    if (!ready || sentData.current) return;
    sentData.current = true;
    // Posted raw and chunked: the multi-megabyte parse happens in the map
    // frame, off the React Native JS thread, and no single bridge call is huge.
    const post = (kind: string, text: string) => {
      for (let i = 0; i < text.length; i += CHUNK) {
        ref.current?.postMessage(`RK|${kind}|${text.slice(i, i + CHUNK)}`);
      }
      ref.current?.postMessage(`RK|${kind}|`);
    };
    post('data', regionMapText);
    post('labels', regionLabelsText);
  }, [ready]);

  useEffect(() => {
    send({ t: 'style', night });
  }, [night, send]);

  useEffect(() => {
    // A drag wins until the operator recentres; otherwise the next nav tick
    // would yank the map back out from under the finger.
    if (freeCam) return;
    send({
      t: 'cam',
      lat: camera.lat,
      lon: camera.lon,
      zoom: camera.zoom,
      bearing: camera.bearing,
      pitch: camera.pitch,
      anchorY: camera.anchorY,
      snap: camera.snap,
    });
    // snap is a one-shot flag; including it would re-send on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera.lat, camera.lon, camera.zoom, camera.bearing, camera.pitch, camera.anchorY, freeCam, send]);

  useEffect(() => {
    send({ t: 'route', line: route ?? null });
  }, [route, send]);

  // Progress ticks at ~8 Hz; send only the number, not the whole polyline.
  useEffect(() => {
    send({ t: 'prog', p: routeProgress ?? 1 });
  }, [routeProgress, send]);

  useEffect(() => {
    send({ t: 'pins', pins: pins ?? [] });
  }, [pins, send]);

  useEffect(() => {
    send(
      userLocation
        ? { t: 'user', lat: userLocation.lat, lon: userLocation.lon }
        : { t: 'user', lat: null },
    );
    // userLocation is positional data; compare by value so a new object does not re-send
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userLocation?.lat, userLocation?.lon, send]);

  useEffect(() => {
    send(car ? { t: 'car', ...car } : { t: 'car', lat: null });
    // car is positional data; compare by value so a new object does not re-send
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [car?.lat, car?.lon, car?.bearing, send]);

  useEffect(() => {
    send({ t: 'gray', on: !!gray });
  }, [gray, send]);

  const onMessage = (data: string) => {
    try {
      const msg = JSON.parse(data);
      if (msg.t === 'ready') {
        setReady(true);
        onReady?.();
      } else if (msg.t === 'view') {
        setFreeCam(true);
        onCameraChange?.(msg.lat, msg.lon);
      }
    } catch {
      // a malformed message from our own page would be a bug, not a runtime
      // condition worth surfacing to the operator
    }
  };

  const recenter = () => {
    setFreeCam(false);
    const c = cameraRef.current;
    send({
      t: 'cam',
      lat: c.lat,
      lon: c.lon,
      zoom: c.zoom,
      bearing: c.bearing,
      pitch: c.pitch,
      anchorY: c.anchorY,
      snap: true,
    });
  };

  return (
    <View
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: night ? '#0B0F12' : '#EFEBE2' },
        style,
      ]}
    >
      <MapBridge ref={ref} onMessage={onMessage} onLoadEnd={() => setReady(true)} />
      {showRecenter && freeCam ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Recenter map"
          onPress={recenter}
          style={{
            position: 'absolute',
            top: insets.top + space(24),
            right: space(4),
            width: space(11),
            height: space(11),
            borderRadius: radius.pill,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: p.glassStrong,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: p.glassEdge,
          }}
        >
          <Feather name="crosshair" size={18} color={p.text} />
        </PressableScale>
      ) : null}
    </View>
  );
}
