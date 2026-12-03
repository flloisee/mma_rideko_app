import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Wordmark } from '../components/ride';
import { Label, Screen } from '../components/ui';
import { tapFeedback } from '../lib/feedback';
import type { Role } from '../lib/types';
import { useApp } from '../store/useApp';
import { space, type, usePalette } from '../theme';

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
          <Label>WELCOME</Label>
          <Text style={[type.hero, { color: p.text, marginTop: space(2), fontSize: 34, lineHeight: 38 }]}>
            How is this phone used?
          </Text>
          <Text style={[type.body, { color: p.dim, marginTop: space(3) }]}>
            Pick a side for this take. You can switch in Crew at any time.
          </Text>
        </View>

        <View style={{ flex: 1 }} />

        <View style={{ gap: space(3) }}>
          <RoleCard
            icon="two-wheeler"
            title="Driver"
            note="Go online, accept bookings, navigate."
            onPress={() => choose('driver')}
          />
          <RoleCard
            icon="person-pin"
            title="Passenger"
            note="Book a ride and follow it to the drop-off."
            onPress={() => choose('rider')}
          />
        </View>

        <Text style={[type.label, { color: p.faint, textAlign: 'center', marginTop: space(6) }]}>
          Hold the wordmark for Crew settings.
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
  icon: React.ComponentProps<typeof MaterialIcons>['name'];
  title: string;
  note: string;
  onPress: () => void;
}) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={note}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: p.surface,
        borderRadius: 22,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: p.line,
        padding: space(4),
        opacity: pressed ? 0.8 : 1,
        transform: [{ scale: pressed ? 0.99 : 1 }],
      })}
    >
      <View
        style={{
          width: 52,
          height: 52,
          borderRadius: 16,
          backgroundColor: p.limeSoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <MaterialIcons name={icon} size={26} color={p.lime} />
      </View>
      <View style={{ flex: 1, marginLeft: space(4) }}>
        <Text style={[type.head, { color: p.text, fontSize: 18 }]}>{title}</Text>
        <Text style={[type.label, { color: p.dim, marginTop: 2 }]}>{note}</Text>
      </View>
      <MaterialIcons name="chevron-right" size={24} color={p.faint} />
    </Pressable>
  );
}
