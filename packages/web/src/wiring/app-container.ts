import {
  createServiceToken,
  LOCAL_SERVER_URL,
  ServiceContainer
} from '@local-project-planner/shared';
import { BrowserPreferenceStore, type PreferenceStorePort } from '../adapters/preference-store.js';
import {
  BrowserRealtimeClient,
  type RealtimeClientPort
} from '../adapters/realtime-client-adapter.js';

export const REALTIME_CLIENT_TOKEN = createServiceToken<RealtimeClientPort>('RealtimeClientPort');
export const PREFERENCE_STORE_TOKEN =
  createServiceToken<PreferenceStorePort>('PreferenceStorePort');

export function createAppContainer(): ServiceContainer {
  const serverUrl = import.meta.env.MODE === 'pages' ? LOCAL_SERVER_URL : '';
  return new ServiceContainer()
    .register(REALTIME_CLIENT_TOKEN, () => new BrowserRealtimeClient(serverUrl))
    .register(PREFERENCE_STORE_TOKEN, () => new BrowserPreferenceStore());
}
