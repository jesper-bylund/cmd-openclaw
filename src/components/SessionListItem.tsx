import { memo } from 'react';
import type { Session } from '../types/session';

interface Props {
  session: Session;
  isSelected?: boolean;
  onClick?: () => void;
}

function getChannelIcon(channel: string): string {
  switch (channel.toLowerCase()) {
    case 'telegram':
      return '📱';
    case 'discord':
      return '💬';
    case 'internal':
      return '🤖';
    default:
      return '💻';
  }
}

function getStatusColor(status: Session['status']): string {
  switch (status) {
    case 'active':
      return 'bg-green-500';
    case 'idle':
      return 'bg-yellow-500';
    case 'error':
      return 'bg-red-500';
    default:
      return 'bg-gray-500';
  }
}

function formatRelativeTime(isoString: string): string {
  const now = new Date();
  const time = new Date(isoString);
  const diffMs = now.getTime() - time.getTime();
  const diffMinutes = Math.floor(diffMs / 60000);
  
  if (diffMinutes < 1) return 'now';
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

function formatModel(model: string): string {
  // Simplify model names for display
  return model
    .replace('claude-', '')
    .replace('anthropic/', '')
    .replace('-20250514', '');
}

export const SessionListItem = memo(function SessionListItem({ 
  session, 
  isSelected = false, 
  onClick 
}: Props) {
  const tokenPercentage = Math.round((session.tokenUsage.used / session.tokenUsage.total) * 100);
  
  return (
    <div
      className={`
        px-3 py-2 rounded-lg cursor-pointer transition-colors
        ${isSelected 
          ? 'bg-blue-500/20 border border-blue-500/50' 
          : 'hover:bg-white/10'
        }
      `}
      onClick={onClick}
    >
      <div className="flex items-center justify-between mb-1">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-sm" role="img" aria-label={`${session.channel} channel`}>
            {getChannelIcon(session.channel)}
          </span>
          <span className="dark:text-white text-gray-900 font-medium truncate">
            {session.displayName}
          </span>
          <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${getStatusColor(session.status)}`} />
        </div>
        <span className="text-xs text-gray-500 flex-shrink-0">
          {formatRelativeTime(session.lastActive)}
        </span>
      </div>
      
      <div className="flex items-center justify-between">
        <span className="text-sm text-gray-400">
          {formatModel(session.model)}
        </span>
        
        {/* Token usage bar */}
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-16 h-1 bg-gray-600 rounded-full overflow-hidden">
            <div 
              className={`h-full transition-all duration-300 ${
                tokenPercentage > 80 ? 'bg-red-500' : 
                tokenPercentage > 60 ? 'bg-yellow-500' : 
                'bg-blue-500'
              }`}
              style={{ width: `${tokenPercentage}%` }}
            />
          </div>
          <span className="text-xs text-gray-500 w-8 text-right">
            {tokenPercentage}%
          </span>
        </div>
      </div>
    </div>
  );
});