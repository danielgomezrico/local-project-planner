import { createServiceToken, ServiceContainer } from '@beads-viz/shared';
import {
  BrowserRealtimeClient,
  type RealtimeClientPort
} from '../adapters/realtime-client-adapter.js';

export const REALTIME_CLIENT_TOKEN = createServiceToken<RealtimeClientPort>('RealtimeClientPort');

export function createAppContainer(): ServiceContainer {
  return new ServiceContainer().register(REALTIME_CLIENT_TOKEN, () => new BrowserRealtimeClient());
}
