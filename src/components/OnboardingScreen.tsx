import { useState, useEffect } from 'react'
import { invoke } from '@tauri-apps/api/core'

interface OnboardingScreenProps {
  onComplete: () => void
}

export default function OnboardingScreen({ onComplete }: OnboardingScreenProps) {
  const [discovering, setDiscovering] = useState(true)
  const [gatewayFound, setGatewayFound] = useState(false)
  const [showManualSetup, setShowManualSetup] = useState(false)
  const [customUrl, setCustomUrl] = useState('ws://127.0.0.1:18789')
  const [connecting, setConnecting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    discoverGateway()
  }, [])

  const discoverGateway = async () => {
    setDiscovering(true)
    setError(null)
    
    try {
      const found = await invoke<boolean>('discover_gateway')
      setGatewayFound(found)
      
      if (found) {
        // Automatically initiate pairing
        await initiatePairing()
      } else {
        setDiscovering(false)
      }
    } catch (err) {
      console.error('Failed to discover gateway:', err)
      setError('Failed to discover gateway')
      setDiscovering(false)
    }
  }

  const initiatePairing = async (url?: string) => {
    setConnecting(true)
    setError(null)
    
    try {
      if (url) {
        await invoke('save_gateway_url', { url })
      }
      
      await invoke('start_gateway')
      
      // Give it a moment to connect
      await new Promise(resolve => setTimeout(resolve, 2000))
      
      // Check if we're connected
      const status = await invoke<any>('get_gateway_status')
      
      if (status.connected) {
        onComplete()
      } else {
        throw new Error(status.last_error || 'Failed to connect to gateway')
      }
    } catch (err) {
      console.error('Failed to connect:', err)
      setError(err as string)
      setConnecting(false)
    }
  }

  const handleManualSetup = async () => {
    if (!customUrl.trim()) {
      setError('Please enter a gateway URL')
      return
    }
    
    await initiatePairing(customUrl)
  }

  if (discovering) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center">
        <div className="animate-spin w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full mb-4"></div>
        <h2 className="text-xl font-semibold dark:text-white text-gray-900 mb-2">
          Welcome to cmd-openclaw
        </h2>
        <p className="text-gray-600 dark:text-gray-400">
          Discovering OpenClaw gateway on your system...
        </p>
      </div>
    )
  }

  if (connecting) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center">
        <div className="animate-spin w-8 h-8 border-2 border-green-500 border-t-transparent rounded-full mb-4"></div>
        <h2 className="text-xl font-semibold dark:text-white text-gray-900 mb-2">
          Connecting to Gateway
        </h2>
        <p className="text-gray-600 dark:text-gray-400">
          Setting up device pairing...
        </p>
      </div>
    )
  }

  if (gatewayFound && !showManualSetup) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center">
        <div className="w-16 h-16 bg-green-500 rounded-full flex items-center justify-center mb-4">
          <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <h2 className="text-xl font-semibold dark:text-white text-gray-900 mb-2">
          Gateway Found!
        </h2>
        <p className="text-gray-600 dark:text-gray-400 mb-6">
          Found OpenClaw gateway on localhost:18789. Ready to connect.
        </p>
        <button
          onClick={() => initiatePairing()}
          className="bg-blue-500 hover:bg-blue-600 text-white px-6 py-2 rounded-lg transition-colors"
        >
          Connect & Pair Device
        </button>
        {error && (
          <p className="text-red-500 text-sm mt-4">{error}</p>
        )}
      </div>
    )
  }

  // Manual setup screen
  return (
    <div className="h-full flex flex-col items-center justify-center p-8 text-center">
      <div className="w-16 h-16 bg-yellow-500 rounded-full flex items-center justify-center mb-4">
        <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" />
        </svg>
      </div>
      <h2 className="text-xl font-semibold dark:text-white text-gray-900 mb-2">
        Gateway Setup Required
      </h2>
      <p className="text-gray-600 dark:text-gray-400 mb-6 max-w-sm">
        No OpenClaw gateway found on localhost:18789. Please start your gateway or enter a custom URL.
      </p>
      
      <div className="w-full max-w-sm space-y-4">
        <div>
          <label className="block text-sm font-medium dark:text-gray-300 text-gray-700 mb-2">
            Gateway URL
          </label>
          <input
            type="text"
            value={customUrl}
            onChange={(e) => setCustomUrl(e.target.value)}
            placeholder="ws://127.0.0.1:18789"
            className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        
        <div className="space-y-2">
          <button
            onClick={handleManualSetup}
            className="w-full bg-blue-500 hover:bg-blue-600 text-white px-4 py-2 rounded-lg transition-colors"
          >
            Connect to Gateway
          </button>
          
          <button
            onClick={discoverGateway}
            className="w-full bg-gray-500 hover:bg-gray-600 text-white px-4 py-2 rounded-lg transition-colors"
          >
            Try Discovery Again
          </button>
        </div>
      </div>

      {error && (
        <p className="text-red-500 text-sm mt-4 max-w-sm">{error}</p>
      )}

      <div className="mt-8 text-xs text-gray-500 dark:text-gray-400 max-w-sm">
        <p className="mb-2"><strong>Need help?</strong></p>
        <p>1. Make sure OpenClaw gateway is running</p>
        <p>2. Check the URL and port (default: 18789)</p>
        <p>3. For remote setups, use full WebSocket URL</p>
      </div>
    </div>
  )
}