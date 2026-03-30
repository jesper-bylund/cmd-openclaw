export interface Session {
  key: string;
  displayName: string;
  type: 'main' | 'group' | 'subagent' | 'cron';
  channel: string;
  lastActive: string;
  model: string;
  status: 'active' | 'idle' | 'error';
  tokenUsage: {
    used: number;
    total: number;
  };
}

export interface SessionsResponse {
  sessions: Session[];
}

export interface ConnectionStatus {
  connected: boolean;
  gateway_url: string;
  last_error: string | null;
  reconnect_attempts: number;
}