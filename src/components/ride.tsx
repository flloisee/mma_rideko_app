import Feather from '@expo/vector-icons/Feather';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tapFeedback } from '../lib/feedback';
import type { RouteStep } from '../lib/types';
import { numeric, radius, space, type, usePalette } from '../theme';
import { formatKm } from '../nav/geo';
import { Label, PressableScale } from './ui';

export function Wordmark({ size = 20 }: { size?: number }) {
  const p = usePalette();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="RideKo"
      accessibilityHint="Hold for crew settings"
      onLongPress={() => router.push('/crew')}
      delayLongPress={800}
      hitSlop={12}
    >
      <Text style={{ color: p.text, fontSize: size, fontWeight: '600', letterSpacing: -0.4 }}>
        RideKo<Text style={{ color: p.lime }}>.</Text>
      </Text>
    </Pressable>
  );
}

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const p = usePalette();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: p.raised,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: p.line,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: p.text, fontWeight: '600', fontSize: Math.round(size * 0.38) }}>
        {name.trim().charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

/** ODbL requires the map credit to be visible wherever the map is. */
export function Attribution() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  return (
    <Text
      pointerEvents="none"
      style={[
        type.micro,
        {
          position: 'absolute',
          bottom: insets.bottom + space(1),
          alignSelf: 'center',
          color: p.faint,
          fontSize: 10,
          opacity: 0.75,
        },
      ]}
    >
      © OpenStreetMap contributors
    </Text>
  );
}

const ICON: Record<RouteStep['direction'], React.ComponentProps<typeof Feather>['name']> = {
  left: 'corner-up-left',
  right: 'corner-up-right',
  straight: 'arrow-up',
  arrive: 'flag',
};

export function TurnBanner({
  step,
  distance,
  accent,
}: {
  step: RouteStep | null;
  distance: number;
  accent?: string;
}) {
  const p = usePalette();
  if (!step) return null;
  const color = accent ?? p.lime;
  const arrive = step.direction === 'arrive';
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: p.glassStrong,
        borderRadius: radius.lg,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: p.glassEdge,
        paddingVertical: space(3),
        paddingHorizontal: space(3),
      }}
    >
      <View
        style={{
          width: space(9),
          height: space(9),
          borderRadius: radius.sm,
          backgroundColor: arrive ? p.limeSoft : p.raised,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Feather name={ICON[step.direction]} size={18} color={arrive ? p.lime : p.text} />
      </View>
      <View style={{ marginLeft: space(3), flex: 1 }}>
        <Label>{arrive ? 'Destination' : `In ${formatKm(distance)}`}</Label>
        <Text
          numberOfLines={1}
          style={[type.head, { color: p.text, fontSize: 17, lineHeight: 22, marginTop: 2 }]}
        >
          {step.instruction}
        </Text>
      </View>
      {arrive ? null : (
        <Text style={[type.label, { color, marginLeft: space(2), ...numeric }]}>
          {formatKm(distance)}
        </Text>
      )}
    </View>
  );
}

export function Rating({ value }: { value: number }) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Feather name="star" size={14} color={p.lime} />
      <Text style={[type.label, { color: p.dim, marginLeft: space(1), ...numeric }]}>
        {value.toFixed(1)}
      </Text>
    </View>
  );
}

export function StarRating({
  value,
  onChange,
  size = 28,
  hitSize = space(11),
  gap = space(2),
}: {
  value: number;
  onChange: (rating: number) => void;
  size?: number;
  hitSize?: number;
  gap?: number;
}) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: 'row', gap }}>
      {[1, 2, 3, 4, 5].map((n) => {
        const filled = n <= value;
        return (
          <PressableScale
            key={n}
            accessibilityRole="button"
            accessibilityLabel={`${n} ${n === 1 ? 'star' : 'stars'}`}
            accessibilityState={{ selected: filled }}
            scaleTo={0.9}
            hitSlop={6}
            onPress={() => {
              tapFeedback();
              onChange(n);
            }}
            style={{ width: hitSize, height: hitSize, alignItems: 'center', justifyContent: 'center' }}
          >
            <MaterialIcons
              name={filled ? 'star' : 'star-border'}
              size={size}
              color={filled ? p.lime : p.faint}
            />
          </PressableScale>
        );
      })}
    </View>
  );
}

export function PinRow({
  kind,
  title,
  subtitle,
  last,
}: {
  kind: 'pickup' | 'dropoff';
  title: string;
  subtitle?: string;
  last?: boolean;
}) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: 'row' }}>
      <View style={{ width: space(4), alignItems: 'center' }}>
        <View
          style={{
            width: 8,
            height: 8,
            borderRadius: kind === 'pickup' ? 4 : 2,
            backgroundColor: kind === 'pickup' ? p.text : p.lime,
            marginTop: 6,
          }}
        />
        {!last ? (
          <View style={{ flex: 1, width: 1.5, backgroundColor: p.line, marginTop: space(1) }} />
        ) : null}
      </View>
      <View style={{ flex: 1, marginLeft: space(3), paddingBottom: last ? 0 : space(4) }}>
        <Text numberOfLines={1} style={[type.body, { color: p.text, fontWeight: '600' }]}>
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={1} style={[type.label, { color: p.dim, marginTop: 2 }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
