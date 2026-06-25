import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import {
  AccessToken,
  AgentDispatchClient,
  RoomServiceClient,
} from 'livekit-server-sdk'

import {
  AVAILABLE_AGENTS,
  buildAgentView,
  findAgent,
  parseRoomMetadata,
  serializeRoomMetadata,
} from './agents.js'

dotenv.config()

const {
  LIVEKIT_URL,
  LIVEKIT_API_KEY,
  LIVEKIT_API_SECRET,
  PORT = 4000,
} = process.env

if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) {
  console.error(
    'Missing LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET in .env'
  )
  process.exit(1)
}

const app = express()
const roomService = new RoomServiceClient(
  LIVEKIT_URL,
  LIVEKIT_API_KEY,
  LIVEKIT_API_SECRET
)
const dispatchClient = new AgentDispatchClient(
  LIVEKIT_URL,
  LIVEKIT_API_KEY,
  LIVEKIT_API_SECRET
)

app.use(
  cors({
    origin: ['http://localhost:3000'],
    methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  })
)
app.use(express.json())

function createToken(identity, room) {
  const token = new AccessToken(
    LIVEKIT_API_KEY,
    LIVEKIT_API_SECRET,
    {
      identity,
      ttl: '10m',
    }
  )

  token.addGrant({
    roomJoin: true,
    room,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  })

  return token.toJwt()
}

async function loadRoomSnapshot(roomName) {
  const rooms = await roomService.listRooms([roomName])
  const room = rooms.find(candidate => candidate.name === roomName)

  if (!room) {
    return null
  }

  const [participants, dispatches] = await Promise.all([
    roomService.listParticipants(roomName).catch(() => []),
    dispatchClient.listDispatch(roomName).catch(() => []),
  ])

  const metadata = parseRoomMetadata(room.metadata)

  return {
    room,
    metadata,
    participants,
    dispatches,
  }
}

function assertHostAccess(snapshot, requesterIdentity) {
  if (!requesterIdentity) {
    const error = new Error('requesterIdentity is required')
    error.statusCode = 400
    throw error
  }

  if (!snapshot) {
    const error = new Error('room not found')
    error.statusCode = 404
    throw error
  }

  if (!snapshot.metadata.hostIdentity) {
    const error = new Error(
      'room does not have a host yet. Create the room from the create-room flow first.'
    )
    error.statusCode = 403
    throw error
  }

  if (snapshot.metadata.hostIdentity !== requesterIdentity) {
    const error = new Error('only the room host can manage this room')
    error.statusCode = 403
    throw error
  }
}

async function updateRoomMetadata(roomName, mutate) {
  const snapshot = await loadRoomSnapshot(roomName)

  if (!snapshot) {
    const error = new Error('room not found')
    error.statusCode = 404
    throw error
  }

  const nextMetadata = mutate(snapshot.metadata)
  const serialized = serializeRoomMetadata(nextMetadata)

  await roomService.updateRoomMetadata(roomName, serialized)

  return {
    ...snapshot,
    metadata: nextMetadata,
  }
}

async function ensureSelectedAgent(roomName, agentId) {
  await updateRoomMetadata(roomName, current => {
    const selected = new Set(current.selectedAgentIds ?? [])
    selected.add(agentId)

    return {
      ...current,
      selectedAgentIds: [...selected],
    }
  })
}

async function removeSelectedAgent(roomName, agentId) {
  await updateRoomMetadata(roomName, current => {
    const selected = new Set(current.selectedAgentIds ?? [])
    selected.delete(agentId)

    return {
      ...current,
      selectedAgentIds: [...selected],
    }
  })
}

async function buildRoomState(roomName) {
  const snapshot = await loadRoomSnapshot(roomName)

  if (!snapshot) {
    return null
  }

  return {
    room: {
      name: snapshot.room.name,
      metadata: snapshot.room.metadata,
      createdAt: snapshot.metadata.createdAt,
      hostIdentity: snapshot.metadata.hostIdentity,
      selectedAgentIds: snapshot.metadata.selectedAgentIds,
    },
    participants: snapshot.participants.map(participant => ({
      sid: participant.sid,
      identity: participant.identity,
      name: participant.name ?? null,
      kind: participant.kind,
      metadata: participant.metadata ?? null,
      tracks: participant.tracks ?? [],
    })),
    agents: buildAgentView({
      participants: snapshot.participants,
      dispatches: snapshot.dispatches,
      metadata: snapshot.metadata,
    }),
  }
}

app.get('/health', (_, res) => {
  res.json({
    status: 'ok',
    livekitUrl: LIVEKIT_URL,
    availableAgents: AVAILABLE_AGENTS.length,
  })
})

app.get('/api/agents', (_, res) => {
  res.json({
    agents: AVAILABLE_AGENTS,
  })
})

app.post('/api/rooms', async (req, res) => {
  const { identity, room } = req.body || {}

  if (!identity || !room) {
    return res.status(400).json({
      error: 'identity and room are required',
    })
  }

  try {
    const existing = await roomService.listRooms([String(room)])

    if (existing.length > 0) {
      return res.status(409).json({
        error: 'room already exists',
      })
    }

    await roomService.createRoom({
      name: String(room),
      metadata: serializeRoomMetadata({
        hostIdentity: String(identity),
        createdAt: new Date().toISOString(),
        selectedAgentIds: [],
      }),
    })

    const token = await createToken(String(identity), String(room))
    const state = await buildRoomState(String(room))

    return res.json({
      token,
      wsUrl: LIVEKIT_URL,
      room: String(room),
      identity: String(identity),
      isHost: true,
      state,
    })
  } catch (err) {
    console.error('create room error:', err)

    return res.status(500).json({
      error: 'failed to create room',
      details: err.message,
    })
  }
})

app.get('/api/token', async (req, res) => {
  const { identity, room } = req.query

  if (!identity || !room) {
    return res.status(400).json({
      error: 'identity and room query params are required',
    })
  }

  try {
    const token = await createToken(String(identity), String(room))

    return res.json({
      token,
      wsUrl: LIVEKIT_URL,
      room: String(room),
      identity: String(identity),
      isHost: false,
    })
  } catch (err) {
    console.error('token generation failed:', err)

    return res.status(500).json({
      error: 'failed to create token',
    })
  }
})

app.get('/api/rooms/:room/state', async (req, res) => {
  const { room } = req.params

  try {
    const state = await buildRoomState(room)

    if (!state) {
      return res.status(404).json({
        error: 'room not found',
      })
    }

    return res.json(state)
  } catch (err) {
    console.error('room state error:', err)

    return res.status(500).json({
      error: 'failed to load room state',
      details: err.message,
    })
  }
})

app.post('/api/rooms/:room/participants/:identity/kick', async (req, res) => {
  const { room, identity } = req.params
  const { requesterIdentity } = req.body || {}

  try {
    const snapshot = await loadRoomSnapshot(room)
    assertHostAccess(snapshot, requesterIdentity)

    if (snapshot.participants.every(participant => participant.identity !== identity)) {
      return res.status(404).json({
        error: 'participant not found',
      })
    }

    try {
      await roomService.removeParticipant(room, identity)
    } catch (err) {
      if (err?.statusCode !== 404) {
        throw err
      }
    }

    return res.json({
      removed: true,
    })
  } catch (err) {
    console.error('kick participant error:', err)

    return res.status(err.statusCode || 500).json({
      error: err.message || 'failed to kick participant',
    })
  }
})

app.post('/api/rooms/:room/agents/:agentId/invite', async (req, res) => {
  const { room, agentId } = req.params
  const { requesterIdentity } = req.body || {}

  try {
    const agent = findAgent(agentId)

    if (!agent) {
      return res.status(404).json({
        error: 'agent not found',
      })
    }

    const snapshot = await loadRoomSnapshot(room)
    assertHostAccess(snapshot, requesterIdentity)

    const existingDispatch = snapshot.dispatches.find(
      dispatch => dispatch.agentName === agent.agentName
    )

    if (!existingDispatch) {
      await dispatchClient.createDispatch(room, agent.agentName, {
        metadata: JSON.stringify({
          invitedBy: requesterIdentity,
          triggerWord: agent.triggerWord,
          invitedAt: new Date().toISOString(),
        }),
      })
    }

    await ensureSelectedAgent(room, agent.id)

    const state = await buildRoomState(room)

    return res.json({
      invited: true,
      agent,
      state,
    })
  } catch (err) {
    console.error('invite agent error:', err)

    return res.status(err.statusCode || 500).json({
      error: err.message || 'failed to invite agent',
    })
  }
})

app.delete('/api/rooms/:room/agents/:agentId', async (req, res) => {
  const { room, agentId } = req.params
  const { requesterIdentity } = req.body || {}

  try {
    const agent = findAgent(agentId)

    if (!agent) {
      return res.status(404).json({
        error: 'agent not found',
      })
    }

    const snapshot = await loadRoomSnapshot(room)
    assertHostAccess(snapshot, requesterIdentity)

    const existingDispatch = snapshot.dispatches.find(
      dispatch => dispatch.agentName === agent.agentName
    )

    if (existingDispatch) {
      try {
        await dispatchClient.deleteDispatch(existingDispatch.id, room)
      } catch (err) {
        if (err?.statusCode !== 404) {
          throw err
        }
      }
    }

    const connectedParticipant = snapshot.participants.find(
      participant =>
        participant.identity === agent.agentName ||
        participant.name === agent.agentName
    )

    if (connectedParticipant) {
      try {
        await roomService.removeParticipant(room, connectedParticipant.identity)
      } catch (err) {
        if (err?.statusCode !== 404) {
          throw err
        }
      }
    }

    await removeSelectedAgent(room, agent.id)

    const state = await buildRoomState(room)

    return res.json({
      removed: true,
      agent,
      state,
    })
  } catch (err) {
    console.error('remove agent error:', err)

    return res.status(err.statusCode || 500).json({
      error: err.message || 'failed to remove agent',
    })
  }
})

app.listen(PORT, () => {
  console.log(`Room control server running at http://localhost:${PORT}`)
  console.log(`Available agents: ${AVAILABLE_AGENTS.map(agent => agent.agentName).join(', ')}`)
})
