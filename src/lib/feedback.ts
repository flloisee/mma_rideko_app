import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import * as Speech from 'expo-speech';

import { useApp } from '../store/useApp';

const SOURCES = {
  tap: require('../../assets/sounds/tap.wav') as number,
  ping: require('../../assets/sounds/ping.wav') as number,
  request: require('../../assets/sounds/request.wav') as number,
  accept: require('../../assets/sounds/accept.wav') as number,
  complete: require('../../assets/sounds/complete.wav') as number,
};

export type Cue = keyof typeof SOURCES;

const players: Partial<Record<Cue, AudioPlayer>> = {};

/** Short UI cue. Silent when the operator mutes the phone for post-dubbing. */
export function playCue(name: Cue) {
  if (useApp.getState().muted) return;
  let player = players[name];
  if (!player) {
    player = createAudioPlayer(SOURCES[name]);
    players[name] = player;
  }
  player.play();
}

export function tapFeedback() {
  playCue('tap');
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

export function successFeedback() {
  playCue('accept');
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}

export function alertFeedback() {
  playCue('request');
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
}

let lastSpoken = '';
let lastSpokenAt = 0;

/**
 * Turn-by-turn voice. Deduped because a nav engine at 10 Hz would otherwise
 * repeat the same instruction several times per second.
 */
export function speak(text: string) {
  const { muted, voice } = useApp.getState();
  if (muted || !voice || !text) return;
  const now = Date.now();
  if (text === lastSpoken && now - lastSpokenAt < 12000) return;
  lastSpoken = text;
  lastSpokenAt = now;
  Speech.stop();
  Speech.speak(text, { language: 'en-US', rate: 0.52, pitch: 1 });
}

export function stopSpeech() {
  Speech.stop();
}
