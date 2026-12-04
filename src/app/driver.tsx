import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Attribution, Avatar, PinRow, Rating, TurnBanner, Wordmark } from '../components/ride';
import { Button, Divider, Label, Pill, Screen, Sheet } from '../components/ui';
import { playCue, speak, successFeedback, tapFeedback } from '../lib/feedback';
import { useDevicePlace } from '../lib/useDevicePlace';
import { MapSurface, type MapPin } from '../map/MapSurface';
import { lan } from '../net/lan';
import { formatEta, formatKm, formatPeso } from '../nav/geo';
import { routeLine } from '../nav/graph';
import { useNavSim, useRoute } from '../sim/useNavSim';
import { useApp } from '../store/useApp';
import { font, numeric, space, type, usePalette } from '../theme';

/** A take can run several minutes; the crew can jump to expired anyway. */
const REQUEST_MS = 240_000;

export default function DriverScreen() {
  const p = usePalette();
  const night = useApp((s) => s.palette) !== 'day';
  const insets = useSafeAreaInsets();

  const phase = useApp((s) => s.driverPhase);
  const setPhase = useApp((s) => s.setDriverPhase);
  const booking = useApp((s) => s.booking);
  const driver = useApp((s) => s.driver);
  const driverStart = useApp((s) => s.driverStart);
  const gps = useApp((s) => s.gps);
  const lanStatus = useApp((s) => s.lanStatus);
  const frozen = useApp((s) => s.frozen);
  const speed = useApp((s) => s.speed);

  const start = useDevicePlace(driverStart, gps);
  const toPickup = useRoute(start, booking.pickup);
  const trip = useRoute(booking.pickup, booking.dropoff);

  const pickupSim = useNavSim(phase === 'toPickup' ? toPickup.route : null, {
    playing: phase === 'toPickup',
    speed,
  });
  const tripSim = useNavSim(phase === 'inTrip' ? trip.route : null, {
    playing: phase === 'inTrip',
    speed,
  });

  // The request card expires on its own only when the operator has not frozen
  // the take and no LAN session is deciding the request's fate.
  useEffect(() => {
    if (phase !== 'request' || frozen || lanStatus === 'online') return;
    const id = setTimeout(() => setPhase('expired'), REQUEST_MS);
    return () => clearTimeout(id);
  }, [phase, frozen, lanStatus, setPhase]);

  useEffect(() => {
    if (phase === 'request') playCue('request');
    if (phase === 'complete') playCue('complete');
  }, [phase]);

  useEffect(() => {
    if (phase === 'toPickup' && pickupSim?.done) setPhase('atPickup');
  }, [phase, pickupSim?.done, setPhase]);

  useEffect(() => {
    if (phase === 'inTrip' && tripSim?.done) setPhase('complete');
  }, [phase, tripSim?.done, setPhase]);

  const activeRoute = phase === 'toPickup' ? toPickup.route : phase === 'inTrip' ? trip.route : null;
  const navPos = phase === 'toPickup' ? pickupSim : phase === 'inTrip' ? tripSim : null;

  const nextStep = useMemo(() => {
    if (!activeRoute || !navPos) return null;
    const next = activeRoute.steps.find((s) => s.at > navPos.metres + 5);
    return next ?? activeRoute.steps[activeRoute.steps.length - 1] ?? null;
  }, [activeRoute, navPos]);

  const pins = useMemo<MapPin[]>(() => {
    if (phase === 'request') return [{ lat: booking.pickup.lat, lon: booking.pickup.lon, kind: 'pickup' }];
    if (phase === 'toPickup' || phase === 'atPickup')
      return [{ lat: booking.pickup.lat, lon: booking.pickup.lon, kind: 'pickup' }];
    if (phase === 'inTrip' || phase === 'complete')
      return [{ lat: booking.dropoff.lat, lon: booking.dropoff.lon, kind: 'dropoff' }];
    return [];
  }, [phase, booking]);

  const camera = useMemo(() => {
    if (navPos) {
      return {
        lat: navPos.lat,
        lon: navPos.lon,
        zoom: 16.3,
        bearing: navPos.bearing,
        pitch: 44,
      };
    }
    if (phase === 'request' || phase === 'toPickup') {
      const mid = {
        lat: (start.lat + booking.pickup.lat) / 2,
        lon: (start.lon + booking.pickup.lon) / 2,
      };
      return { ...mid, zoom: 13.4, bearing: 0, pitch: 0 };
    }
    if (phase === 'atPickup') {
      return { lat: booking.pickup.lat, lon: booking.pickup.lon, zoom: 16.2, bearing: 0, pitch: 20 };
    }
    if (phase === 'complete') {
      return { lat: booking.dropoff.lat, lon: booking.dropoff.lon, zoom: 15.6, bearing: 0, pitch: 0 };
    }
    return { lat: start.lat, lon: start.lon, zoom: 15.1, bearing: 0, pitch: 0 };
  }, [navPos, phase, booking, start]);

  const car = navPos ? { lat: navPos.lat, lon: navPos.lon, bearing: navPos.bearing } : null;
  const dead = phase === 'offline' || phase === 'expired';
  const navigating = phase === 'toPickup' || phase === 'inTrip';

  const distanceToTurn = nextStep && navPos ? Math.max(0, nextStep.at - navPos.metres) : 0;
  const spoken = nextStep?.instruction;
  useEffect(() => {
    if (navigating && spoken) speak(spoken);
  }, [navigating, spoken]);

  const route = useMemo(() => {
    if (phase === 'request') return routeLine(toPickup.route);
    if (phase === 'toPickup') return routeLine(toPickup.route);
    if (phase === 'inTrip' || phase === 'complete') return routeLine(trip.route);
    return null;
  }, [phase, toPickup.route, trip.route]);

  const fare = booking.fare;

  return (
    <Screen bare>
      <MapSurface
        night={night}
        camera={camera}
        route={route}
        routeProgress={navPos?.progress ?? 1}
        pins={pins}
        car={car}
        gray={dead}
      />

      {dead ? <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(6,8,10,0.45)' }]} /> : null}

      {/* top chrome */}
      <View style={{ position: 'absolute', top: insets.top + 10, left: space(5), right: space(5) }}>
        {navigating ? (
          <TurnBanner step={nextStep} distance={distanceToTurn} />
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Wordmark />
            <Pill tone={phase === 'offline' ? 'plain' : 'lime'}>
              {phase === 'offline' ? 'OFFLINE' : phase === 'waiting' ? 'ONLINE' : 'ON A TRIP'}
            </Pill>
          </View>
        )}
      </View>

      {/* bottom sheet */}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
        {phase === 'waiting' ? (
          <Sheet style={{ paddingBottom: insets.bottom + space(4) }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={[type.head, { color: p.text }]}>You&apos;re online</Text>
              <Pill tone="lime">ACCEPTING BOOKINGS</Pill>
            </View>
            <Text style={[type.title, { color: p.dim, marginTop: space(5), fontSize: 22 }]}>
              Naghahanap ng booking...
            </Text>
            <Text style={[type.label, { color: p.faint, marginTop: space(2) }]}>
              Requests appear here. Keep the app open.
            </Text>
            <Divider style={{ marginVertical: space(5) }} />
            <View style={{ flexDirection: 'row' }}>
              <Stat label="TODAY" value={formatPeso(1240)} />
              <Stat label="TRIPS" value="8" />
              <Stat label="RATING" value={driver.rating.toFixed(1)} />
            </View>
          </Sheet>
        ) : null}

        {phase === 'request' ? (
          <Sheet floating style={{ paddingBottom: space(4) }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <Label tone={p.lime}>NEW REQUEST</Label>
                <Text style={[type.body, { color: p.dim, marginTop: 4 }]}>
                  {toPickup.route ? `${formatKm(toPickup.route.km * 1000)} away` : 'Finding route'}
                </Text>
              </View>
              <Text
                style={[
                  type.hero,
                  { color: p.text, fontSize: 38, lineHeight: 40, ...numeric },
                ]}
              >
                {formatPeso(fare)}
              </Text>
            </View>

            <Divider style={{ marginVertical: space(4) }} />
            <PinRow kind="pickup" title={booking.pickup.name} subtitle={booking.pickup.area} />
            <PinRow kind="dropoff" title={booking.dropoff.name} subtitle={booking.dropoff.area} last />
            <Divider style={{ marginVertical: space(4) }} />

            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: space(4) }}>
              <Avatar name={booking.passenger} size={34} />
              <Text style={[type.body, { color: p.text, marginLeft: space(3), flex: 1 }]}>
                {booking.passenger}
              </Text>
              <Rating value={4.8} />
            </View>

            <View style={{ flexDirection: 'row', gap: space(3) }}>
              <Button
                title="Decline"
                variant="ghost"
                style={{ flex: 1 }}
                onPress={() => {
                  tapFeedback();
                  lan.decline();
                  setPhase('waiting');
                }}
              />
              <Button
                title="ACCEPT"
                style={{ flex: 1.6 }}
                onPress={() => {
                  successFeedback();
                  lan.accept(driver, start);
                  setPhase('toPickup');
                }}
              />
            </View>
          </Sheet>
        ) : null}

        {phase === 'toPickup' ? (
          <Sheet style={{ paddingBottom: insets.bottom + space(4) }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View>
                <Label>PICKING UP</Label>
                <Text style={[type.head, { color: p.text, marginTop: 4 }]}>{booking.passenger}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={[type.title, { color: p.lime, ...numeric }]}>
                  {formatEta(
                    pickupSim
                      ? pickupSim.remaining / 8.3 / 60
                      : (toPickup.route?.minutes ?? booking.etaMin),
                  )}
                </Text>
                <Text style={[type.label, { color: p.dim, ...numeric }]}>
                  {formatKm(pickupSim ? pickupSim.remaining : (toPickup.route?.km ?? booking.km) * 1000)}
                </Text>
              </View>
            </View>
            <Divider style={{ marginVertical: space(4) }} />
            <Button
              title="I'm here"
              onPress={() => {
                successFeedback();
                lan.ride('atPickup');
                setPhase('atPickup');
              }}
            />
          </Sheet>
        ) : null}

        {phase === 'atPickup' ? (
          <Sheet style={{ paddingBottom: insets.bottom + space(4) }}>
            <Label tone={p.lime}>AT PICKUP</Label>
            <Text style={[type.head, { color: p.text, marginTop: space(2) }]}>
              Waiting for {booking.passenger}
            </Text>
            <Text style={[type.label, { color: p.dim, marginTop: space(2) }]}>
              {booking.pickup.name}
            </Text>
            <Divider style={{ marginVertical: space(4) }} />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Label>ASK FOR PIN</Label>
              <Text style={[type.title, { color: p.text, letterSpacing: 8, ...numeric }]}>
                {booking.pin}
              </Text>
            </View>
            <Divider style={{ marginVertical: space(4) }} />
            <Button
              title="Start trip"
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
                <Label>DROPPING OFF</Label>
                <Text style={[type.head, { color: p.text, marginTop: 4 }]} numberOfLines={1}>
                  {booking.dropoff.name}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', marginLeft: space(4) }}>
                <Text style={[type.title, { color: p.lime, ...numeric }]}>
                  {formatEta(tripSim ? tripSim.remaining / 8.3 / 60 : (trip.route?.minutes ?? booking.etaMin))}
                </Text>
                <Text style={[type.label, { color: p.dim, ...numeric }]}>
                  {formatKm(tripSim ? tripSim.remaining : (trip.route?.km ?? booking.km) * 1000)}
                </Text>
              </View>
            </View>
            <Divider style={{ marginVertical: space(4) }} />
            <Button
              title="Complete trip"
              onPress={() => {
                lan.ride('complete');
                setPhase('complete');
              }}
            />
          </Sheet>
        ) : null}

        {phase === 'complete' ? (
          <Sheet style={{ paddingBottom: insets.bottom + space(4) }}>
            <Label tone={p.lime}>TRIP COMPLETE</Label>
            <Text style={[type.hero, { color: p.text, marginTop: space(2), ...numeric }]}>
              {formatPeso(booking.tripFare)}
            </Text>
            <Divider style={{ marginVertical: space(4) }} />
            <Row label="Fare" value={formatPeso(booking.tripFare)} />
            <Row label="Distance" value={`${(trip.route?.km ?? booking.km).toFixed(1)} km`} />
            <Row label="Passenger" value={booking.passenger} />
            <Divider style={{ marginVertical: space(4) }} />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={[type.label, { color: p.dim }]}>Rate your passenger</Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {[0, 1, 2, 3, 4].map((i) => (
                  <MaterialIcons key={i} name="star" size={20} color={p.lime} />
                ))}
              </View>
            </View>
            <Button
              title="Done"
              style={{ marginTop: space(5) }}
              onPress={() => {
                tapFeedback();
                lan.end();
                setPhase('waiting');
              }}
            />
          </Sheet>
        ) : null}

        {phase === 'expired' ? (
          <Sheet style={{ paddingBottom: insets.bottom + space(4) }}>
            <Label>BOOKING</Label>
            <Text
              style={[
                type.hero,
                { color: p.faint, marginTop: space(2), letterSpacing: 2, fontSize: 34 },
              ]}
            >
              EXPIRED
            </Text>
            <Text style={[type.body, { color: p.dim, marginTop: space(3) }]}>
              Another driver took this booking.
            </Text>
            <Button
              title="Go back online"
              style={{ marginTop: space(5) }}
              onPress={() => {
                tapFeedback();
                lan.hello();
                setPhase('waiting');
              }}
            />
          </Sheet>
        ) : null}

        {phase === 'offline' ? (
          <Sheet style={{ paddingBottom: insets.bottom + space(4) }}>
            <Label>STATUS</Label>
            <Text style={[type.title, { color: p.faint, marginTop: space(2) }]}>OFFLINE</Text>
            <Text style={[type.body, { color: p.dim, marginTop: space(3) }]}>
              You are not receiving bookings.
            </Text>
            <Button
              title="Go online"
              style={{ marginTop: space(5) }}
              onPress={() => {
                successFeedback();
                lan.hello();
                setPhase('waiting');
              }}
            />
          </Sheet>
        ) : null}
      </View>

      <Attribution />
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const p = usePalette();
  return (
    <View style={{ flex: 1 }}>
      <Text style={[type.micro, { color: p.faint, fontFamily: font.medium }]}>{label}</Text>
      <Text style={[type.head, { color: p.text, marginTop: 3, ...numeric }]}>{value}</Text>
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5 }}>
      <Text style={[type.body, { color: p.dim }]}>{label}</Text>
      <Text style={[type.body, { color: p.text, ...numeric }]}>{value}</Text>
    </View>
  );
}
