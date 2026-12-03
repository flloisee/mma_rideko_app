import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { placeAt } from '../data/region';
import type { Place } from '../lib/types';
import { MapSurface } from '../map/MapSurface';
import { space, type as t, usePalette } from '../theme';
import { Attribution } from './ride';
import { Button, Label, Screen, Sheet } from './ui';

interface Props {
  visible: boolean;
  initial: Place;
  night: boolean;
  title: string;
  onClose: () => void;
  onPick: (place: Place) => void;
}

/** Drag the map under a fixed pin; confirm to turn the centre into a place. */
export function MapPicker({ visible, initial, night, title, onClose, onPick }: Props) {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const [center, setCenter] = useState({ lat: initial.lat, lon: initial.lon });

  const preview = placeAt(center.lat, center.lon);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
      // Reopening starts from the current value, not the last drag.
      onShow={() => setCenter({ lat: initial.lat, lon: initial.lon })}
    >
      <Screen bare>
        <MapSurface
          key={visible ? 'open' : 'closed'}
          night={night}
          camera={{ ...center, zoom: 16.2, bearing: 0, pitch: 0 }}
          onCameraChange={(lat, lon) => setCenter({ lat, lon })}
          showRecenter={false}
        />

        <View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            top: insets.top + 10,
            left: space(4),
            right: space(4),
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <View
            style={{
              backgroundColor: p.surface,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: p.line,
              paddingHorizontal: space(4),
              paddingVertical: space(2),
            }}
          >
            <Label>{title}</Label>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close map picker"
            onPress={onClose}
            hitSlop={12}
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: p.surface,
              borderWidth: 1,
              borderColor: p.line,
            }}
          >
            <MaterialIcons name="close" size={24} color={p.text} />
          </Pressable>
        </View>

        {/* Fixed pin at the camera centre; the projection puts it 64% down. */}
        <View pointerEvents="none" style={{ position: 'absolute', top: '64%', left: '50%', marginLeft: -18, marginTop: -36 }}>
          <MaterialIcons name="place" size={36} color={p.lime} />
        </View>

        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
          <Sheet style={{ paddingBottom: insets.bottom + space(4) }}>
            <Label tone={p.lime}>PICKED SPOT</Label>
            <Text style={[t.head, { color: p.text, marginTop: space(2) }]} numberOfLines={1}>
              {preview.name}
            </Text>
            <Text style={[t.label, { color: p.dim, marginTop: 2 }]} numberOfLines={1}>
              {preview.area}
            </Text>
            <Button
              title="Use this spot"
              style={{ marginTop: space(4) }}
              onPress={() => onPick(placeAt(center.lat, center.lon))}
            />
          </Sheet>
        </View>
        <Attribution />
      </Screen>
    </Modal>
  );
}
