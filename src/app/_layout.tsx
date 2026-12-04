import { setAudioModeAsync } from 'expo-audio';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useKeepAwake } from 'expo-keep-awake';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useApp } from '../store/useApp';
import { useLanLink } from '../net/lan';

export default function RootLayout() {
  // A phone in a handlebar mount must never dim mid-take.
  useKeepAwake();
  const palette = useApp((s) => s.palette);
  useLanLink();

  // Cues are part of the take; do not let the ringer switch silence them.
  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <StatusBar style={palette === 'day' ? 'dark' : 'light'} animated />
        <Stack
          screenOptions={{
            headerShown: false,
            animation: 'fade',
            animationDuration: 180,
            contentStyle: { backgroundColor: '#06080A' },
          }}
        />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
