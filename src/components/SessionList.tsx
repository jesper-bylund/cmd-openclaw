import { useState, useEffect, useMemo, useCallback } from 'react';
import { SessionListItem } from './SessionListItem';
import { useSessions } from '../hooks/useSessions';
import type { Session } from '../types/session';

interface SessionGroup {
  title: string;
  sessions: Session[];
}

interface SessionListProps {
  onSessionSelect: (session: Session) => void;
}

export function SessionList({ onSessionSelect }: SessionListProps) {
  const { sessions, loading, error } = useSessions();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  // Filter and group sessions
  const { filteredSessions, sessionGroups } = useMemo(() => {
    const filtered = sessions.filter(session =>
      session.displayName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      session.model.toLowerCase().includes(searchQuery.toLowerCase())
    );

    // Sort by last active (most recent first)
    filtered.sort((a, b) => 
      new Date(b.lastActive).getTime() - new Date(a.lastActive).getTime()
    );

    // Group by type
    const groups: SessionGroup[] = [
      {
        title: 'Main',
        sessions: filtered.filter(s => s.type === 'main'),
      },
      {
        title: 'Groups',
        sessions: filtered.filter(s => s.type === 'group'),
      },
      {
        title: 'Subagents',
        sessions: filtered.filter(s => s.type === 'subagent'),
      },
      {
        title: 'Cron',
        sessions: filtered.filter(s => s.type === 'cron'),
      },
    ].filter(group => group.sessions.length > 0);

    return { filteredSessions: filtered, sessionGroups: groups };
  }, [sessions, searchQuery]);

  // Handle keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const totalSessions = filteredSessions.length;
      if (totalSessions === 0) return;

      switch (e.key) {
        case 'ArrowDown':
        case 'j':
          e.preventDefault();
          setSelectedIndex(prev => (prev + 1) % totalSessions);
          break;
        case 'ArrowUp':
        case 'k':
          e.preventDefault();
          setSelectedIndex(prev => (prev - 1 + totalSessions) % totalSessions);
          break;
        case 'Enter':
          e.preventDefault();
          if (filteredSessions[selectedIndex]) {
            handleSessionClick(filteredSessions[selectedIndex]);
          }
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [filteredSessions, selectedIndex]);

  // Reset selection when search changes
  useEffect(() => {
    setSelectedIndex(0);
  }, [searchQuery]);

  const handleSessionClick = useCallback((session: Session) => {
    onSessionSelect(session);
  }, [onSessionSelect]);

  const getSessionIndex = (session: Session): number => {
    return filteredSessions.findIndex(s => s.key === session.key);
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="text-gray-400">Loading sessions...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="text-red-400">Error: {error}</div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Search bar */}
      <div className="px-4 py-3 border-b border-white/10">
        <input
          type="text"
          placeholder="Search sessions..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          autoFocus
          className="w-full bg-transparent text-lg outline-none placeholder:text-gray-400 dark:text-white text-gray-900"
        />
      </div>

      {/* Session groups */}
      <div className="flex-1 overflow-y-auto px-2 py-2">
        {sessionGroups.length === 0 ? (
          <div className="flex items-center justify-center h-32">
            <div className="text-gray-400">
              {searchQuery ? 'No sessions match your search' : 'No sessions found'}
            </div>
          </div>
        ) : (
          sessionGroups.map((group) => (
            <div key={group.title} className="mb-4">
              <div className="px-3 py-2 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                {group.title}
              </div>
              <div className="space-y-1">
                {group.sessions.map((session) => {
                  const sessionIndex = getSessionIndex(session);
                  return (
                    <SessionListItem
                      key={session.key}
                      session={session}
                      isSelected={sessionIndex === selectedIndex}
                      onClick={() => handleSessionClick(session)}
                    />
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}