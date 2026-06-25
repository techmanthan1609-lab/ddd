import { useEffect, useState,useRef, useCallback } from 'react'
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

function isAgentParticipant(participant) {
  return (
    participant.kind === 'agent' ||
    participant.identity === 'voice-assistant' ||
    participant.name === 'voice-assistant' ||
    participant.identity.toLowerCase().includes('agent')
  )
}

function ParticipantTile({ participant }) {
  const isSpeaking = useIsSpeaking(participant)
  const isAgent = isAgentParticipant(participant)
  const isLocal = participant.isLocal

  return (
    <div
      className={`participant-tile ${
        isSpeaking ? 'speaking' : ''
      } ${isAgent ? 'agent' : ''}`}
    >
      <div className="avatar">
        {isAgent
          ? '🤖'
          : participant.identity.charAt(0).toUpperCase()}
      </div>

      <div className="participant-info">
        <span className="participant-name">
          {participant.identity}

          {isLocal && (
            <span className="you-badge">
              you
            </span>
          )}
        </span>

        {isAgent && (
          <span className="agent-label">
            AI Agent
          </span>
        )}
      </div>

      {isSpeaking && (
        <div className="speaking-indicator">
          <span />
          <span />
          <span />
        </div>
      )}
    </div>
  )
}

function AgentStatus({ participant }) {
  const isSpeaking = useIsSpeaking(participant)

  return (
    <div className="agent-status">
      {isSpeaking
        ? '🤖 Speaking'
        : '🤖 Listening'}
    </div>
  )
}

function AgentControl({ room, agentPresent }) {
  const [status, setStatus] = useState('idle')
  const [errorMsg, setErrorMsg] = useState(null)

  // Prevent duplicate dispatches
  const dispatchRequested = useRef(false)

  const inviteAgent = useCallback(async () => {
    if (agentPresent || dispatchRequested.current) {
      return
    }

    dispatchRequested.current = true
    setStatus('inviting')
    setErrorMsg(null)

    try {
      const res = await fetch('/api/agent/dispatch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ room }),
      })

      if (!res.ok) {
        const body = await res.json().catch(() => ({}))

        dispatchRequested.current = false

        throw new Error(
          body.error || `Dispatch failed: ${res.status}`
        )
      }

      setStatus('waiting')
    } catch (err) {
      dispatchRequested.current = false
      setStatus('error')
      setErrorMsg(err.message)
    }
  }, [room, agentPresent])

  useEffect(() => {
    if (!agentPresent) {
      inviteAgent()
    } else {
      setStatus('connected')
    }
  }, [agentPresent, inviteAgent])

  if (agentPresent) {
    return (
      <span className="agent-pill agent-pill-active">
        🤖 Agent Connected
      </span>
    )
  }

  return (
    <div className="agent-control">
      <button
        className="btn-invite-agent"
        onClick={inviteAgent}
        disabled={
          status === 'inviting' ||
          status === 'waiting'
        }
      >
        {status === 'inviting'
          ? 'Inviting Agent...'
          : status === 'waiting'
          ? 'Waiting for Agent...'
          : 'Invite AI Agent'}
      </button>

      {status === 'error' && (
        <span className="agent-error">
          {errorMsg}
        </span>
      )}
    </div>
  )
}

function RoomContent({
  onLeave,
  room,
}) {
  const participants =
    useParticipants()

  const { localParticipant } =
    useLocalParticipant()

  const connectionState =
    useConnectionState()

  const [micEnabled, setMicEnabled] =
    useState(true)

  const agentParticipant =
    participants.find(
      isAgentParticipant
    )

  const agentPresent =
    !!agentParticipant

  const participantCount =
    participants.length

  async function toggleMic() {
    const enabled =
      !micEnabled

    await localParticipant.setMicrophoneEnabled(
      enabled
    )

    setMicEnabled(enabled)
  }

  return (
    <div className="room-layout">
      <RoomAudioRenderer />

      <header className="room-header">
        <div className="room-meta">
          <span
            className="room-status-dot"
            data-state={
              connectionState
            }
          />

          <span className="room-name">
            {room}
          </span>

          <span className="room-state">
            {connectionState}
          </span>

          <span className="participant-count">
            👥 {participantCount}{' '}
            participants
          </span>
        </div>

        <AgentControl
          room={room}
          agentPresent={
            agentPresent
          }
        />

        <button
          className="btn-leave"
          onClick={onLeave}
        >
          Leave
        </button>
      </header>

      {agentParticipant && (
        <AgentStatus
          participant={
            agentParticipant
          }
        />
      )}

      <main className="participants-grid">
        {participants.map(
          participant => (
            <ParticipantTile
              key={
                participant.sid
              }
              participant={
                participant
              }
            />
          )
        )}

        {participantCount ===
          0 && (
          <p className="empty-room">
            Waiting for others to
            join...
          </p>
        )}
      </main>

      <footer className="room-controls">
        <button
          className={`btn-mic ${
            micEnabled
              ? 'active'
              : 'muted'
          }`}
          onClick={toggleMic}
          title={
            micEnabled
              ? 'Mute microphone'
              : 'Unmute microphone'
          }
        >
          {micEnabled
            ? '🎤'
            : '🔇'}

          <span>
            {micEnabled
              ? 'Mute'
              : 'Unmute'}
          </span>
        </button>
      </footer>
    </div>
  )
}

export default function VoiceRoom({
  token,
  wsUrl,
  room,
  onLeave,
}) {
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
      <RoomContent
        room={room}
        onLeave={onLeave}
      />
    </LiveKitRoom>
  )
}