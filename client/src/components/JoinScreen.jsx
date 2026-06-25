import { useState } from 'react'
import './JoinScreen.css'

export default function JoinScreen({ onJoin }) {
  const [identity, setIdentity] = useState('')
  const [room, setRoom] = useState('main-room')
  const [mode, setMode] = useState('create')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  async function submitJoin(action) {
    if (!identity.trim() || !room.trim()) {
      return
    }

    setLoading(true)
    setError(null)

    const endpoint = action === 'create' ? '/api/rooms' : '/api/token'
    const request =
      action === 'create'
        ? {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              identity: identity.trim(),
              room: room.trim(),
            }),
          }
        : undefined

    try {
      const response = await fetch(
        endpoint +
          (action === 'join'
            ? `?identity=${encodeURIComponent(identity.trim())}&room=${encodeURIComponent(room.trim())}`
            : ''),
        request
      )

      if (!response.ok) {
        const body = await response.json().catch(() => ({}))
        throw new Error(body.error || `Request failed: ${response.status}`)
      }

      const payload = await response.json()

      onJoin({
        token: payload.token,
        wsUrl: payload.wsUrl,
        identity: payload.identity ?? identity.trim(),
        room: payload.room ?? room.trim(),
        isHost: Boolean(payload.isHost),
        roomState: payload.state ?? null,
      })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="join-screen">
      <div className="join-shell">
        <section className="join-hero">
          <div className="join-badge">LiveKit voice rooms</div>
          <h1>Create rooms, invite agents, and control the room from one place.</h1>
          <p>
            Start a room as the host, add selected agents from the sidebar, and
            keep agent responses gated by each agent&apos;s trigger word.
          </p>

          <div className="join-feature-row">
            <span>User creates rooms</span>
            <span>User kicks users</span>
            <span>Invite and remove agents</span>
          </div>
        </section>

        <section className="join-card">
          <div className="mode-switch" role="tablist" aria-label="Join mode">
            <button
              type="button"
              className={mode === 'create' ? 'active' : ''}
              onClick={() => setMode('create')}
            >
              Create room
            </button>
            <button
              type="button"
              className={mode === 'join' ? 'active' : ''}
              onClick={() => setMode('join')}
            >
              Join room
            </button>
          </div>

          <form
            className="join-form"
            onSubmit={event => {
              event.preventDefault()
              submitJoin(mode)
            }}
          >
            <div className="field">
              <label htmlFor="identity">Your name</label>
              <input
                id="identity"
                type="text"
                placeholder="e.g. Alice"
                value={identity}
                onChange={event => setIdentity(event.target.value)}
                autoFocus
                required
              />
            </div>

            <div className="field">
              <label htmlFor="room">Room name</label>
              <input
                id="room"
                type="text"
                placeholder="e.g. team-room"
                value={room}
                onChange={event => setRoom(event.target.value)}
                required
              />
            </div>

            {error && <p className="join-error">{error}</p>}

            <button
              type="submit"
              className="btn-primary"
              disabled={loading}
            >
              {loading
                ? 'Working...'
                : mode === 'create'
                ? 'Create room'
                : 'Join room'}
            </button>
          </form>
        </section>
      </div>
    </div>
  )
}
