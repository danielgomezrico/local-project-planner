import { createServiceToken, ServiceContainer } from '@beads-viz/shared';
import {
  ElkHierarchicalLayoutEngine,
  type LayoutEnginePort
} from '../adapters/layout-engine-adapter.js';
import {
  BrowserRealtimeClient,
  type RealtimeClientPort
} from '../adapters/realtime-client-adapter.js';

export const REALTIME_CLIENT_TOKEN = createServiceToken<RealtimeClientPort>('RealtimeClientPort');
export const LAYOUT_ENGINE_TOKEN = createServiceToken<LayoutEnginePort>('LayoutEnginePort');

export function createAppContainer(): ServiceContainer {
  return new ServiceContainer()
    .register(REALTIME_CLIENT_TOKEN, () => new BrowserRealtimeClient())
    .register(LAYOUT_ENGINE_TOKEN, () => new ElkHierarchicalLayoutEngine());
}
