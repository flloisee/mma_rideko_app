import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MapPicker } from '../components/MapPicker';
import { Button, Label, Screen } from '../components/ui';
import { searchPlaces } from '../data/region';
import type { DriverPhase, Place, Role } from '../lib/types';
import { lan, lanUrl } from '../net/lan';
import { useApp } from '../store/useApp';
import { font, numeric, radius, space, type as t, usePalette } from '../theme';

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
            <Label tone={p.lime}>CREW</Label>
            <Text style={[t.title, { color: p.text }]}>Setup</Text>
          </View>
          <Pressable onPress={() => router.back()} hitSlop={12}>
            <MaterialIcons name="close" size={26} color={p.dim} />
          </Pressable>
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
        <Section title="THIS PHONE">
          <View style={{ flexDirection: 'row', gap: space(2) }}>
            <Choice label="Driver" active={app.role === 'driver'} onPress={() => chooseRole('driver')} />
            <Choice label="Rider" active={app.role === 'rider'} onPress={() => chooseRole('rider')} />
          </View>
          <View style={{ flexDirection: 'row', gap: space(2), marginTop: space(2) }}>
            <Choice label="Night" active={app.palette === 'night'} onPress={() => app.setPalette('night')} />
            <Choice label="Day" active={app.palette === 'day'} onPress={() => app.setPalette('day')} />
          </View>
        </Section>

        <Section title="ROUTE">
          <TapRow
            label="PICKUP"
            value={app.booking.pickup.name}
            onPress={() => {
              setPickTarget('pickup');
              setPlaceQuery('');
            }}
          />
          <TapRow
            label="DROP-OFF"
            value={app.booking.dropoff.name}
            onPress={() => {
              setPickTarget('dropoff');
              setPlaceQuery('');
            }}
          />
          <TapRow
            label="DRIVER START"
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
                  height: 46,
                  paddingHorizontal: space(3),
                  ...t.body,
                }}
              />
              <Button
                title="Pick on map"
                variant="quiet"
                style={{ marginTop: space(2), height: 44 }}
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
              label="FARE"
              value={String(app.booking.fare)}
              keyboardType="number-pad"
              onChange={(v) => app.patchBooking({ fare: Number(v.replace(/\D/g, '')) || 0 })}
            />
            <Field
              label="TRIP FARE"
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
            label="PASSENGER"
            value={app.booking.passenger}
            onChange={(v) => app.patchBooking({ passenger: v })}
          />
        </Section>

        <Section title="LOCATION">
          <Toggle
            label="Use device GPS"
            hint="Off spoofs with the Crew pickup / driver start"
            value={app.gps}
            onChange={app.setGps}
          />
        </Section>

        <Section title="LAN LINK">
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
            label="SERVER"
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

        <Section title="DRIVER">
          <Field label="NAME" value={app.driver.name} onChange={(v) => app.patchDriver({ name: v })} />
          <Field
            label="VEHICLE"
            value={app.driver.vehicle}
            onChange={(v) => app.patchDriver({ vehicle: v })}
          />
          <Field label="PLATE" value={app.driver.plate} onChange={(v) => app.patchDriver({ plate: v })} />
          <View style={{ flexDirection: 'row', gap: space(2) }}>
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

        <Section title="JUMP TO STATE">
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

        <Section title="TAKE">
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

        <Section title="CONTINUITY">
          <View style={{ flexDirection: 'row', gap: space(2) }}>
            <Button
              title="Copy setup"
              variant="quiet"
              style={{ flex: 1, height: 48 }}
              onPress={async () => {
                await Clipboard.setStringAsync(app.exportSession());
                say('Setup copied');
              }}
            />
            <Button
              title="Paste setup"
              variant="quiet"
              style={{ flex: 1, height: 48 }}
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
            style={{ marginTop: space(3), height: 48 }}
            onPress={() => {
              app.resetTake();
              say('Reset');
            }}
          />
        </Section>

        <Text style={[t.label, { color: p.faint, marginTop: space(4), textAlign: 'center' }]}>
          Map data © OpenStreetMap contributors
        </Text>
        {notice ? (
          <Text style={[t.label, { color: p.lime, marginTop: space(2), textAlign: 'center' }]}>
            {notice}
          </Text>
        ) : null}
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
      <Text style={[t.micro, { color: p.faint, fontFamily: font.medium, marginBottom: space(3) }]}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function Choice({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        paddingHorizontal: space(4),
        height: 42,
        borderRadius: radius.pill,
        justifyContent: 'center',
        backgroundColor: active ? p.lime : p.surface,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: active ? p.lime : p.line,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text
        style={[
          t.label,
          { color: active ? p.limeInk : p.dim, fontFamily: font.medium },
        ]}
      >
        {label}
      </Text>
    </Pressable>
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
      <Text style={[t.micro, { color: p.faint, fontFamily: font.medium, marginBottom: 4 }]}>
        {label}
      </Text>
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
          height: 46,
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
      <View>
        <Text style={[t.body, { color: p.text }]}>{label}</Text>
        {hint ? <Text style={[t.label, { color: p.faint }]}>{hint}</Text> : null}
      </View>
      <View
        style={{
          width: 48,
          height: 28,
          borderRadius: 14,
          backgroundColor: value ? p.lime : p.raised,
          padding: 3,
          alignItems: value ? 'flex-end' : 'flex-start',
        }}
      >
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: value ? p.limeInk : p.faint }} />
      </View>
    </Pressable>
  );
}

function TapRow({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: space(3),
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <View>
        <Text style={[t.micro, { color: p.faint, fontFamily: font.medium }]}>{label}</Text>
        <Text style={[t.body, { color: p.text, marginTop: 2 }]} numberOfLines={1}>
          {value}
        </Text>
      </View>
      <MaterialIcons name="chevron-right" size={20} color={p.faint} />
    </Pressable>
  );
}
