import { useState, useEffect, useRef, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Session, Message, ConversationHistory, ToolCall } from '../types/session';

interface ConversationViewProps {
  session: Session;
  onBack: () => void;
}

interface ToolCallBlockProps {
  toolCall: ToolCall;
}

function ToolCallBlock({ toolCall }: ToolCallBlockProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  const getStatusColor = (status: ToolCall['status']) => {
    switch (status) {
      case 'completed': return 'text-green-400';
      case 'failed': return 'text-red-400';
      case 'pending': return 'text-yellow-400';
      default: return 'text-gray-400';
    }
  };

  const getStatusIcon = (status: ToolCall['status']) => {
    switch (status) {
      case 'completed': return '✓';
      case 'failed': return '✗';
      case 'pending': return '⋯';
      default: return '?';
    }
  };

  return (
    <div className="mt-2 border border-white/20 rounded-lg bg-black/20">
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-white/5 transition-colors rounded-lg"
      >
        <span className="text-xs">🛠️</span>
        <span className="text-sm font-medium text-blue-300">{toolCall.name}</span>
        <span className={`text-xs ${getStatusColor(toolCall.status)} ml-auto`}>
          {getStatusIcon(toolCall.status)}
        </span>
        <span className="text-xs text-gray-400">
          {isExpanded ? '▼' : '▶'}
        </span>
      </button>
      
      {isExpanded && (
        <div className="px-3 pb-3 border-t border-white/10 mt-2 pt-2">
          <div className="space-y-2 text-xs">
            <div>
              <span className="text-gray-400">Parameters:</span>
              <pre className="mt-1 p-2 bg-black/30 rounded text-green-300 overflow-x-auto">
                {JSON.stringify(toolCall.parameters, null, 2)}
              </pre>
            </div>
            
            {toolCall.result && (
              <div>
                <span className="text-gray-400">Result:</span>
                <pre className="mt-1 p-2 bg-black/30 rounded text-blue-300 overflow-x-auto whitespace-pre-wrap">
                  {typeof toolCall.result === 'string' 
                    ? toolCall.result 
                    : JSON.stringify(toolCall.result, null, 2)
                  }
                </pre>
              </div>
            )}
            
            {toolCall.error && (
              <div>
                <span className="text-gray-400">Error:</span>
                <pre className="mt-1 p-2 bg-red-900/30 rounded text-red-300 overflow-x-auto">
                  {toolCall.error}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

interface MessageBubbleProps {
  message: Message;
}

function MessageBubble({ message }: MessageBubbleProps) {
  const isUser = message.role === 'user';
  const isSystem = message.role === 'system';

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'} mb-4`}>
      <div className={`max-w-[80%] ${isUser ? 'order-2' : 'order-1'}`}>
        {/* Message bubble */}
        <div
          className={`px-4 py-3 rounded-2xl ${
            isUser
              ? 'bg-blue-600 text-white'
              : isSystem
              ? 'bg-yellow-900/30 text-yellow-200 border border-yellow-600/30'
              : 'bg-white/10 text-white border border-white/20'
          }`}
        >
          <div className="prose prose-sm prose-invert max-w-none">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {message.content}
            </ReactMarkdown>
          </div>
          
          {/* Tool calls */}
          {message.toolCalls && message.toolCalls.length > 0 && (
            <div className="mt-3 space-y-2">
              {message.toolCalls.map((toolCall) => (
                <ToolCallBlock key={toolCall.id} toolCall={toolCall} />
              ))}
            </div>
          )}
        </div>

        {/* Timestamp */}
        <div className={`text-xs text-gray-400 mt-1 ${isUser ? 'text-right' : 'text-left'}`}>
          {new Date(message.timestamp).toLocaleTimeString([], { 
            hour: '2-digit', 
            minute: '2-digit' 
          })}
        </div>
      </div>
    </div>
  );
}

export function ConversationView({ session, onBack }: ConversationViewProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [inputValue, setInputValue] = useState('');
  const [sending, setSending] = useState(false);
  
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  // Fetch conversation history
  const fetchHistory = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      
      const response = await invoke<ConversationHistory>('fetch_conversation_history', {
        sessionKey: session.key,
        limit: 100,
      });
      
      setMessages(response.messages);
    } catch (err) {
      setError(err as string);
      console.error('Failed to fetch conversation history:', err);
    } finally {
      setLoading(false);
    }
  }, [session.key]);

  // Send message
  const sendMessage = useCallback(async (message: string) => {
    if (!message.trim() || sending) return;

    try {
      setSending(true);
      
      // Add user message immediately
      const userMessage: Message = {
        id: `temp-${Date.now()}`,
        role: 'user',
        content: message.trim(),
        timestamp: new Date().toISOString(),
      };
      
      setMessages(prev => [...prev, userMessage]);
      setInputValue('');
      
      // Send to backend
      await invoke('send_message', {
        sessionKey: session.key,
        message: message.trim(),
        timeoutSeconds: 30,
      });
      
      // In a real implementation, the response would come via WebSocket events
      // For now, we'll just show the user message
      
    } catch (err) {
      console.error('Failed to send message:', err);
      // TODO: Show error state or retry option
    } finally {
      setSending(false);
    }
  }, [session.key, sending]);

  // Handle keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onBack();
      } else if (e.key === 'Enter' && !e.shiftKey && document.activeElement === inputRef.current) {
        e.preventDefault();
        sendMessage(inputValue);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onBack, sendMessage, inputValue]);

  // Auto-scroll on new messages
  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  // Focus input when component mounts
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Fetch history on mount
  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  // Listen for real-time messages (WebSocket events)
  useEffect(() => {
    const unlistenPromise = listen('gateway-agent', (event: any) => {
      // Handle real-time message events
      console.log('Received gateway event:', event.payload);
      // TODO: Parse and add new messages to the conversation
    });

    return () => {
      unlistenPromise.then(unlisten => unlisten()).catch(console.error);
    };
  }, [session.key]);

  if (loading) {
    return (
      <div className="h-full flex flex-col">
        <div className="flex items-center justify-center flex-1">
          <div className="text-center">
            <div className="animate-spin w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full mb-4 mx-auto"></div>
            <p className="text-gray-400">Loading conversation...</p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-full flex flex-col">
        <div className="flex items-center justify-center flex-1">
          <div className="text-center">
            <p className="text-red-400 mb-4">Error loading conversation: {error}</p>
            <button
              onClick={fetchHistory}
              className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
            >
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="px-4 py-3 border-b border-white/10 flex items-center gap-3">
        <button
          onClick={onBack}
          className="p-1 hover:bg-white/10 rounded-lg transition-colors"
        >
          <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        
        <div className="flex-1">
          <h2 className="text-lg font-semibold text-white">{session.displayName}</h2>
          <p className="text-xs text-gray-400">
            {session.model} • {session.status}
          </p>
        </div>
        
        <div className="text-right text-xs text-gray-400">
          <div>{session.channel}</div>
          <div>{messages.length} messages</div>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="flex items-center justify-center h-full">
            <div className="text-center text-gray-400">
              <p>No messages yet</p>
              <p className="text-sm mt-1">Start the conversation below</p>
            </div>
          </div>
        ) : (
          <div className="space-y-1">
            {messages.map((message) => (
              <MessageBubble key={message.id} message={message} />
            ))}
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {/* Input area */}
      <div className="border-t border-white/10 p-4">
        <div className="flex gap-3 items-end">
          <input
            ref={inputRef}
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder={`Message ${session.displayName}...`}
            disabled={sending}
            className="flex-1 bg-white/5 border border-white/20 rounded-lg px-4 py-2 text-white placeholder:text-gray-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 disabled:opacity-50"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage(inputValue);
              }
            }}
          />
          
          <button
            onClick={() => sendMessage(inputValue)}
            disabled={!inputValue.trim() || sending}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
          >
            {sending ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                Sending...
              </>
            ) : (
              <>
                Send
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                </svg>
              </>
            )}
          </button>
        </div>
        
        <p className="text-xs text-gray-400 mt-2">
          Press Enter to send, Shift+Enter for new line, Escape to go back
        </p>
      </div>
    </div>
  );
}