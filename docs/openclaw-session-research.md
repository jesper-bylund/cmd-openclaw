# OpenClaw Session Management & Architecture Research

**Research Date:** 2026-03-19  
**Purpose:** Understanding OpenClaw's architecture for building a desktop launcher UI frontend  
**Version:** Based on OpenClaw 2026.3.12 (6472949)

## Executive Summary

OpenClaw provides a sophisticated session management system built around a WebSocket Gateway that serves as the central control plane. The architecture supports:

- **Multi-agent routing:** Multiple isolated AI agents with separate workspaces and session stores
- **Parallel execution:** Subagents and background tasks running concurrently
- **Rich session metadata:** Token counts, models, delivery contexts, and lifecycle information
- **WebSocket API:** Full-featured control plane API for external clients

## 1. OpenClaw Session Model

### Session Architecture

OpenClaw treats **one direct-chat session per agent** as primary, with sophisticated routing and isolation:

- **Session Keys:** Follow pattern `agent:<agentId>:<scope>:<identifier>`
  - Main direct chats: `agent:main:main` (default)
  - Groups: `agent:main:<channel>:group:<id>`
  - Cron jobs: `agent:main:cron:<uuid>`
  - Subagents: `agent:main:subagent:<uuid>`
  - Cross-agent: `agent:<agentId>:<scope>`

### Session Types and Scoping

```typescript
// Session kinds returned by API
type SessionKind = "main" | "group" | "cron" | "hook" | "node" | "other"

// DM scope options for isolation
type DMScope = "main" | "per-peer" | "per-channel-peer" | "per-account-channel-peer"
```

**Security Note:** Default `dmScope: "main"` shares context between all DMs. For multi-user setups, use `"per-channel-peer"` to isolate sessions per user.

### Session Persistence

- **Store Location:** `~/.openclaw/agents/<agentId>/sessions/sessions.json`
- **Transcripts:** `~/.openclaw/agents/<agentId>/sessions/<sessionId>.jsonl`
- **Gateway Ownership:** All session state is owned by the gateway (not UI clients)
- **Maintenance:** Automatic pruning, rotation, and cleanup based on configurable policies

### Session Lifecycle

- **Reset Policy:** Sessions are reused until they expire
- **Daily Reset:** Default 4:00 AM local time on gateway host
- **Idle Reset:** Optional sliding window (configurable per session type)
- **Manual Reset:** `/new` or `/reset` commands trigger fresh sessions

## 2. Subagent Architecture

### Spawning and Management

OpenClaw supports sophisticated subagent spawning via the `sessions_spawn` tool:

```typescript
interface SpawnParams {
  task: string;           // Required: task description
  label?: string;         // Optional: for logs/UI
  agentId?: string;       // Cross-agent spawning (if allowed)
  model?: string;         // Override model
  thinking?: string;      // Override thinking level
  runTimeoutSeconds?: number;
  thread?: boolean;       // Request thread-bound routing
  mode?: "run" | "session"; // Default: "run", "session" requires thread=true
  cleanup?: "delete" | "keep"; // Default: "keep"
  sandbox?: "inherit" | "require"; // Sandbox requirements
  attachments?: Array<{    // Subagent runtime only
    name: string;
    content: string;
    encoding?: "utf8" | "base64";
    mimeType?: string;
  }>;
}
```

### Runtime vs ACP

**Subagent Runtime (Default):**
- Session key: `agent:<agentId>:subagent:<uuid>`
- Full tool access minus session tools
- Cannot spawn additional subagents
- Auto-archived after completion

**ACP Runtime:**
- Session key: `agent:<agentId>:acp:<uuid>`
- Different execution context (ACP harness)
- Primarily for coding tasks (Codex, Claude Code, Pi agents)
- Thread-bound routing available on supported channels

### Parallel Execution

**Multiple parallel sessions are fully supported:**
- Each session has independent context and state
- Session tools can interact across sessions (`sessions_send`, `sessions_list`)
- Cross-agent communication requires explicit allowlisting
- Subagents can spawn additional sessions via parent agent

**Thread-bound vs One-shot:**
- **Thread-bound:** `thread=true, mode="session"` creates persistent sessions
- **One-shot:** Default behavior for single-task completion
- Discord thread bindings controlled by `session.threadBindings.*`

## 3. Gateway API Surface

### WebSocket Protocol

**Connection Flow:**
1. Client connects to `ws://127.0.0.1:18789` (default)
2. Server sends `connect.challenge` with nonce
3. Client sends signed `connect` request with device identity
4. Server responds with `hello-ok` and optional device token

**Frame Types:**
```typescript
// Request
{
  type: "req",
  id: string,
  method: string,
  params: object
}

// Response  
{
  type: "res", 
  id: string,
  ok: boolean,
  payload?: object,
  error?: object
}

// Event
{
  type: "event",
  event: string, 
  payload: object,
  seq?: number,
  stateVersion?: number
}
```

### Key API Methods

**Session Management:**
- `sessions.list` - List all sessions with metadata
- `sessions.history` - Fetch transcript for specific session
- `sessions.send` - Send message to another session
- `sessions.spawn` - Create subagent session

**Gateway Control:**
- `health` - Gateway health status
- `status` - Gateway status and configuration
- `system-presence` - Connected devices and roles
- `agent` - Run agent request with streaming response

**Channel Operations:**
- `channels.status` - Channel connection status
- `channels.send` - Send via specific channel

### Authentication & Authorization

**Device-based Authentication:**
- Every client must provide device identity and signature
- Gateway issues per-device tokens after pairing
- Local connections can be auto-approved
- Non-local connections require explicit approval

**Role-based Access:**
```typescript
// Roles
type Role = "operator" | "node"

// Operator scopes
type OperatorScope = 
  | "operator.read" 
  | "operator.write" 
  | "operator.admin"
  | "operator.approvals"
  | "operator.pairing"

// Node capabilities
interface NodeCapabilities {
  caps: string[];         // ["camera", "canvas", "screen", "location"]
  commands: string[];     // ["camera.snap", "screen.record", ...]
  permissions: object;    // {"camera.capture": true, ...}
}
```

### Network Configuration

**Default Setup:**
- **Port:** 18789 (WebSocket and HTTP)
- **Bind:** `127.0.0.1` (loopback only)
- **Canvas Host:** `/__openclaw__/canvas/` (same port)
- **A2UI Host:** `/__openclaw__/a2ui/` (same port)

**Remote Access Options:**
- **Tailscale:** Built-in support with `serve` and `funnel` modes
- **SSH Tunnel:** `ssh -N -L 18789:127.0.0.1:18789 user@host`
- **TLS:** Optional with cert pinning support

## 4. Session APIs and Data Shapes

### sessions.list Response Shape

```typescript
interface SessionListResponse {
  ts: number;
  path: string;
  count: number;
  defaults: {
    modelProvider: string;
    model: string;
    contextTokens: number;
  };
  sessions: SessionEntry[];
}

interface SessionEntry {
  key: string;                    // Session key
  kind: SessionKind;              // "main" | "group" | "cron" | "hook" | "node" | "other"
  label?: string;                 // Human-readable label
  displayName?: string;           // Display name for UI
  channel?: string;               // "telegram" | "whatsapp" | "discord" | etc
  chatType?: "direct" | "group";  // Chat type
  spawnedBy?: string;             // Parent session key for subagents
  
  // Lifecycle
  updatedAt: number;              // Last update timestamp
  sessionId: string;              // Unique session ID
  
  // Model & Execution
  modelProvider: string;          // "anthropic" | "openai" | etc
  model: string;                  // Model name
  systemSent: boolean;            // System prompt sent
  abortedLastRun: boolean;        // Last run was aborted
  
  // Token Usage
  inputTokens?: number;           // Input tokens used
  outputTokens?: number;          // Output tokens generated  
  totalTokens?: number;           // Total tokens in session
  contextTokens?: number;         // Context window size
  totalTokensFresh?: boolean;     // Token counts are up-to-date
  
  // Routing & Delivery
  deliveryContext?: {
    channel: string;
    to: string;
    accountId?: string;
  };
  lastChannel?: string;
  lastTo?: string;
  lastAccountId?: string;
  
  // Origin Metadata
  origin?: {
    label: string;
    provider: string;
    from: string;
    to: string;
    surface?: string;
    chatType?: string;
    accountId?: string;
  };
  
  // Optional: Message history (when messageLimit > 0)
  messages?: Array<object>;
}
```

### Example Session Entry

```json
{
  "key": "agent:main:main", 
  "kind": "direct",
  "displayName": "Jesper Bylund (@jesperbylund) id:14966406",
  "chatType": "direct",
  "origin": {
    "label": "Jesper Bylund (@jesperbylund) id:14966406",
    "provider": "telegram", 
    "from": "telegram:14966406",
    "to": "telegram:14966406",
    "surface": "telegram",
    "chatType": "direct",
    "accountId": "default"
  },
  "updatedAt": 1773922935338,
  "sessionId": "58f3a69b-c4cc-4f51-9cb4-4ff715e61a86",
  "systemSent": true,
  "abortedLastRun": false,
  "inputTokens": 4,
  "outputTokens": 1289, 
  "totalTokens": 30442,
  "totalTokensFresh": true,
  "modelProvider": "anthropic",
  "model": "claude-opus-4-6",
  "contextTokens": 200000,
  "deliveryContext": {
    "channel": "telegram",
    "to": "telegram:14966406",
    "accountId": "default"
  },
  "lastChannel": "telegram",
  "lastTo": "telegram:14966406",
  "lastAccountId": "default"
}
```

## 5. Existing CLI and Tooling

### OpenClaw CLI Commands

**Core Gateway Management:**
```bash
openclaw gateway run           # Run gateway foreground
openclaw gateway start         # Start as service
openclaw gateway status        # Status and health check
openclaw gateway call <method> # Direct RPC calls
```

**Session Management:**
```bash
openclaw sessions              # List all sessions
openclaw sessions --active 120 # Sessions from last 2 hours
openclaw sessions --json       # JSON output
openclaw sessions cleanup      # Run maintenance
```

**Agent Control:**
```bash
openclaw agent --message "task" --deliver  # Send to agent
openclaw agents add <id>                   # Add new agent
openclaw agents list --bindings            # Show agent routing
```

**Channel Operations:**
```bash  
openclaw channels status       # Connection status
openclaw message send --target +1555... --message "Hi"
```

### Direct Gateway RPC

The CLI provides direct access to the Gateway WebSocket API:

```bash
# List sessions via Gateway API
openclaw gateway call sessions.list --params '{"activeMinutes": 120}'

# Get session history
openclaw gateway call sessions.history --params '{"sessionKey": "agent:main:main"}'

# Send to session
openclaw gateway call sessions.send --params '{
  "sessionKey": "agent:main:main", 
  "message": "Hello",
  "timeoutSeconds": 30
}'

# Health check
openclaw gateway call health

# System presence (connected devices)
openclaw gateway call system-presence
```

### Existing Dashboard Implementation

The **task-monitor** skill provides a web dashboard example:

**Architecture:**
- **Backend:** Node.js + Express on port 3030
- **Frontend:** Pure HTML/CSS/JS (no frameworks)  
- **Data Source:** `openclaw sessions list --json`
- **Caching:** 30-second TTL with stale-while-revalidate
- **Performance:** <100ms cached, ~15s cold cache

**Key Features:**
- Real-time session monitoring
- Mobile-responsive design
- Auto-refresh every 60 seconds
- JSON API at `/api/status`

## 6. Parallelism and Multi-Agent Support

### Multiple Active Conversations

OpenClaw supports unlimited parallel conversations:

**Session Isolation:**
- Each session has independent context and state
- Token limits apply per-session, not globally
- Sessions can run on different models simultaneously

**Cross-Session Communication:**
- `sessions_send` enables inter-session messaging
- Agent-to-agent communication with allowlisting
- Ping-pong conversations with configurable turn limits

### Multi-Agent Architecture

**Agent Isolation:**
- **Workspace:** Each agent has separate file workspace
- **Sessions:** Independent session stores per agent
- **Auth:** Per-agent authentication profiles  
- **Models:** Different default models per agent

**Agent Routing:**
```typescript
interface AgentBinding {
  agentId: string;
  match: {
    channel?: string;           // Channel-level routing
    accountId?: string;         // Account within channel
    peer?: {                   // Specific peer routing
      kind: "direct" | "group" | "channel";
      id: string;
    };
    guildId?: string;          // Discord guild
    roles?: string[];          // Discord role requirements
    teamId?: string;           // Slack team
  };
}
```

**Configuration Example:**
```json5
{
  agents: {
    list: [
      { 
        id: "main", 
        workspace: "~/.openclaw/workspace-main",
        model: "anthropic/claude-opus-4-6"
      },
      { 
        id: "coding", 
        workspace: "~/.openclaw/workspace-coding",
        model: "anthropic/claude-sonnet-4-5"
      }
    ]
  },
  bindings: [
    { agentId: "coding", match: { channel: "discord" } },
    { agentId: "main", match: { channel: "telegram" } }
  ]
}
```

### Creating Sessions Programmatically

**Via Gateway API:**
- Use `sessions.send` to create sessions implicitly
- Use `agent` method with specific routing
- Subagents created via `sessions.spawn`

**Session Key Generation:**
- Direct chats: Follow `dmScope` configuration
- Groups: Automatically generated from chat metadata
- Manual: Can specify custom session keys for hooks/cron

## 7. Integration Points for Desktop Launcher

### WebSocket Client Requirements

**Mandatory Steps:**
1. Connect to `ws://127.0.0.1:18789` (or configured gateway URL)
2. Wait for `connect.challenge` event with nonce
3. Sign challenge and send `connect` request with device identity
4. Handle `hello-ok` response and store device token
5. Implement request/response correlation via `id` field

**Device Identity:**
```typescript
interface DeviceIdentity {
  id: string;           // Stable device fingerprint
  publicKey: string;    // Ed25519 public key  
  signature: string;    // Signature of challenge + metadata
  signedAt: number;     // Signature timestamp
  nonce: string;        // Server-provided nonce
}
```

### Real-time Session Monitoring

**Event Subscriptions:**
- `event:agent` - Agent run updates (streaming)
- `event:presence` - Device connection changes
- `event:tick` - Periodic heartbeat (15s default)
- `event:shutdown` - Gateway shutdown notification

**Session Updates:**
```bash
# Poll for session changes
setInterval(() => {
  gateway.call('sessions.list', { activeMinutes: 60 })
}, 30000)
```

### UI Data Flow

**Session List View:**
```typescript
// Fetch all sessions
const response = await gateway.call('sessions.list', {
  kinds: ['main', 'group', 'cron'],
  messageLimit: 0  // Don't fetch message history
})

// Display sessions grouped by:
// - Agent ID (multi-agent setups)
// - Channel (telegram, discord, whatsapp)
// - Type (direct, group, cron, subagent)
```

**Session Detail View:**
```typescript
// Get session history
const history = await gateway.call('sessions.history', {
  sessionKey: 'agent:main:main',
  limit: 50,
  includeTools: false
})

// Get real-time updates via events
gateway.on('event:agent', (event) => {
  if (event.payload.sessionKey === selectedSessionKey) {
    updateUI(event.payload)
  }
})
```

### Launching New Conversations

**Direct Agent Interaction:**
```typescript
// Send message to agent
const result = await gateway.call('agent', {
  message: "Hello, how are you?",
  sessionKey: "agent:main:main",  // Optional: target specific session
  model: "anthropic/claude-opus-4-6",  // Optional: override model
  deliver: true  // Send response to channel
}, {
  timeout: 60000,
  expectFinal: true  // Wait for completion
})
```

**Spawn Background Task:**
```typescript
// Create subagent for long-running task
const spawn = await gateway.call('sessions.spawn', {
  task: "Research the latest AI developments and create a summary",
  label: "AI Research",
  model: "anthropic/claude-opus-4-6",
  thinking: "high"
})

console.log(spawn.childSessionKey)  // Monitor via sessions.list
```

## 8. Code Examples

### Basic WebSocket Client

```typescript
import WebSocket from 'ws'
import { createSign } from 'crypto'

class OpenClawClient {
  private ws: WebSocket
  private requestId = 0
  private pendingRequests = new Map()
  private deviceToken?: string

  async connect(url: string) {
    this.ws = new WebSocket(url)
    
    return new Promise((resolve, reject) => {
      this.ws.on('open', () => {
        console.log('Connected to OpenClaw Gateway')
      })

      this.ws.on('message', (data) => {
        const message = JSON.parse(data.toString())
        this.handleMessage(message)
      })

      // Wait for connect.challenge
      this.once('connect.challenge', async (challenge) => {
        try {
          await this.authenticate(challenge)
          resolve(void 0)
        } catch (err) {
          reject(err)
        }
      })
    })
  }

  private async authenticate(challenge: any) {
    const deviceId = this.getDeviceId()
    const { signature, publicKey } = this.signChallenge(challenge.nonce)
    
    const response = await this.call('connect', {
      minProtocol: 3,
      maxProtocol: 3,
      client: {
        id: "desktop-launcher",
        version: "1.0.0", 
        platform: "macos",
        mode: "operator"
      },
      role: "operator",
      scopes: ["operator.read", "operator.write"],
      caps: [],
      commands: [],
      permissions: {},
      auth: { token: process.env.OPENCLAW_GATEWAY_TOKEN },
      locale: "en-US",
      userAgent: "desktop-launcher/1.0.0",
      device: {
        id: deviceId,
        publicKey,
        signature,
        signedAt: Date.now(),
        nonce: challenge.nonce
      }
    })

    if (response.payload?.auth?.deviceToken) {
      this.deviceToken = response.payload.auth.deviceToken
      // Store for future connections
    }
  }

  async call(method: string, params: any = {}): Promise<any> {
    return new Promise((resolve, reject) => {
      const id = `req-${++this.requestId}`
      
      this.pendingRequests.set(id, { resolve, reject })
      
      this.ws.send(JSON.stringify({
        type: 'req',
        id,
        method,
        params
      }))
    })
  }

  private handleMessage(message: any) {
    switch (message.type) {
      case 'res':
        const pending = this.pendingRequests.get(message.id)
        if (pending) {
          this.pendingRequests.delete(message.id)
          if (message.ok) {
            pending.resolve(message)
          } else {
            pending.reject(new Error(message.error?.message))
          }
        }
        break

      case 'event':
        this.emit(message.event, message.payload)
        break
    }
  }

  // Event emitter methods...
  private events = new Map()
  
  on(event: string, handler: Function) {
    if (!this.events.has(event)) {
      this.events.set(event, [])
    }
    this.events.get(event).push(handler)
  }

  once(event: string, handler: Function) {
    const onceHandler = (...args: any[]) => {
      this.off(event, onceHandler)
      handler(...args)
    }
    this.on(event, onceHandler)
  }

  emit(event: string, ...args: any[]) {
    const handlers = this.events.get(event) || []
    handlers.forEach((handler: Function) => handler(...args))
  }

  off(event: string, handler: Function) {
    const handlers = this.events.get(event) || []
    const index = handlers.indexOf(handler)
    if (index !== -1) {
      handlers.splice(index, 1)
    }
  }
}
```

### Session Management Helper

```typescript
class SessionManager {
  constructor(private client: OpenClawClient) {}

  async listSessions(options: {
    kinds?: string[]
    activeMinutes?: number
    agentId?: string
  } = {}) {
    const response = await this.client.call('sessions.list', options)
    return response.payload
  }

  async getSessionHistory(sessionKey: string, limit = 50) {
    const response = await this.client.call('sessions.history', {
      sessionKey,
      limit,
      includeTools: false
    })
    return response.payload
  }

  async sendToSession(
    sessionKey: string, 
    message: string,
    timeoutSeconds = 30
  ) {
    const response = await this.client.call('sessions.send', {
      sessionKey,
      message, 
      timeoutSeconds
    })
    return response.payload
  }

  async spawnSubagent(options: {
    task: string
    label?: string
    agentId?: string
    model?: string
  }) {
    const response = await this.client.call('sessions.spawn', options)
    return response.payload
  }

  // Group sessions by agent and type
  groupSessions(sessions: any[]) {
    const groups: any = {}
    
    for (const session of sessions) {
      const agentId = this.extractAgentId(session.key)
      const type = session.kind
      
      if (!groups[agentId]) groups[agentId] = {}
      if (!groups[agentId][type]) groups[agentId][type] = []
      
      groups[agentId][type].push(session)
    }
    
    return groups
  }

  private extractAgentId(sessionKey: string): string {
    // Extract agent ID from session key like "agent:main:..."
    const parts = sessionKey.split(':')
    return parts[1] || 'unknown'
  }
}
```

### Desktop UI Data Layer

```typescript
interface SessionUIData {
  key: string
  agentId: string
  type: 'main' | 'group' | 'cron' | 'subagent'
  displayName: string
  channel?: string
  lastActive: Date
  tokenUsage: {
    input: number
    output: number
    total: number
    contextSize: number
    percentUsed: number
  }
  status: 'active' | 'idle' | 'error'
  model: string
  provider: string
}

class OpenClawDesktop {
  private client = new OpenClawClient()
  private sessions = new SessionManager(this.client)
  private updateInterval?: NodeJS.Timeout

  async initialize() {
    await this.client.connect('ws://127.0.0.1:18789')
    
    // Subscribe to real-time updates
    this.client.on('agent', this.handleAgentUpdate.bind(this))
    this.client.on('presence', this.handlePresenceUpdate.bind(this))
    
    // Start periodic updates
    this.startPolling()
  }

  async getSessionsForUI(): Promise<SessionUIData[]> {
    const data = await this.sessions.listSessions({
      activeMinutes: 1440  // Last 24 hours
    })
    
    return data.sessions.map(this.transformSessionForUI)
  }

  private transformSessionForUI(session: any): SessionUIData {
    return {
      key: session.key,
      agentId: this.extractAgentId(session.key),
      type: this.mapSessionType(session),
      displayName: session.displayName || session.label || session.key,
      channel: session.channel,
      lastActive: new Date(session.updatedAt),
      tokenUsage: {
        input: session.inputTokens || 0,
        output: session.outputTokens || 0,
        total: session.totalTokens || 0,
        contextSize: session.contextTokens || 0,
        percentUsed: session.totalTokens && session.contextTokens 
          ? (session.totalTokens / session.contextTokens) * 100 
          : 0
      },
      status: session.abortedLastRun ? 'error' : 
               this.isRecentlyActive(session.updatedAt) ? 'active' : 'idle',
      model: session.model,
      provider: session.modelProvider
    }
  }

  private startPolling() {
    this.updateInterval = setInterval(async () => {
      try {
        const sessions = await this.getSessionsForUI()
        this.emit('sessions-updated', sessions)
      } catch (err) {
        console.error('Failed to update sessions:', err)
      }
    }, 30000)  // Update every 30 seconds
  }

  private handleAgentUpdate(payload: any) {
    // Handle real-time agent updates
    this.emit('agent-update', payload)
  }

  private handlePresenceUpdate(payload: any) {
    // Handle device presence changes
    this.emit('presence-update', payload)
  }
}
```

## 9. Recommendations for Desktop Launcher

### Architecture Recommendations

1. **WebSocket-First Design:** Build around the WebSocket API for real-time updates
2. **Device Identity Management:** Implement proper Ed25519 key generation and storage
3. **Token Caching:** Cache device tokens securely for reconnection
4. **Graceful Degradation:** Handle gateway offline scenarios
5. **Multi-Agent Support:** Design UI to handle multiple agents from day one

### UI/UX Considerations

1. **Session Grouping:** Group by agent → channel → type for clarity
2. **Real-time Updates:** Use WebSocket events for immediate UI updates
3. **Token Usage Visualization:** Show context usage percentages
4. **Background Task Monitoring:** Clear indication of running subagents
5. **Quick Actions:** Easy access to common operations (new session, spawn subagent)

### Performance Optimization

1. **Smart Polling:** Use WebSocket events primarily, fallback to polling
2. **Incremental Updates:** Only update changed sessions in UI
3. **Session Filtering:** Allow filtering by active time, agent, channel
4. **Lazy Loading:** Load session history on demand
5. **Connection Pooling:** Reuse WebSocket connection across app

### Security Considerations

1. **Device Pairing:** Implement proper pairing flow for new devices
2. **Token Management:** Secure storage of device tokens
3. **Permission Scopes:** Request minimal required scopes
4. **Local-only Default:** Default to localhost connections, explicit remote setup
5. **TLS Verification:** Implement certificate pinning for remote connections

## 10. Conclusion

OpenClaw provides a comprehensive and well-architected session management system that fully supports the requirements for a desktop launcher UI. The WebSocket-based Gateway API offers rich real-time capabilities, while the session model provides the necessary metadata and control surface for building sophisticated UI experiences.

Key strengths for a desktop launcher implementation:
- **Rich metadata** available per session (tokens, models, timing, routing)
- **Real-time updates** via WebSocket events  
- **Multi-agent support** with proper isolation
- **Parallel execution** capabilities
- **Comprehensive CLI** for testing and debugging
- **Existing dashboard implementation** as reference

The architecture is mature and production-ready, with clear patterns for authentication, session management, and real-time communication that will support a full-featured desktop application.