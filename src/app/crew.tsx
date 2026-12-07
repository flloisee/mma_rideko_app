import Feather from '@expo/vector-icons/Feather';
import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MapPicker } from '../components/MapPicker';
import { Button, Label, PressableScale, Screen } from '../components/ui';
import { searchPlaces } from '../data/region';
import type { DriverPhase, Place, Role } from '../lib/types';
import { lan, lanUrl } from '../net/lan';
import { useApp } from '../store/useApp';
import { font, numeric, radius, space, spring, type as t, usePalette } from '../theme';

const DRIVER_STATES: { key: DriverPhase; label: string }[] = [
  { key: 'waiting', label: 'Waiting' },
  { key: 'request', label: 'Request' },
  { key: 'toPickup', label: 'To pickup' },
  { key: 'atPickup', label: 'At pickup' },
  { key: 'inTrip', label: 'In trip' },
  { key: 'complete', label: 'Complete' },
  { key: 'expired', label: 'Expired' },
  { key: 'offline', label: 'Offline' },
];

export default function CrewScreen() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const app = useApp();
  const [pickTarget, setPickTarget] = useState<'pickup' | 'dropoff' | 'driverStart' | null>(null);
  const [mapTarget, setMapTarget] = useState<'pickup' | 'dropoff' | 'driverStart' | null>(null);
  const [placeQuery, setPlaceQuery] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const results = useMemo(
    () => (pickTarget ? searchPlaces(placeQuery, 6) : []),
    [pickTarget, placeQuery],
  );

  const say = (text: string) => {
    setNotice(text);
    setTimeout(() => setNotice(null), 2200);
  };

  const chooseRole = (role: Role) => {
    app.setRole(role);
    router.replace(role === 'rider' ? '/rider' : '/driver');
  };

  const pick = (place: Place) => {
    if (pickTarget === 'pickup') app.patchBooking({ pickup: place });
    else if (pickTarget === 'dropoff') app.patchBooking({ dropoff: place });
    else if (pickTarget === 'driverStart') app.patchDriverStart(place);
    setPickTarget(null);
    setPlaceQuery('');
  };

  return (
    <Screen>
      <View style={{ paddingTop: insets.top + space(3), paddingHorizontal: space(5) }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View>
            <Label tone={p.lime}>Crew</Label>
            <Text style={[t.title, { color: p.text }]}>Setup</Text>
          </View>
          <PressableScale onPress={() => router.back()} hitSlop={12}>
            <Feather name="x" size={22} color={p.dim} />
          </PressableScale>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: space(5),
          paddingTop: space(5),
          paddingBottom: insets.bottom + space(10),
        }}
        keyboardShouldPersistTaps="handled"
      >
        <Section title="This phone">
          <View style={{ flexDirection: 'row', gap: space(2) }}>
            <Choice label="Driver" active={app.role === 'driver'} onPress={() => chooseRole('driver')} />
            <Choice label="Rider" active={app.role === 'rider'} onPress={() => chooseRole('rider')} />
          </View>
          <View style={{ flexDirection: 'row', gap: space(2), marginTop: space(2) }}>
            <Choice label="Night" active={app.palette === 'night'} onPress={() => app.setPalette('night')} />
            <Choice label="Day" active={app.palette === 'day'} onPress={() => app.setPalette('day')} />
          </View>
        </Section>

        <Section title="Route">
          <TapRow
            label="Pickup"
            value={app.booking.pickup.name}
            onPress={() => {
              setPickTarget('pickup');
              setPlaceQuery('');
            }}
          />
          <TapRow
            label="Drop-off"
            value={app.booking.dropoff.name}
            onPress={() => {
              setPickTarget('dropoff');
              setPlaceQuery('');
            }}
          />
          <TapRow
            label="Driver start"
            value={app.driverStart.name}
            onPress={() => {
              setPickTarget('driverStart');
              setPlaceQuery('');
            }}
          />
          {pickTarget ? (
            <View style={{ marginTop: space(2) }}>
              <TextInput
                value={placeQuery}
                onChangeText={setPlaceQuery}
                placeholder={`Search ${pickTarget === 'driverStart' ? 'driver start' : pickTarget}…`}
                placeholderTextColor={p.faint}
                autoFocus
                style={{
                  backgroundColor: p.surface,
                  borderRadius: radius.sm,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: p.line,
                  color: p.text,
                  height: 48,
                  paddingHorizontal: space(3),
                  ...t.body,
                }}
              />
              <Button
                title="Pick on map"
                variant="quiet"
                style={{ marginTop: space(2) }}
                onPress={() => {
                  Keyboard.dismiss();
                  setMapTarget(pickTarget);
                }}
              />
              {results.map((place) => (
                <Pressable
                  key={place.id}
                  onPress={() => pick(place)}
                  style={({ pressed }) => ({
                    paddingVertical: space(3),
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: p.line,
                    opacity: pressed ? 0.6 : 1,
                  })}
                >
                  <Text style={[t.body, { color: p.text }]}>{place.name}</Text>
                  <Text style={[t.label, { color: p.faint }]}>{place.area}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          <View style={{ flexDirection: 'row', gap: space(2), marginTop: space(3) }}>
            <Field
              label="Fare"
              value={String(app.booking.fare)}
              keyboardType="number-pad"
              onChange={(v) => app.patchBooking({ fare: Number(v.replace(/\D/g, '')) || 0 })}
            />
            <Field
              label="Trip fare"
              value={String(app.booking.tripFare)}
              keyboardType="number-pad"
              onChange={(v) => app.patchBooking({ tripFare: Number(v.replace(/\D/g, '')) || 0 })}
            />
            <Field
              label="PIN"
              value={app.booking.pin}
              keyboardType="number-pad"
              onChange={(v) => app.patchBooking({ pin: v.replace(/\D/g, '').slice(0, 4) })}
            />
          </View>
          <Field
            label="Passenger"
            value={app.booking.passenger}
            onChange={(v) => app.patchBooking({ passenger: v })}
          />
        </Section>

        <Section title="Location">
          <Toggle
            label="Use device GPS"
            hint="Off spoofs with the Crew pickup / driver start"
            value={app.gps}
            onChange={app.setGps}
          />
        </Section>

        <Section title="LAN link">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
            <View
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: app.lanStatus === 'online' ? p.lime : p.faint,
              }}
            />
            <Text style={[t.body, { color: p.text }]}>
              {app.lanStatus === 'online'
                ? 'Connected to host'
                : app.lanStatus === 'connecting'
                  ? 'Connecting…'
                  : 'Not connected'}
            </Text>
          </View>
          <Field
            label="Server"
            value={app.lanServer}
            onChange={app.setLanServer}
            placeholder="192.168.1.5:8787"
            autoCapitalize="none"
          />
          <Text style={[t.label, { color: p.faint, marginTop: space(2) }]}>
            {lanUrl(app.lanServer) || 'Enter the host laptop address.'}
          </Text>
          <Text style={[t.label, { color: p.faint, marginTop: space(1) }]}>
            Run “npm run server” on the laptop. Blank uses the Metro host.
          </Text>
        </Section>

        <Section title="Driver">
          <Field label="Name" value={app.driver.name} onChange={(v) => app.patchDriver({ name: v })} />
          <Field
            label="Vehicle"
            value={app.driver.vehicle}
            onChange={(v) => app.patchDriver({ vehicle: v })}
          />
          <Field label="Plate" value={app.driver.plate} onChange={(v) => app.patchDriver({ plate: v })} />
          <View style={{ flexDirection: 'row', gap: space(2), marginTop: space(3) }}>
            {[4.9, 4.7, 4.4].map((r) => (
              <Choice
                key={r}
                label={r.toFixed(1)}
                active={Math.abs(app.driver.rating - r) < 0.01}
                onPress={() => app.patchDriver({ rating: r })}
              />
            ))}
          </View>
        </Section>

        <Section title="Jump to state">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            {DRIVER_STATES.map((s) => (
              <Choice
                key={s.key}
                label={s.label}
                active={app.driverPhase === s.key}
                onPress={() => {
                  if (s.key === 'toPickup') lan.accept(app.driver, app.driverStart);
                  else if (s.key === 'atPickup' || s.key === 'inTrip' || s.key === 'complete')
                    lan.ride(s.key);
                  app.setDriverPhase(s.key);
                  if (app.role !== 'driver') chooseRole('driver');
                }}
              />
            ))}
          </View>
        </Section>

        <Section title="Take">
          <Toggle
            label="Freeze card"
            hint="The request card never expires while on"
            value={app.frozen}
            onChange={app.setFrozen}
          />
          <Toggle label="Voice guidance" value={app.voice} onChange={app.setVoice} />
          <Toggle label="Mute all sounds" value={app.muted} onChange={app.setMuted} />
          <View style={{ flexDirection: 'row', gap: space(2), marginTop: space(2) }}>
            {[1, 2, 4, 8, 20].map((v) => (
              <Choice
                key={v}
                label={`${v}×`}
                active={app.speed === v}
                onPress={() => app.setSpeed(v)}
              />
            ))}
          </View>
        </Section>

        <Section title="Continuity">
          <View style={{ flexDirection: 'row', gap: space(2) }}>
            <Button
              title="Copy setup"
              variant="quiet"
              style={{ flex: 1 }}
              onPress={async () => {
                await Clipboard.setStringAsync(app.exportSession());
                say('Setup copied');
              }}
            />
            <Button
              title="Paste setup"
              variant="quiet"
              style={{ flex: 1 }}
              onPress={async () => {
                const text = await Clipboard.getStringAsync();
                const error = app.importSession(text);
                say(error ?? 'Setup applied');
              }}
            />
          </View>
          <Button
            title="Reset this take"
            variant="ghost"
            style={{ marginTop: space(3) }}
            onPress={() => {
              app.resetTake();
              say('Reset');
            }}
          />
        </Section>

        <View style={{ minHeight: 36, marginTop: space(4), justifyContent: 'center', gap: space(1) }}>
          {notice ? (
            <Text style={[t.label, { color: p.lime, textAlign: 'center' }]}>{notice}</Text>
          ) : null}
          <Text style={[t.label, { color: p.faint, textAlign: 'center' }]}>
            Map data © OpenStreetMap contributors
          </Text>
        </View>
      </ScrollView>

      <MapPicker
        visible={mapTarget !== null}
        initial={
          mapTarget === 'dropoff'
            ? app.booking.dropoff
            : mapTarget === 'driverStart'
              ? app.driverStart
              : app.booking.pickup
        }
        night={app.palette === 'night'}
        title={mapTarget === 'dropoff' ? 'Drop-off' : mapTarget === 'driverStart' ? 'Driver start' : 'Pickup'}
        onClose={() => setMapTarget(null)}
        onPick={(place) => {
          if (mapTarget === 'dropoff') app.patchBooking({ dropoff: place });
          else if (mapTarget === 'driverStart') app.patchDriverStart(place);
          else app.patchBooking({ pickup: place });
          setMapTarget(null);
          setPickTarget(null);
          setPlaceQuery('');
          say('Location updated');
        }}
      />
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const p = usePalette();
  return (
    <View style={{ marginBottom: space(6) }}>
      <Label style={{ color: p.faint, marginBottom: space(3) }}>{title}</Label>
      {children}
    </View>
  );
}

function Choice({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const p = usePalette();
  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.95}
      style={{
        paddingHorizontal: space(4),
        height: space(11),
        borderRadius: radius.pill,
        justifyContent: 'center',
        backgroundColor: active ? p.lime : p.surface,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: active ? p.lime : p.line,
      }}
    >
      <Text
        style={[
          t.label,
          { color: active ? p.limeInk : p.dim, fontFamily: font.medium },
        ]}
      >
        {label}
      </Text>
    </PressableScale>
  );
}

function Field({
  label,
  value,
  onChange,
  keyboardType,
  placeholder,
  autoCapitalize,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  keyboardType?: 'default' | 'number-pad';
  placeholder?: string;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
}) {
  const p = usePalette();
  return (
    <View style={{ flex: 1, marginTop: space(3) }}>
      <Label style={{ color: p.faint, marginBottom: space(1) }}>{label}</Label>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType={keyboardType}
        placeholder={placeholder}
        placeholderTextColor={p.faint}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        style={{
          backgroundColor: p.surface,
          borderRadius: radius.sm,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: p.line,
          color: p.text,
          height: 48,
          paddingHorizontal: space(3),
          ...t.body,
          ...numeric,
        }}
      />
    </View>
  );
}

function Toggle({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const p = usePalette();
  const reduced = useReducedMotion();
  const x = useSharedValue(value ? 20 : 0);

  useEffect(() => {
    const target = value ? 20 : 0;
    x.value = reduced ? target : withSpring(target, spring.snappy);
  }, [reduced, value, x]);

  const thumb = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }],
  }));

  return (
    <Pressable
      onPress={() => onChange(!value)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: space(3),
      }}
    >
      <View style={{ flex: 1, paddingRight: space(3) }}>
        <Text style={[t.body, { color: p.text }]}>{label}</Text>
        {hint ? <Text style={[t.label, { color: p.faint }]}>{hint}</Text> : null}
      </View>
      <View
        style={{
          width: space(12),
          height: space(7),
          borderRadius: radius.pill,
          backgroundColor: value ? p.lime : p.line,
          padding: 3,
          justifyContent: 'center',
        }}
      >
        <Animated.View
          style={[
            thumb,
            {
              width: 22,
              height: 22,
              borderRadius: radius.pill,
              backgroundColor: value ? p.limeInk : p.faint,
            },
          ]}
        />
      </View>
    </Pressable>
  );
}

function TapRow({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  const p = usePalette();
  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.985}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: space(3),
      }}
    >
      <View style={{ flex: 1, paddingRight: space(3) }}>
        <Label style={{ color: p.faint }}>{label}</Label>
        <Text style={[t.body, { color: p.text, marginTop: 2 }]} numberOfLines={1}>
          {value}
        </Text>
      </View>
      <Feather name="chevron-right" size={18} color={p.faint} />
    </PressableScale>
  );
}
