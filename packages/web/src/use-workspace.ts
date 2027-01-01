import type {
  ChatStreamChunk,
  DiscoveredAgentSession,
  RealtimeTransitionEvent,
  ServerPushMessage,
  WorkspaceSnapshot
} from '@local-project-planner/shared';
import { useCallback, useEffect, useState } from 'react';
import type { ConnectionState, RealtimeClientPort } from './adapters/realtime-client-adapter.js';

const MAX_EVENTS = 120;
const HIGHLIGHT_MS = 2_000;
const NOTHING_CHANGED: ReadonlySet<string> = new Set();

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function useWorkspace(
  client: RealtimeClientPort,
  onChatChunk: (chunk: ChatStreamChunk) => void
) {
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [events, setEvents] = useState<RealtimeTransitionEvent[]>([]);
  const [changedUids, setChangedUids] = useState(NOTHING_CHANGED);
  const [connection, setConnection] = useState<ConnectionState>('connecting');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [sessions, setSessions] = useState<DiscoveredAgentSession[]>([]);
  const [availability, setAvailability] = useState({ agy: true, claude: false });

  const receive = useCallback(
    (message: ServerPushMessage) => {
      switch (message.type) {
        case 'snapshot.full':
          setSnapshot(message.snapshot);
          setEvents(message.recentEvents);
          setLoadError(null);
          return;
        case 'snapshot.update':
          setSnapshot(message.snapshot);
          setLoadError(null);
          if (message.events.length > 0) {
            setEvents((known) => [...message.events.toReversed(), ...known].slice(0, MAX_EVENTS));
            setChangedUids(new Set(message.events.flatMap((event) => event.itemUid ?? [])));
          }
          return;
        case 'sessions.list':
          setSessions(message.sessions);
          setAvailability(message.availability);
          return;
        case 'chat.chunk':
          onChatChunk(message.chunk);
      }
    },
    [onChatChunk]
  );

  const refreshSessions = useCallback(async () => {
    try {
      const found = await client.fetchSessions();
      setSessions(found.sessions);
      setAvailability(found.availability);
    } catch {
      setSessions([]);
    }
  }, [client]);

  useEffect(() => {
    void client
      .fetchSnapshot()
      .then((first) => {
        if (first.snapshot) setSnapshot((known) => known ?? first.snapshot);
        setEvents((known) => (known.length > 0 ? known : first.recentEvents));
      })
      .catch((error: unknown) =>
        setLoadError(messageOf(error, 'The Local Project Planner server does not answer'))
      );
    void refreshSessions();
    return client.connect({ onMessage: receive, onConnectionChange: setConnection });
  }, [client, receive, refreshSessions]);

  useEffect(() => {
    if (changedUids.size === 0) return;
    const timer = window.setTimeout(() => setChangedUids(NOTHING_CHANGED), HIGHLIGHT_MS);
    return () => window.clearTimeout(timer);
  }, [changedUids]);

  const setFolders = useCallback(
    async (folders: string[]): Promise<string | null> => {
      setIsBusy(true);
      try {
        setSnapshot((await client.setFolders(folders)).snapshot);
        return null;
      } catch (error) {
        return messageOf(error, 'This folder cannot be read');
      } finally {
        setIsBusy(false);
      }
    },
    [client]
  );

  const sync = useCallback(async () => {
    setIsBusy(true);
    try {
      const fresh = await client.triggerRefresh();
      if (fresh.snapshot) setSnapshot(fresh.snapshot);
      setLoadError(null);
    } catch (error) {
      setLoadError(messageOf(error, 'The projects cannot be read'));
    } finally {
      setIsBusy(false);
    }
  }, [client]);

  return {
    snapshot,
    events,
    changedUids,
    connection,
    loadError,
    isBusy,
    sessions,
    availability,
    setFolders,
    sync,
    refreshSessions
  };
}
