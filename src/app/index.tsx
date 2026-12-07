import Feather from '@expo/vector-icons/Feather';
import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Wordmark } from '../components/ride';
import { PressableScale, Screen } from '../components/ui';
import { tapFeedback } from '../lib/feedback';
import type { Role } from '../lib/types';
import { useApp } from '../store/useApp';
import { radius, space, type, usePalette } from '../theme';

/** Which side of the ride this phone plays. */
export default function Index() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const hydrated = useApp((s) => s.hydrated);
  const setRole = useApp((s) => s.setRole);

  if (!hydrated) return <View style={{ flex: 1, backgroundColor: p.ink }} />;

  const choose = (role: Role) => {
    tapFeedback();
    setRole(role);
    router.replace(role === 'rider' ? '/rider' : '/driver');
  };

  return (
    <Screen>
      <View
        style={{
          flex: 1,
          paddingTop: insets.top + space(4),
          paddingHorizontal: space(5),
          paddingBottom: insets.bottom + space(5),
        }}
      >
        <Wordmark size={24} />

        <View style={{ marginTop: space(12) }}>
          <Text style={[type.display, { color: p.text }]}>How is this phone used?</Text>
          <Text style={[type.body, { color: p.dim, marginTop: space(3) }]}>
            Pick a side for this take. You can switch in Crew at any time.
          </Text>
        </View>

        <View style={{ gap: space(3), marginTop: space(8) }}>
          <RoleCard
            icon="navigation"
            title="Driver"
            note="Go online, accept bookings, navigate"
            onPress={() => choose('driver')}
          />
          <RoleCard
            icon="user"
            title="Passenger"
            note="Book a ride and follow it to drop-off"
            onPress={() => choose('rider')}
          />
        </View>

        <View style={{ flex: 1 }} />

        <Text style={[type.label, { color: p.faint, textAlign: 'center' }]}>
          Hold the wordmark for Crew settings
        </Text>
      </View>
    </Screen>
  );
}

function RoleCard({
  icon,
  title,
  note,
  onPress,
}: {
  icon: React.ComponentProps<typeof Feather>['name'];
  title: string;
  note: string;
  onPress: () => void;
}) {
  const p = usePalette();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={note}
      onPress={onPress}
      scaleTo={0.98}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: p.surface,
        borderRadius: radius.lg,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: p.line,
        padding: space(4),
      }}
    >
      <View
        style={{
          width: space(11),
          height: space(11),
          borderRadius: radius.sm,
          backgroundColor: p.limeSoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Feather name={icon} size={20} color={p.lime} />
      </View>
      <View style={{ flex: 1, marginLeft: space(4) }}>
        <Text style={[type.head, { color: p.text, fontSize: 18, lineHeight: 24 }]}>{title}</Text>
        <Text style={[type.label, { color: p.dim, marginTop: 2 }]}>{note}</Text>
      </View>
      <Feather name="chevron-right" size={18} color={p.faint} />
    </PressableScale>
  );
}
