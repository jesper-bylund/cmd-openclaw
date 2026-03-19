import { useState, useEffect } from 'react'

function App() {
  const [connected, setConnected] = useState(false)

  return (
    <div className="h-full flex flex-col" style={{
      background: 'var(--glass-bg)',
      backdropFilter: 'blur(20px) saturate(180%)',
      WebkitBackdropFilter: 'blur(20px) saturate(180%)',
      borderRadius: '12px',
      border: '1px solid var(--glass-border)',
      boxShadow: 'var(--glass-shadow)',
    }}>
      {/* Search bar */}
      <div className="px-4 py-3 border-b border-white/10">
        <input
          type="text"
          placeholder="Search sessions..."
          autoFocus
          className="w-full bg-transparent text-lg outline-none placeholder:text-gray-400 dark:text-white text-gray-900"
        />
      </div>

      {/* Session list placeholder */}
      <div className="flex-1 overflow-y-auto px-2 py-2">
        <div className="px-3 py-2 text-xs font-semibold text-gray-500 uppercase tracking-wider">
          Sessions
        </div>
        <div className="space-y-1">
          {/* Placeholder items */}
          <div className="px-3 py-2 rounded-lg hover:bg-white/10 cursor-pointer transition-colors">
            <div className="flex items-center justify-between">
              <span className="dark:text-white text-gray-900 font-medium">Main Session</span>
              <span className="text-xs text-gray-500">2m ago</span>
            </div>
            <span className="text-sm text-gray-400">telegram · claude-opus-4-6</span>
          </div>
        </div>
      </div>

      {/* Status bar */}
      <div className="px-4 py-2 border-t border-white/10 flex items-center justify-between text-xs text-gray-500">
        <span className="flex items-center gap-1.5">
          <span className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-green-500' : 'bg-red-500'}`} />
          {connected ? 'Connected' : 'Disconnected'}
        </span>
        <span>⌘J to toggle</span>
      </div>
    </div>
  )
}

export default App