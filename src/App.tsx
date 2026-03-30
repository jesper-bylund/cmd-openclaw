import { useState, useEffect } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { SessionList } from './components/SessionList'
import OnboardingScreen from './components/OnboardingScreen'
import type { ConnectionStatus } from './types/session'

function App() {
  const [isFirstLaunch, setIsFirstLaunch] = useState<boolean | null>(null)
  const [status, setStatus] = useState<ConnectionStatus>({
    connected: false,
    gateway_url: 'ws://127.0.0.1:18789',
    last_error: null,
    reconnect_attempts: 0,
  })

  // Check for first launch
  useEffect(() => {
    invoke<boolean>('is_first_launch')
      .then(setIsFirstLaunch)
      .catch((error) => {
        console.error('Failed to check first launch:', error)
        setIsFirstLaunch(false) // Default to not first launch
      })
  }, [])

  // Handle escape key to hide window
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        invoke('hide_window').catch(console.error)
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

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
      {/* Session list */}
      <SessionList />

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
        <span>⌘J to toggle</span>
      </div>
    </div>
  )
}

export default App