import { createServiceToken, LOCAL_SERVER_URL, ServiceContainer } from '@beads-viz/shared';
import {
  BrowserRealtimeClient,
  type RealtimeClientPort
} from '../adapters/realtime-client-adapter.js';

export const REALTIME_CLIENT_TOKEN = createServiceToken<RealtimeClientPort>('RealtimeClientPort');

export function createAppContainer(): ServiceContainer {
  const serverUrl = import.meta.env.MODE === 'pages' ? LOCAL_SERVER_URL : '';
  return new ServiceContainer().register(
    REALTIME_CLIENT_TOKEN,
    () => new BrowserRealtimeClient(serverUrl)
  );
}
