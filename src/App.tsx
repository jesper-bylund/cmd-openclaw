import { useState, useEffect } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { SessionList, ConversationView } from './components'
import OnboardingScreen from './components/OnboardingScreen'
import type { ConnectionStatus, Session } from './types/session'

type AppView = 'sessions' | 'conversation';

function App() {
  const [isFirstLaunch, setIsFirstLaunch] = useState<boolean | null>(null)
  const [status, setStatus] = useState<ConnectionStatus>({
    connected: false,
    gateway_url: 'ws://127.0.0.1:18789',
    last_error: null,
    reconnect_attempts: 0,
  })
  const [currentView, setCurrentView] = useState<AppView>('sessions')
  const [selectedSession, setSelectedSession] = useState<Session | null>(null)

  // Check for first launch
  useEffect(() => {
    invoke<boolean>('is_first_launch')
      .then(setIsFirstLaunch)
      .catch((error) => {
        console.error('Failed to check first launch:', error)
        setIsFirstLaunch(false) // Default to not first launch
      })
  }, [])

  // Handle escape key for navigation and window hiding
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (currentView === 'conversation') {
          // Go back to session list
          setCurrentView('sessions')
          setSelectedSession(null)
        } else {
          // Hide window
          invoke('hide_window').catch(console.error)
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [currentView])

  // Gateway status management (only if not first launch)
  useEffect(() => {
    if (isFirstLaunch === false) {
      // Listen for gateway status updates
      const unlistenPromise = listen<ConnectionStatus>('gateway-status', (event) => {
        setStatus(event.payload)
      })

      // Get initial status
      invoke<ConnectionStatus>('get_gateway_status')
        .then(setStatus)
        .catch(console.error)

      return () => {
        unlistenPromise.then(unlisten => unlisten())
      }
    }
  }, [isFirstLaunch])

  const handleOnboardingComplete = () => {
    setIsFirstLaunch(false)
  }

  const handleSessionSelect = (session: Session) => {
    setSelectedSession(session)
    setCurrentView('conversation')
  }

  const handleBackToSessions = () => {
    setCurrentView('sessions')
    setSelectedSession(null)
  }

  // Show loading while checking first launch
  if (isFirstLaunch === null) {
    return (
      <div className="h-full flex flex-col items-center justify-center" style={{
        background: 'var(--glass-bg)',
        backdropFilter: 'blur(20px) saturate(180%)',
        WebkitBackdropFilter: 'blur(20px) saturate(180%)',
        borderRadius: '12px',
        border: '1px solid var(--glass-border)',
        boxShadow: 'var(--glass-shadow)',
      }}>
        <div className="animate-spin w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full mb-4"></div>
        <p className="text-gray-600 dark:text-gray-400">Initializing...</p>
      </div>
    )
  }

  // Show onboarding for first launch
  if (isFirstLaunch) {
    return (
      <div className="h-full flex flex-col" style={{
        background: 'var(--glass-bg)',
        backdropFilter: 'blur(20px) saturate(180%)',
        WebkitBackdropFilter: 'blur(20px) saturate(180%)',
        borderRadius: '12px',
        border: '1px solid var(--glass-border)',
        boxShadow: 'var(--glass-shadow)',
      }}>
        <OnboardingScreen onComplete={handleOnboardingComplete} />
      </div>
    )
  }

  // Normal app view
  return (
    <div className="h-full flex flex-col" style={{
      background: 'var(--glass-bg)',
      backdropFilter: 'blur(20px) saturate(180%)',
      WebkitBackdropFilter: 'blur(20px) saturate(180%)',
      borderRadius: '12px',
      border: '1px solid var(--glass-border)',
      boxShadow: 'var(--glass-shadow)',
    }}>
      {/* Main content area */}
      <div className="flex-1 overflow-hidden">
        {currentView === 'sessions' && (
          <SessionList onSessionSelect={handleSessionSelect} />
        )}
        
        {currentView === 'conversation' && selectedSession && (
          <ConversationView 
            session={selectedSession} 
            onBack={handleBackToSessions} 
          />
        )}
      </div>

      {/* Status bar */}
      <div className="px-4 py-2 border-t border-white/10 flex items-center justify-between text-xs text-gray-500">
        <span className="flex items-center gap-1.5">
          <span className={`w-1.5 h-1.5 rounded-full ${status.connected ? 'bg-green-500' : 'bg-red-500'}`} />
          {status.connected ? 'Connected' : 'Disconnected'}
          {status.reconnect_attempts > 0 && (
            <span className="text-yellow-500">
              (retrying {status.reconnect_attempts})
            </span>
          )}
        </span>
        <span>⌘J to toggle • {currentView === 'conversation' ? 'ESC to go back' : 'ESC to hide'}</span>
      </div>
    </div>
  )
}

export default App