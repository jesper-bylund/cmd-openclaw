import { useState, useEffect, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { Session, SessionsResponse } from '../types/session';

export function useSessions() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSessions = useCallback(async () => {
    try {
      setError(null);
      const response = await invoke<SessionsResponse>('fetch_sessions');
      setSessions(response.sessions);
    } catch (err) {
      setError(err as string);
      console.error('Failed to fetch sessions:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Initial fetch
    fetchSessions();

    // Set up auto-refresh every 30 seconds
    const interval = setInterval(fetchSessions, 30000);

    // Listen for WebSocket events that should trigger a refresh
    const unlistenPromise = listen('gateway-agent', () => {
      fetchSessions();
    });

    return () => {
      clearInterval(interval);
      unlistenPromise.then(unlisten => unlisten()).catch(console.error);
    };
  }, [fetchSessions]);

  return {
    sessions,
    loading,
    error,
    refetch: fetchSessions,
  };
}