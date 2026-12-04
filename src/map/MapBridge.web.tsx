import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

import { MAP_HTML, type MapCommand } from './html';

export interface MapBridgeHandle {
  send: (cmd: MapCommand) => void;
  postMessage: (data: string) => void;
}

interface Props {
  onMessage: (data: string) => void;
  onLoadEnd: () => void;
}

/**
 * The map is a plain iframe on web: the same page runs there, and postMessage
 * replaces the WebView bridge in both directions.
 */
export const MapBridge = forwardRef<MapBridgeHandle, Props>(({ onMessage, onLoadEnd }, ref) => {
  const frame = useRef<HTMLIFrameElement>(null);
  const handler = useRef(onMessage);
  handler.current = onMessage;

  useImperativeHandle(ref, () => ({
    send: (cmd) => {
      frame.current?.contentWindow?.postMessage(cmd, '*');
    },
    postMessage: (data) => {
      frame.current?.contentWindow?.postMessage(data, '*');
    },
  }));

  useEffect(() => {
    const listener = (e: MessageEvent) => {
      if (typeof e.data === 'string') handler.current(e.data);
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, []);

  return (
    <iframe
      ref={frame}
      srcDoc={MAP_HTML}
      onLoad={onLoadEnd}
      style={{ border: 0, flex: 1, width: '100%', height: '100%', background: 'transparent' }}
    />
  );
});

MapBridge.displayName = 'MapBridge';
