import { useState } from 'react'
import JoinScreen from './components/JoinScreen.jsx'
import VoiceRoom from './components/VoiceRoom.jsx'

export default function App() {
  const [session, setSession] = useState(null)

  function handleJoin(nextSession) {
    setSession(nextSession)
  }

  function handleLeave() {
    setSession(null)
  }

  if (!session) {
    return <JoinScreen onJoin={handleJoin} />
  }

  return (
    <VoiceRoom
      session={session}
      onLeave={handleLeave}
    />
  )
}
