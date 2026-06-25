import { useEffect, useState, useCallback } from 'react'
import {
  LiveKitRoom,
  useParticipants,
  useLocalParticipant,
  useIsSpeaking,
  RoomAudioRenderer,
  useConnectionState,
} from '@livekit/components-react'
import '@livekit/components-styles'
import './VoiceRoom.css'

const AGENT_IDENTITY_PREFIX = 'agent-'

function isAgentParticipant(participant) {
  return participant.identity.startsWith(AGENT_IDENTITY_PREFIX) || participant.kind === 'agent'
}

// ── Individual participant tile ──────────────────────────────────────────────
function ParticipantTile({ participant }) {
  const isSpeaking = useIsSpeaking(participant)
  const isAgent = isAgentParticipant(participant)
  const isLocal = participant.isLocal

  return (
    <div className={`participant-tile ${isSpeaking ? 'speaking' : ''} ${isAgent ? 'agent' : ''}`}>
      <div className="avatar">
        {isAgent ? '🤖' : participant.identity.charAt(0).toUpperCase()}
      </div>
      <div className="participant-info">
        <span className="participant-name">
          {participant.identity}
          {isLocal && <span className="you-badge">you</span>}
        </span>
        {isAgent && <span className="agent-label">AI Agent</span>}
      </div>
      {isSpeaking && (
        <div className="speaking-indicator">
          <span /><span /><span />
        </div>
      )}
    </div>
  )
}

// ── Agent dispatch control (Step 3: explicit dispatch, not auto-join) ───────
function AgentControl({ room, agentPresent }) {
  // idle | inviting | error
  const [status, setStatus] = useState('idle')
  const [errorMsg, setErrorMsg] = useState(null)

  const inviteAgent = useCallback(async () => {
    setStatus('inviting')
    setErrorMsg(null)
    try {
      const res = await fetch('/api/agent/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ room }),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error || `Dispatch failed: ${res.status}`)
      }
      // Leave status as 'inviting' — it flips to done once the agent
      // participant actually appears in the room (agentPresent becomes true).
    } catch (err) {
      setStatus('error')
      setErrorMsg(err.message)
    }
  }, [room])

  // Once the agent has joined, drop back to idle so the button can be reused
  // later if the agent ever leaves (e.g. worker restart).
  useEffect(() => {
    if (agentPresent) setStatus('idle')
  }, [agentPresent])

  if (agentPresent) {
    return <span className="agent-pill agent-pill-active">🤖 Agent is in the room</span>
  }

  return (
    <div className="agent-control">
      <button
        className="btn-invite-agent"
        onClick={inviteAgent}
        disabled={status === 'inviting'}
      >
        {status === 'inviting' ? 'Inviting agent…' : '🤖 Invite AI agent'}
      </button>
      {status === 'error' && <span className="agent-error">{errorMsg}</span>}
    </div>
  )
}

// ── Room inner content (needs to be inside <LiveKitRoom>) ────────────────────
function RoomContent({ onLeave, room }) {
  const participants = useParticipants()
  const { localParticipant } = useLocalParticipant()
  const connectionState = useConnectionState()

  const [micEnabled, setMicEnabled] = useState(true)
  const agentPresent = participants.some(isAgentParticipant)

  async function toggleMic() {
    await localParticipant.setMicrophoneEnabled(!micEnabled)
    setMicEnabled(prev => !prev)
  }

  return (
    <div className="room-layout">
      {/* RoomAudioRenderer plays all remote audio tracks automatically */}
      <RoomAudioRenderer />

      <header className="room-header">
        <div className="room-meta">
          <span className="room-status-dot" data-state={connectionState} />
          <span className="room-name">{room}</span>
          <span className="room-state">{connectionState}</span>
        </div>
        <AgentControl room={room} agentPresent={agentPresent} />
        <button className="btn-leave" onClick={onLeave}>Leave</button>
      </header>

      <main className="participants-grid">
        {participants.map(p => (
          <ParticipantTile key={p.identity} participant={p} />
        ))}
        {participants.length === 0 && (
          <p className="empty-room">Waiting for others to join…</p>
        )}
      </main>

      <footer className="room-controls">
        <button
          className={`btn-mic ${micEnabled ? 'active' : 'muted'}`}
          onClick={toggleMic}
          title={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
        >
          {micEnabled ? '🎤' : '🔇'}
          <span>{micEnabled ? 'Mute' : 'Unmute'}</span>
        </button>
      </footer>
    </div>
  )
}

// ── Top-level VoiceRoom — wraps everything in <LiveKitRoom> ─────────────────
export default function VoiceRoom({ token, wsUrl, identity, room, onLeave }) {
  return (
    <LiveKitRoom
      token={token}
      serverUrl={wsUrl}
      connect={true}
      audio={true}
      video={false}
      onDisconnected={onLeave}
      className="livekit-room-root"
    >
      <RoomContent onLeave={onLeave} identity={identity} room={room} />
    </LiveKitRoom>
  )
}
