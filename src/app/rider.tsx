import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useEffect, useMemo, useState, type ComponentProps } from 'react';
import { Animated, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Attribution, Avatar, PinRow, Rating, TurnBanner, Wordmark } from '../components/ride';
import { Button, Divider, Label, Pill, Screen, Sheet } from '../components/ui';
import { MapPicker } from '../components/MapPicker';
import { searchPlaces } from '../data/region';
import { playCue, successFeedback, tapFeedback, speak } from '../lib/feedback';
import type { Place } from '../lib/types';
import { nearbyPlace, useDevicePlace } from '../lib/useDevicePlace';
import { MapSurface, type MapPin } from '../map/MapSurface';
import { lan } from '../net/lan';
import { formatEta, formatKm, formatPeso } from '../nav/geo';
import { routeLine } from '../nav/graph';
import { useNavSim, useRoute } from '../sim/useNavSim';
import { useApp } from '../store/useApp';
import { numeric, radius, space, type as t, usePalette } from '../theme';

export default function RiderScreen() {
  const p = usePalette();
  const night = useApp((s) => s.palette) !== 'day';
  const insets = useSafeAreaInsets();

  const phase = useApp((s) => s.riderPhase);
  const setPhase = useApp((s) => s.setRiderPhase);
  const booking = useApp((s) => s.booking);
  const driver = useApp((s) => s.driver);
  const patchBooking = useApp((s) => s.patchBooking);
  const driverHere = useApp((s) => s.driverHere);
  const setDriverHere = useApp((s) => s.setDriverHere);
  const gps = useApp((s) => s.gps);
  const lanStatus = useApp((s) => s.lanStatus);
  const speed = useApp((s) => s.speed);

  const [query, setQuery] = useState('');
  const [option, setOption] = useState<'bike' | 'car'>('bike');
  const [picking, setPicking] = useState(false);
  const [rating, setRating] = useState(5);

  // The rider's own position, not the script's coffee shop. The simulated
  // driver starts a short drive away so the "on the way" card has a countdown.
  const here = useDevicePlace(booking.pickup, gps);
  // The real accepting driver's start when linked, otherwise a simulated one a
  // short drive away so the "on the way" card has a countdown.
  const driverFrom = useMemo(
    () => driverHere ?? nearbyPlace(here, 1500, 210),
    [driverHere, here],
  );

  // Both phones plan from the same two points, so the ETA and line agree.
  const approach = useRoute(driverFrom, booking.pickup);
  const trip = useRoute(here, booking.dropoff);

  const approachSim = useNavSim(phase === 'arriving' ? approach.route : null, {
    playing: phase === 'arriving',
    speed,
  });
  const tripSim = useNavSim(phase === 'inTrip' ? trip.route : null, {
    playing: phase === 'inTrip',
    speed,
  });

  useEffect(() => {
    // With a live host laptop, the booking waits for a real acceptance. The
    // two-second auto-match stays for solo/offline takes.
    if (phase !== 'matching' || lanStatus === 'online') return;
    const id = setTimeout(() => setPhase('arriving'), 2600);
    return () => clearTimeout(id);
  }, [phase, lanStatus, setPhase]);

  useEffect(() => {
    if (phase === 'arriving') playCue('accept');
  }, [phase]);

  useEffect(() => {
    if (phase === 'inTrip' && tripSim?.done) {
      playCue('complete');
      setPhase('receipt');
    }
  }, [phase, tripSim?.done, setPhase]);

  const results = useMemo(() => (query.trim() ? searchPlaces(query, 7) : searchPlaces('', 7)), [query]);

  const navPos = phase === 'arriving' ? approachSim : phase === 'inTrip' ? tripSim : null;
  const navRoute = phase === 'arriving' ? approach.route : phase === 'inTrip' ? trip.route : null;

  const nextStep = useMemo(() => {
    if (!navRoute || !navPos) return null;
    return navRoute.steps.find((s) => s.at > navPos.metres + 5) ?? navRoute.steps.at(-1) ?? null;
  }, [navRoute, navPos]);

  const spoken = nextStep?.instruction;
  useEffect(() => {
    if (phase === 'inTrip' && spoken) speak(spoken);
  }, [phase, spoken]);

  const pins = useMemo<MapPin[]>(() => {
    if (phase === 'inTrip' || phase === 'receipt')
      return [{ lat: booking.dropoff.lat, lon: booking.dropoff.lon, kind: 'dropoff' }];
    if (phase === 'arriving') return [{ lat: here.lat, lon: here.lon, kind: 'pickup' }];
    return [];
  }, [phase, booking, here]);

  const camera = useMemo(() => {
    if (navPos) {
      return { lat: navPos.lat, lon: navPos.lon, zoom: 16.2, bearing: navPos.bearing, pitch: 40 };
    }
    if (phase === 'home' || phase === 'search' || phase === 'options' || phase === 'matching') {
      return { lat: here.lat, lon: here.lon, zoom: 14.6, bearing: 0, pitch: 0 };
    }
    if (phase === 'receipt' || phase === 'rate') {
      return { lat: booking.dropoff.lat, lon: booking.dropoff.lon, zoom: 14.5, bearing: 0, pitch: 0 };
    }
    return { lat: here.lat, lon: here.lon, zoom: 14.6, bearing: 0, pitch: 0 };
  }, [navPos, phase, booking, here]);

  const route = useMemo(() => {
    if (phase === 'arriving') return routeLine(approach.route);
    if (phase === 'inTrip' || phase === 'receipt') return routeLine(trip.route);
    if (phase === 'options' || phase === 'matching') return routeLine(trip.route);
    return null;
  }, [phase, approach.route, trip.route]);

  const car = navPos ? { lat: navPos.lat, lon: navPos.lon, bearing: navPos.bearing } : null;
  const km = trip.route?.km ?? booking.km;
  const minutes = trip.route?.minutes ?? booking.etaMin;

  if (phase === 'search' || phase === 'options') {
    return (
      <Screen>
        <View style={{ paddingTop: insets.top + space(3), paddingHorizontal: space(5) }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Button
              title="Back"
              variant="ghost"
              style={{ paddingHorizontal: space(4) }}
              onPress={() => {
                tapFeedback();
                setPhase('home');
              }}
            />
            <Wordmark />
          </View>
        </View>

        {phase === 'search' ? (
          <View style={{ flex: 1, paddingHorizontal: space(5), paddingTop: space(5) }}>
            <Text style={[t.title, { color: p.text }]}>Where to?</Text>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: p.surface,
                borderRadius: radius.md,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: p.line,
                paddingHorizontal: space(4),
                marginTop: space(4),
              }}
            >
              <MaterialIcons name="search" size={20} color={p.dim} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search a place or street"
                placeholderTextColor={p.faint}
                autoFocus
                style={[t.body, { color: p.text, flex: 1, height: 48, marginLeft: space(2) }]}
              />
            </View>
            <Button
              title="Pick on map"
              variant="quiet"
              style={{ marginTop: space(3) }}
              icon={<MaterialIcons name="map" size={20} color={p.text} />}
              onPress={() => {
                tapFeedback();
                Keyboard.dismiss();
                setPicking(true);
              }}
            />
            <ScrollView style={{ marginTop: space(4) }} keyboardShouldPersistTaps="handled">
              {results.map((place) => (
                <PlaceRow
                  key={place.id}
                  place={place}
                  onPress={() => {
                    tapFeedback();
                    patchBooking({ dropoff: place });
                    setQuery('');
                    setPhase('options');
                  }}
                />
              ))}
            </ScrollView>
          </View>
        ) : (
          <View style={{ flex: 1, paddingHorizontal: space(5), paddingTop: space(5) }}>
            <Text style={[t.title, { color: p.text }]}>Choose a ride</Text>
            <PinRow kind="pickup" title={here.name} subtitle={here.area} />
            <PinRow kind="dropoff" title={booking.dropoff.name} subtitle={booking.dropoff.area} last />
            <View style={{ marginTop: space(5), gap: space(3) }}>
              <OptionRow
                title="RideKo Bike"
                note={`${formatEta(minutes)} • ${formatKm(km * 1000)}`}
                fare={booking.fare}
                icon="two-wheeler"
                active={option === 'bike'}
                onPress={() => {
                  tapFeedback();
                  setOption('bike');
                }}
              />
              <OptionRow
                title="RideKo Car"
                note={`${formatEta(minutes + 4)} • ${formatKm(km * 1000)}`}
                fare={Math.round(booking.fare * 1.35)}
                icon="directions-car"
                active={option === 'car'}
                onPress={() => {
                  tapFeedback();
                  setOption('car');
                }}
              />
            </View>
            <View style={{ flex: 1 }} />
            <Button
              title={`Confirm ${formatPeso(option === 'bike' ? booking.fare : Math.round(booking.fare * 1.35))}`}
              style={{ marginBottom: insets.bottom + space(4) }}
              onPress={() => {
                successFeedback();
                // The booking carries the rider's real pickup, so the driver
                // phone shows the same place the rider is standing on.
                const confirmed = {
                  ...booking,
                  pickup: here,
                  km,
                  etaMin: Math.round(minutes),
                };
                patchBooking(confirmed);
                setDriverHere(null);
                lan.book(confirmed);
                setPhase('matching');
              }}
            />
          </View>
        )}

        <MapPicker
          visible={picking}
          initial={booking.dropoff}
          night={night}
          title="Drop-off"
          onClose={() => setPicking(false)}
          onPick={(place) => {
            patchBooking({ dropoff: place });
            setPicking(false);
            setQuery('');
            setPhase('options');
          }}
        />
      </Screen>
    );
  }

  return (
    <Screen bare>
      <MapSurface
        night={night}
        camera={camera}
        route={route}
        routeProgress={navPos?.progress ?? 1}
        pins={pins}
        car={car}
      />

      <View style={{ position: 'absolute', top: insets.top + 10, left: space(5), right: space(5) }}>
        {phase === 'inTrip' ? (
          <TurnBanner step={nextStep} distance={nextStep && navPos ? Math.max(0, nextStep.at - navPos.metres) : 0} />
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Wordmark />
            <Pill>RIDER</Pill>
          </View>
        )}
      </View>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
        {phase === 'home' ? (
          <Sheet style={{ paddingBottom: insets.bottom + space(4) }}>
            <Label>GOING TO</Label>
            <Text style={[t.head, { color: p.text, marginTop: 4 }]} numberOfLines={1}>
              {booking.dropoff.name}
            </Text>
            <Button
              title="Where to?"
              style={{ marginTop: space(4) }}
              icon={<MaterialIcons name="search" size={20} color={p.limeInk} />}
              onPress={() => {
                tapFeedback();
                setPhase('search');
              }}
            />
            <Divider style={{ marginVertical: space(4) }} />
            <Text style={[t.label, { color: p.faint }]}>
              Pickup • {here.name}
            </Text>
          </Sheet>
        ) : null}

        {phase === 'matching' ? (
          <Sheet style={{ paddingBottom: insets.bottom + space(4) }}>
            <Text style={[t.title, { color: p.text }]}>Finding you a driver</Text>
            <Text style={[t.body, { color: p.dim, marginTop: space(3) }]}>
              Matching you with the nearest RideKo rider.
            </Text>
            <MatchingDots />
            <Button
              title="Cancel"
              variant="ghost"
              style={{ marginTop: space(4) }}
              onPress={() => {
                tapFeedback();
                setDriverHere(null);
                lan.cancel();
                setPhase('home');
              }}
            />
          </Sheet>
        ) : null}

        {phase === 'arriving' ? (
          <Sheet style={{ paddingBottom: insets.bottom + space(4) }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View>
                <Label tone={p.lime}>DRIVER ON THE WAY</Label>
                <Text style={[t.title, { color: p.text, marginTop: 4, ...numeric }]}>
                  {formatEta(
                    approachSim
                      ? approachSim.remaining / 8.3 / 60
                      : (approach.route?.minutes ?? 3),
                  )}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Label tone={p.faint}>PIN</Label>
                <Text style={[t.head, { color: p.text, letterSpacing: 6, ...numeric }]}>{booking.pin}</Text>
              </View>
            </View>
            <Divider style={{ marginVertical: space(4) }} />
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Avatar name={driver.name} />
              <View style={{ flex: 1, marginLeft: space(3) }}>
                <Text style={[t.body, { color: p.text, fontWeight: '600' }]}>{driver.name}</Text>
                <Text style={[t.label, { color: p.dim, marginTop: 1 }]}>
                  {driver.vehicle} • {driver.plate}
                </Text>
              </View>
              <Rating value={driver.rating} />
            </View>
            <Button
              title="I'm in the vehicle"
              style={{ marginTop: space(4) }}
              onPress={() => {
                successFeedback();
                lan.ride('inTrip');
                setPhase('inTrip');
              }}
            />
          </Sheet>
        ) : null}

        {phase === 'inTrip' ? (
          <Sheet style={{ paddingBottom: insets.bottom + space(4) }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Label>HEADING TO</Label>
                <Text style={[t.head, { color: p.text, marginTop: 4 }]} numberOfLines={1}>
                  {booking.dropoff.name}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', marginLeft: space(4) }}>
                <Text style={[t.title, { color: p.lime, ...numeric }]}>
                  {formatEta(tripSim ? tripSim.remaining / 8.3 / 60 : minutes)}
                </Text>
                <Text style={[t.label, { color: p.dim, ...numeric }]}>
                  {formatKm(tripSim ? tripSim.remaining : km * 1000)}
                </Text>
              </View>
            </View>
            <Divider style={{ marginVertical: space(4) }} />
            <Button
              title="End trip"
              variant="ghost"
              onPress={() => {
                playCue('complete');
                lan.ride('complete');
                setPhase('receipt');
              }}
            />
          </Sheet>
        ) : null}

        {phase === 'receipt' ? (
          <Sheet style={{ paddingBottom: insets.bottom + space(4) }}>
            <Label tone={p.lime}>TRIP COMPLETE</Label>
            <Text style={[t.hero, { color: p.text, marginTop: space(2), ...numeric }]}>
              {formatPeso(booking.tripFare)}
            </Text>
            <Divider style={{ marginVertical: space(4) }} />
            <Line label="Ride fare" value={formatPeso(booking.tripFare)} />
            <Line label="Distance" value={`${km.toFixed(1)} km`} />
            <Line label="Payment" value="Cash" />
            <Divider style={{ marginVertical: space(4) }} />
            <Button
              title="Rate your driver"
              onPress={() => {
                tapFeedback();
                setPhase('rate');
              }}
            />
          </Sheet>
        ) : null}

        {phase === 'rate' ? (
          <Sheet style={{ paddingBottom: insets.bottom + space(4) }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Avatar name={driver.name} />
              <View style={{ marginLeft: space(3) }}>
                <Text style={[t.body, { color: p.text, fontWeight: '600' }]}>{driver.name}</Text>
                <Text style={[t.label, { color: p.dim }]}>{driver.vehicle}</Text>
              </View>
            </View>
            <Text style={[t.head, { color: p.text, marginTop: space(5) }]}>
              How was your ride?
            </Text>
            <View style={{ flexDirection: 'row', gap: space(2), marginTop: space(2) }}>
              {[0, 1, 2, 3, 4].map((i) => (
                <Pressable
                  key={i}
                  accessibilityRole="button"
                  accessibilityLabel={`${i + 1} stars`}
                  onPress={() => {
                    tapFeedback();
                    setRating(i + 1);
                  }}
                  style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
                >
                  <MaterialIcons
                    name={i < rating ? 'star' : 'star-border'}
                    size={32}
                    color={i < rating ? p.lime : p.faint}
                  />
                </Pressable>
              ))}
            </View>
            <Button
              title="Submit"
              style={{ marginTop: space(5) }}
              onPress={() => {
                successFeedback();
                setRating(5);
                setPhase('home');
              }}
            />
          </Sheet>
        ) : null}
      </View>

      <Attribution />
    </Screen>
  );
}

function PlaceRow({ place, onPress }: { place: Place; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        paddingVertical: space(3),
        opacity: pressed ? 0.6 : 1,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: p.line,
        flexDirection: 'row',
        alignItems: 'center',
      })}
    >
      <MaterialIcons name="place" size={18} color={p.faint} />
      <View style={{ marginLeft: space(3), flex: 1 }}>
        <Text style={[t.body, { color: p.text }]} numberOfLines={1}>
          {place.name}
        </Text>
        <Text style={[t.label, { color: p.faint, marginTop: 1 }]} numberOfLines={1}>
          {place.area}
        </Text>
      </View>
    </Pressable>
  );
}

function OptionRow({
  title,
  note,
  fare,
  icon,
  active,
  onPress,
}: {
  title: string;
  note: string;
  fare: number;
  icon: ComponentProps<typeof MaterialIcons>['name'];
  active: boolean;
  onPress: () => void;
}) {
  const p = usePalette();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        borderRadius: radius.md,
        borderWidth: active ? 1 : StyleSheet.hairlineWidth,
        borderColor: active ? p.lime : p.line,
        backgroundColor: active ? p.limeSoft : p.surface,
        padding: space(4),
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: radius.md,
            backgroundColor: active ? p.surface : p.raised,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <MaterialIcons name={icon} size={20} color={p.lime} />
        </View>
        <View style={{ marginLeft: space(3), flex: 1 }}>
          <Text style={[t.body, { color: p.text, fontWeight: '600' }]}>{title}</Text>
          <Text style={[t.label, { color: p.dim, marginTop: 2 }]}>{note}</Text>
        </View>
      </View>
      <Text style={[t.head, { color: p.text, ...numeric }]}>{formatPeso(fare)}</Text>
    </Pressable>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}>
      <Text style={[t.body, { color: p.dim }]}>{label}</Text>
      <Text style={[t.body, { color: p.text, ...numeric }]}>{value}</Text>
    </View>
  );
}

function MatchingDots() {
  const p = usePalette();
  const values = useMemo(() => [0, 1, 2].map(() => new Animated.Value(0.25)), []);

  useEffect(() => {
    // Each dot loops on its own offset start so the three read as one travelling pulse.
    const stops = values.map((v, i) => {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(v, { toValue: 1, duration: 420, useNativeDriver: true }),
          Animated.timing(v, { toValue: 0.25, duration: 420, useNativeDriver: true }),
        ]),
      );
      const id = setTimeout(() => loop.start(), i * 140);
      return () => {
        clearTimeout(id);
        loop.stop();
      };
    });
    return () => stops.forEach((stop) => stop());
  }, [values]);

  return (
    <View style={{ flexDirection: 'row', gap: space(2), marginTop: space(5) }}>
      {values.map((v, i) => (
        <Animated.View
          key={i}
          style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: p.lime, opacity: v }}
        />
      ))}
    </View>
  );
}
