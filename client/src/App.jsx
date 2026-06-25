import { useState } from 'react'
import JoinScreen from './components/JoinScreen.jsx'
import VoiceRoom from './components/VoiceRoom.jsx'

export default function App() {
  // token + wsUrl are set after the user joins
  const [session, setSession] = useState(null)

  function handleJoin({ token, wsUrl, identity, room }) {
    setSession({ token, wsUrl, identity, room })
  }

  function handleLeave() {
    setSession(null)
  }

  if (!session) {
    return <JoinScreen onJoin={handleJoin} />
  }

  return (
    <VoiceRoom
      token={session.token}
      wsUrl={session.wsUrl}
      identity={session.identity}
      room={session.room}
      onLeave={handleLeave}
    />
  )
}
