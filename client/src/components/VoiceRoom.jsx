import { useEffect, useState } from 'react'
import {
  LiveKitRoom,
  RoomAudioRenderer,
  useConnectionState,
  useIsSpeaking,
  useLocalParticipant,
  useParticipants,
  useRoomContext,
  useTranscriptions,
} from '@livekit/components-react'
import { RoomEvent } from 'livekit-client'

import '@livekit/components-styles'
import './VoiceRoom.css'

function isAgentParticipant(participant, agents) {
  return (
    participant.kind === 'agent' ||
    agents.some(
      agent =>
        agent.agentName === participant.identity ||
        agent.agentName === participant.name
    )
  )
}

function ParticipantTile({ participant, isAgent, canKick, onKick }) {
  const isSpeaking = useIsSpeaking(participant)
  const isLocal = participant.isLocal
  const roleLabel = isAgent ? 'Agent' : 'User'

  return (
    <article
      className={`participant-tile ${isSpeaking ? 'speaking' : ''} ${isAgent ? 'agent' : ''}`}
    >
      <div className="avatar">
        {isAgent ? 'A' : participant.identity.slice(0, 1).toUpperCase()}
      </div>

      <div className="participant-info">
        <div className="participant-topline">
          <span className="participant-name">
            {participant.identity}
            {isLocal && <span className="you-badge">you</span>}
          </span>
          <span className={`role-chip ${isAgent ? 'agent' : 'user'}`}>
            {roleLabel}
          </span>
        </div>

        {participant.name && participant.name !== participant.identity && (
          <div className="participant-subtitle">{participant.name}</div>
        )}
      </div>

      {canKick && (
        <button className="ghost-action danger" onClick={onKick}>
          Kick
        </button>
      )}

      {isSpeaking && (
        <div className="speaking-indicator" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      )}
    </article>
  )
}

function AgentCard({ agent, isHost, onInvite, onRemove, busy }) {
  const status = agent.connected
    ? 'Connected'
    : agent.selected
    ? 'Invited'
    : 'Available'

  return (
    <article className={`agent-card ${agent.connected ? 'connected' : ''}`}>
      <div className="agent-card-header">
        <div>
          <h4>{agent.label}</h4>
          <p>{agent.description}</p>
        </div>
        <span className="trigger-pill">{agent.triggerWord}</span>
      </div>

      <div className="agent-card-meta">
        <span className={`status-pill ${agent.connected ? 'active' : ''}`}>
          {status}
        </span>
        <span className="agent-name">{agent.agentName}</span>
      </div>

      {isHost && (
        <div className="agent-card-actions">
          {agent.selected ? (
            <button
              className="ghost-action danger"
              onClick={onRemove}
              disabled={busy}
            >
              Remove
            </button>
          ) : (
            <button className="ghost-action" onClick={onInvite} disabled={busy}>
              Invite
            </button>
          )}
        </div>
      )}
    </article>
  )
}

function getTranscriptTime(item) {
  return item.timestamp || item.streamInfo?.timestamp || Date.now()
}

function normalizeHookTranscript(item) {
  return {
    id: item.streamInfo.id,
    speaker: item.participantInfo.identity,
    topic: item.streamInfo.topic || 'transcription',
    text: item.text,
    final: true,
    timestamp: item.streamInfo.timestamp || Date.now(),
  }
}

function useRoomTranscripts() {
  const room = useRoomContext()
  const hookTranscriptions = useTranscriptions({ room })
  const [eventTranscripts, setEventTranscripts] = useState([])

  useEffect(() => {
    function onTranscriptionReceived(segments, participant, publication) {
      setEventTranscripts(current => {
        const next = new Map(current.map(item => [item.id, item]))

        segments.forEach(segment => {
          next.set(segment.id, {
            id: segment.id,
            speaker: participant?.identity || 'unknown',
            topic: publication?.source || 'transcription',
            text: segment.text,
            final: segment.final,
            timestamp: Date.now(),
          })
        })

        return [...next.values()].slice(-50)
      })
    }

    room.on(RoomEvent.TranscriptionReceived, onTranscriptionReceived)

    return () => {
      room.off(RoomEvent.TranscriptionReceived, onTranscriptionReceived)
    }
  }, [room])

  const normalizedHookTranscriptions = hookTranscriptions.map(normalizeHookTranscript)
  const merged = new Map()

  eventTranscripts.forEach(item => merged.set(item.id, item))
  normalizedHookTranscriptions.forEach(item => merged.set(item.id, item))

  return [...merged.values()]
    .filter(item => item.text?.trim())
    .sort((a, b) => getTranscriptTime(a) - getTranscriptTime(b))
}

function TranscriptPanel() {
  const transcriptions = useRoomTranscripts()
  const recentTranscripts = transcriptions.slice(-12).reverse()

  return (
    <section className="panel transcript-panel">
      <div className="panel-header">
        <div>
          <h3>Live Transcript</h3>
          <p>Latest spoken text received in the room.</p>
        </div>
      </div>

      <div className="transcript-list">
        {recentTranscripts.length === 0 ? (
          <p className="transcript-empty">Waiting for spoken text...</p>
        ) : (
          recentTranscripts.map(item => (
            <article className="transcript-item" key={item.id}>
              <div className="transcript-meta">
                <span className="transcript-speaker">{item.speaker}</span>
                <span className="transcript-topic">
                  {item.final === false ? 'live' : item.topic}
                </span>
              </div>
              <p className="transcript-text">{item.text}</p>
            </article>
          ))
        )}
      </div>
    </section>
  )
}

function useRoomState(room, initialState = null) {
  const [roomState, setRoomState] = useState(initialState)
  const [loading, setLoading] = useState(!initialState)
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelled = false

    async function loadState() {
      try {
        const response = await fetch(
          `/api/rooms/${encodeURIComponent(room)}/state`
        )

        if (response.status === 404) {
          if (!cancelled) {
            setLoading(true)
            setError(null)
          }

          return
        }

        if (!response.ok) {
          const body = await response.json().catch(() => ({}))
          throw new Error(body.error || `Failed to load room state: ${response.status}`)
        }

        const payload = await response.json()

        if (!cancelled) {
          setRoomState(payload)
          setError(null)
          setLoading(false)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message)
          setLoading(false)
        }
      }
    }

    loadState()
    const timer = window.setInterval(loadState, 3000)

    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [room])

  return { roomState, loading, error, setRoomState }
}

function RoomContent({ session, onLeave }) {
  const participants = useParticipants()
  const { localParticipant } = useLocalParticipant()
  const connectionState = useConnectionState()
  const { roomState, loading, error, setRoomState } = useRoomState(
    session.room,
    session.roomState
  )

  const [micEnabled, setMicEnabled] = useState(true)
  const [busyId, setBusyId] = useState(null)
  const [notice, setNotice] = useState(null)

  const identity = session.identity
  const hostIdentity = roomState?.room?.hostIdentity ?? null
  const isHost = session.isHost || hostIdentity === identity
  const agents = roomState?.agents ?? []
  const humanParticipants = participants.filter(
    participant => !isAgentParticipant(participant, agents)
  )
  const agentParticipants = participants.filter(participant =>
    isAgentParticipant(participant, agents)
  )

  async function mutateRoom(action, target, verb = 'POST') {
    setBusyId(target)
    setNotice(null)

    try {
      const response = await fetch(target, {
        method: verb,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          requesterIdentity: identity,
        }),
      })

      if (!response.ok) {
        const body = await response.json().catch(() => ({}))
        throw new Error(body.error || `Request failed: ${response.status}`)
      }

      const payload = await response.json()
      if (payload.state) {
        setRoomState(payload.state)
      }

      setNotice(action)
    } catch (err) {
      setNotice(err.message)
    } finally {
      setBusyId(null)
    }
  }

  async function toggleMic() {
    const enabled = !micEnabled
    await localParticipant.setMicrophoneEnabled(enabled)
    setMicEnabled(enabled)
  }

  const participantCount = participants.length

  return (
    <div className="room-layout">
      <RoomAudioRenderer />

      <header className="room-header">
        <div className="room-meta">
          <span className="room-status-dot" data-state={connectionState} />

          <div>
            <div className="room-heading-row">
              <span className="room-name">{session.room}</span>
              {isHost && <span className="host-badge">Host</span>}
            </div>

            <div className="room-subtitle">
              {connectionState} - {participantCount} participants
            </div>
          </div>
        </div>

        <div className="room-header-actions">
          {notice && <span className="room-notice">{notice}</span>}
          <button className="btn-leave" onClick={onLeave}>
            Leave
          </button>
        </div>
      </header>

      <div className="room-body">
        <main className="room-main">
          <section className="panel">
            <div className="panel-header">
              <div>
                <h3>Conversation</h3>
                <p>
                  Only invited agents can join the room. Each agent listens for
                  its own trigger word before responding.
                </p>
              </div>
              <span className="panel-count">
                {participantCount} connected
              </span>
            </div>

            <div className="participants-grid">
              {participants.map(participant => {
                const isAgent = isAgentParticipant(participant, agents)
                const canKick =
                  isHost &&
                  !participant.isLocal &&
                  (!isAgent || participant.identity !== identity)

                return (
                  <ParticipantTile
                    key={participant.sid}
                    participant={participant}
                    isAgent={isAgent}
                    canKick={canKick}
                    onKick={() =>
                      mutateRoom(
                        `Removed ${participant.identity}`,
                        `/api/rooms/${encodeURIComponent(session.room)}/participants/${encodeURIComponent(participant.identity)}/kick`
                      )
                    }
                  />
                )
              })}

              {participants.length === 0 && !loading && (
                <p className="empty-room">Waiting for others to join...</p>
              )}
            </div>

            <footer className="room-controls">
              <button
                className={`btn-mic ${micEnabled ? 'active' : 'muted'}`}
                onClick={toggleMic}
                title={
                  micEnabled ? 'Mute microphone' : 'Unmute microphone'
                }
              >
                {micEnabled ? 'Mute mic' : 'Unmute mic'}
              </button>
            </footer>
          </section>

          <TranscriptPanel />
        </main>

        <aside className="room-sidebar">
          <section className="panel sidebar-panel">
            <div className="panel-header">
              <div>
                <h3>Agents</h3>
                <p>Select from the available agents for this room.</p>
              </div>
            </div>

            {error && <p className="panel-error">{error}</p>}

            <div className="agent-list">
              {agents.map(agent => (
                <AgentCard
                  key={agent.id}
                  agent={agent}
                  isHost={isHost}
                  busy={busyId !== null}
                  onInvite={() =>
                    mutateRoom(
                      `Invited ${agent.label}`,
                      `/api/rooms/${encodeURIComponent(session.room)}/agents/${encodeURIComponent(agent.id)}/invite`
                    )
                  }
                  onRemove={() =>
                    mutateRoom(
                      `Removed ${agent.label}`,
                      `/api/rooms/${encodeURIComponent(session.room)}/agents/${encodeURIComponent(agent.id)}`,
                      'DELETE'
                    )
                  }
                />
              ))}
            </div>
          </section>

          <section className="panel sidebar-panel">
            <div className="panel-header">
              <div>
                <h3>Room roster</h3>
                <p>Host-controlled moderation for the human participants.</p>
              </div>
            </div>

            <div className="roster-list">
              {[...humanParticipants, ...agentParticipants].map(participant => {
                const isAgent = isAgentParticipant(participant, agents)
                const canKick =
                  isHost &&
                  !participant.isLocal &&
                  (!isAgent || participant.identity !== identity)

                return (
                  <div className="roster-item" key={participant.sid}>
                    <div>
                      <div className="roster-name">
                        {participant.identity}
                        {participant.isLocal && (
                          <span className="you-badge">you</span>
                        )}
                      </div>
                      <div className="roster-meta">
                        {isAgent ? 'Agent' : 'User'}
                      </div>
                    </div>

                    {canKick && (
                      <button
                        className="ghost-action danger"
                        onClick={() =>
                          mutateRoom(
                            `Removed ${participant.identity}`,
                            `/api/rooms/${encodeURIComponent(session.room)}/participants/${encodeURIComponent(participant.identity)}/kick`
                          )
                        }
                      >
                        Kick
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </section>
        </aside>
      </div>
    </div>
  )
}

export default function VoiceRoom({ session, onLeave }) {
  return (
    <LiveKitRoom
      token={session.token}
      serverUrl={session.wsUrl}
      connect
      audio
      video={false}
      onDisconnected={onLeave}
      className="livekit-room-root"
    >
      <RoomContent session={session} onLeave={onLeave} />
    </LiveKitRoom>
  )
}
