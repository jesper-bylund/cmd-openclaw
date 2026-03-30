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

export interface ToolCall {
  id: string;
  name: string;
  parameters: Record<string, any>;
  result?: any;
  error?: string;
  status: 'pending' | 'completed' | 'failed';
}

export interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
  toolCalls?: ToolCall[];
  metadata?: Record<string, any>;
}

export interface ConversationHistory {
  messages: Message[];
  hasMore: boolean;
  totalCount: number;
}

export interface SendMessageRequest {
  sessionKey: string;
  message: string;
  timeoutSeconds?: number;
}

export interface SendMessageResponse {
  messageId: string;
  success: boolean;
  error?: string;
}