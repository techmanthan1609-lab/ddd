import { useState } from 'react'
import './JoinScreen.css'

export default function JoinScreen({ onJoin }) {
  const [identity, setIdentity] = useState('')
  const [room, setRoom] = useState('main-room')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  async function handleJoin(e) {
    e.preventDefault()
    if (!identity.trim() || !room.trim()) return

    setLoading(true)
    setError(null)

    try {
      const res = await fetch(
        `/api/token?identity=${encodeURIComponent(identity.trim())}&room=${encodeURIComponent(room.trim())}`
      )
      if (!res.ok) throw new Error(`Token request failed: ${res.status}`)
      const { token, wsUrl } = await res.json()

      onJoin({ token, wsUrl, identity: identity.trim(), room: room.trim() })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="join-screen">
      <div className="join-card">
        <div className="join-header">
          <div className="join-logo">
            <span className="logo-dot" />
            <span className="logo-dot" />
            <span className="logo-dot" />
          </div>
          <h1>Voice Room</h1>
          <p>Real-time voice with an AI agent</p>
        </div>

        <form onSubmit={handleJoin} className="join-form">
          <div className="field">
            <label htmlFor="identity">Your name</label>
            <input
              id="identity"
              type="text"
              placeholder="e.g. Alice"
              value={identity}
              onChange={e => setIdentity(e.target.value)}
              autoFocus
              required
            />
          </div>

          <div className="field">
            <label htmlFor="room">Room name</label>
            <input
              id="room"
              type="text"
              placeholder="e.g. main-room"
              value={room}
              onChange={e => setRoom(e.target.value)}
              required
            />
          </div>

          {error && <p className="join-error">{error}</p>}

          <button type="submit" className="btn-join" disabled={loading}>
            {loading ? 'Joining…' : 'Join room'}
          </button>
        </form>
      </div>
    </div>
  )
}
