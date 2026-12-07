import Feather from '@expo/vector-icons/Feather';
import { useEffect, useMemo, useState, type ComponentProps } from 'react';
import {
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Attribution, Avatar, PinRow, Rating, TurnBanner, Wordmark } from '../components/ride';
import { Button, Divider, Label, Pill, PressableScale, Screen, Sheet } from '../components/ui';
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
  const { height: screenH } = useWindowDimensions();
  const [sheetH, setSheetH] = useState(0);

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

  const visibleAnchorY = useMemo(() => {
    if (!sheetH || !screenH) return 0.4;
    const topChrome = insets.top + 52;
    const mid = (topChrome + (screenH - sheetH)) / 2;
    return Math.max(0.25, Math.min(0.55, mid / screenH));
  }, [insets.top, screenH, sheetH]);

  const camera = useMemo(() => {
    if (navPos) {
      return { lat: navPos.lat, lon: navPos.lon, zoom: 16.2, bearing: navPos.bearing, pitch: 40 };
    }
    if (phase === 'home' || phase === 'search' || phase === 'options' || phase === 'matching') {
      return { lat: here.lat, lon: here.lon, zoom: 14.6, bearing: 0, pitch: 0, anchorY: visibleAnchorY };
    }
    if (phase === 'receipt' || phase === 'rate') {
      return {
        lat: booking.dropoff.lat,
        lon: booking.dropoff.lon,
        zoom: 14.5,
        bearing: 0,
        pitch: 0,
        anchorY: visibleAnchorY,
      };
    }
    return { lat: here.lat, lon: here.lon, zoom: 14.6, bearing: 0, pitch: 0, anchorY: visibleAnchorY };
  }, [navPos, phase, booking, here, visibleAnchorY]);

  const route = useMemo(() => {
    if (phase === 'arriving') return routeLine(approach.route);
    if (phase === 'inTrip' || phase === 'receipt') return routeLine(trip.route);
    if (phase === 'options' || phase === 'matching') return routeLine(trip.route);
    return null;
  }, [phase, approach.route, trip.route]);

  const car = navPos ? { lat: navPos.lat, lon: navPos.lon, bearing: navPos.bearing } : null;
  const userLocation =
    phase === 'home' || phase === 'matching' || phase === 'arriving'
      ? { lat: here.lat, lon: here.lon }
      : null;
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
              <Feather name="search" size={18} color={p.dim} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search a place or street"
                placeholderTextColor={p.faint}
                autoFocus
                style={[t.body, { color: p.text, flex: 1, height: space(12), marginLeft: space(2) }]}
              />
            </View>
            <Button
              title="Pick on map"
              variant="quiet"
              style={{ marginTop: space(3) }}
              icon={<Feather name="map" size={18} color={p.text} />}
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
                icon="navigation"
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
                icon="truck"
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
        userLocation={userLocation}
        car={car}
      />

      <View style={{ position: 'absolute', top: insets.top + space(3), left: space(5), right: space(5) }}>
        {phase === 'inTrip' ? (
          <TurnBanner step={nextStep} distance={nextStep && navPos ? Math.max(0, nextStep.at - navPos.metres) : 0} />
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Wordmark />
            <Pill>Rider</Pill>
          </View>
        )}
      </View>

      <View
        onLayout={(e) => setSheetH(e.nativeEvent.layout.height)}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}
      >
        {phase === 'home' ? (
          <Sheet key="home" style={{ paddingBottom: insets.bottom + space(4) }}>
            <Label>Going to</Label>
            <Text style={[t.head, { color: p.text, marginTop: space(1) }]} numberOfLines={1}>
              {booking.dropoff.name}
            </Text>
            <Button
              title="Where to?"
              style={{ marginTop: space(4) }}
              icon={<Feather name="search" size={18} color={p.limeInk} />}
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
          <Sheet key="matching" style={{ paddingBottom: insets.bottom + space(4) }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={[t.title, { color: p.text }]}>Finding you a driver</Text>
              <Pill tone="lime" dot>Searching</Pill>
            </View>
            <Text style={[t.body, { color: p.dim, marginTop: space(2) }]}>
              Matching you with the nearest RideKo rider.
            </Text>
            <Button
              title="Cancel"
              variant="ghost"
              style={{ marginTop: space(5) }}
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
          <Sheet key="arriving" style={{ paddingBottom: insets.bottom + space(4) }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View>
                <Label tone={p.lime}>Driver on the way</Label>
                <Text style={[t.title, { color: p.text, marginTop: space(1), ...numeric }]}>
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
                <Text style={[t.label, { color: p.dim, marginTop: 2 }]}>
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
          <Sheet key="inTrip" style={{ paddingBottom: insets.bottom + space(4) }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Label>Heading to</Label>
                <Text style={[t.head, { color: p.text, marginTop: space(1) }]} numberOfLines={1}>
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
          <Sheet key="receipt" style={{ paddingBottom: insets.bottom + space(4) }}>
            <Label tone={p.lime}>Trip complete</Label>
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
          <Sheet key="rate" style={{ paddingBottom: insets.bottom + space(4) }}>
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
                <PressableScale
                  key={i}
                  accessibilityRole="button"
                  accessibilityLabel={`${i + 1} stars`}
                  scaleTo={0.9}
                  onPress={() => {
                    tapFeedback();
                    setRating(i + 1);
                  }}
                  style={{ width: space(11), height: space(11), alignItems: 'center', justifyContent: 'center' }}
                >
                  <Feather
                    name="star"
                    size={26}
                    color={i < rating ? p.lime : p.faint}
                  />
                </PressableScale>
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
      <Feather name="map-pin" size={18} color={p.faint} />
      <View style={{ marginLeft: space(3), flex: 1 }}>
        <Text style={[t.body, { color: p.text }]} numberOfLines={1}>
          {place.name}
        </Text>
        <Text style={[t.label, { color: p.faint, marginTop: 2 }]} numberOfLines={1}>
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
  icon: ComponentProps<typeof Feather>['name'];
  active: boolean;
  onPress: () => void;
}) {
  const p = usePalette();
  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.985}
      style={{
        borderRadius: radius.lg,
        borderWidth: active ? 1 : StyleSheet.hairlineWidth,
        borderColor: active ? p.lime : p.line,
        backgroundColor: active ? p.limeSoft : p.surface,
        padding: space(4),
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
        <View
          style={{
            width: space(10),
            height: space(10),
            borderRadius: radius.sm,
            backgroundColor: active ? p.surface : p.raised,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Feather name={icon} size={18} color={p.lime} />
        </View>
        <View style={{ marginLeft: space(3), flex: 1 }}>
          <Text style={[t.body, { color: p.text, fontWeight: '600' }]}>{title}</Text>
          <Text style={[t.label, { color: p.dim, marginTop: 2 }]}>{note}</Text>
        </View>
      </View>
      <Text style={[t.head, { color: p.text, ...numeric }]}>{formatPeso(fare)}</Text>
    </PressableScale>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: space(2) }}>
      <Text style={[t.body, { color: p.dim }]}>{label}</Text>
      <Text style={[t.body, { color: p.text, ...numeric }]}>{value}</Text>
    </View>
  );
}
