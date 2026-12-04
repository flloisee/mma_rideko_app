import { forwardRef, useImperativeHandle, useRef, type ComponentRef } from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';

import { MAP_HTML, type MapCommand } from './html';

export interface MapBridgeHandle {
  send: (cmd: MapCommand) => void;
  postMessage: (data: string) => void;
}

interface Props {
  onMessage: (data: string) => void;
  onLoadEnd: () => void;
}

// Rebuilt only once so the WebView is not remounted on every camera tick.
const SOURCE = { html: MAP_HTML, baseUrl: 'https://rideko.local/' };

export const MapBridge = forwardRef<MapBridgeHandle, Props>(({ onMessage, onLoadEnd }, ref) => {
  const web = useRef<ComponentRef<typeof WebView>>(null);

  useImperativeHandle(ref, () => ({
    send: (cmd) => {
      web.current?.injectJavaScript(`window.__rk(${JSON.stringify(cmd)});true;`);
    },
    postMessage: (data) => {
      web.current?.postMessage(data);
    },
  }));

  return (
    <WebView
      ref={web}
      source={SOURCE}
      originWhitelist={['*']}
      onMessage={(e) => onMessage(e.nativeEvent.data)}
      onLoadEnd={onLoadEnd}
      javaScriptEnabled
      domStorageEnabled={false}
      allowFileAccess={false}
      scrollEnabled={false}
      bounces={false}
      overScrollMode="never"
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
      setBuiltInZoomControls={false}
      style={styles.web}
      containerStyle={styles.web}
    />
  );
});

MapBridge.displayName = 'MapBridge';

const styles = StyleSheet.create({
  web: { flex: 1, backgroundColor: 'transparent' },
});
