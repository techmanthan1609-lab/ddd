import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import { AccessToken, AgentDispatchClient } from 'livekit-server-sdk'

dotenv.config()

const {
  LIVEKIT_URL,
  LIVEKIT_API_KEY,
  LIVEKIT_API_SECRET,
  AGENT_NAME = 'voice-assistant',
  PORT = 4000,
} = process.env

const dispatchLocks = new Map()

if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) {
  console.error(
    'Missing LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET in .env'
  )
  process.exit(1)
}

const app = express()

app.use(cors(
  {
    origin:["http://localhost:3000"],
    methods:"*"
  }
))
app.use(express.json())

const dispatchClient = new AgentDispatchClient(
  LIVEKIT_URL,
  LIVEKIT_API_KEY,
  LIVEKIT_API_SECRET
)

console.log(`Using agent name: ${AGENT_NAME}`)

/**
 * Generate participant token
 */
app.get('/api/token', async (req, res) => {
  const { identity, room } = req.query

  if (!identity || !room) {
    return res.status(400).json({
      error: 'identity and room query params are required',
    })
  }

  try {
    const token = new AccessToken(
      LIVEKIT_API_KEY,
      LIVEKIT_API_SECRET,
      {
        identity: String(identity),
        ttl: '10m',
      }
    )

    token.addGrant({
      room: String(room),
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    })

    const jwt = await token.toJwt()

    return res.json({
      token: jwt,
      wsUrl: LIVEKIT_URL,
    })
  } catch (err) {
    console.error('Token generation failed:', err)

    return res.status(500).json({
      error: 'failed to create token',
    })
  }
})

/**
 * List room dispatches
 */
app.get('/api/agent/dispatch', async (req, res) => {
  const { room } = req.query

  if (!room) {
    return res.status(400).json({
      error: 'room query param is required',
    })
  }

  try {
    const dispatches = await dispatchClient.listDispatch(String(room))

    return res.json({
      dispatches,
    })
  } catch (err) {
    console.error('list dispatch error:', err)

    return res.status(500).json({
      error: 'failed to list dispatches',
      details: err.message,
    })
  }
})

/**
 * Dispatch agent to room
 */
app.post('/api/agent/dispatch', async (req, res) => {
  const { room } = req.body || {}

  if (!room) {
    return res.status(400).json({
      error: 'room is required',
    })
  }

  try {
    // Prevent concurrent dispatch requests
    if (dispatchLocks.get(room)) {
      return res.json({
        success: true,
        message: 'Dispatch already in progress',
      })
    }

    dispatchLocks.set(room, true)

    try {
      const dispatches =
        await dispatchClient.listDispatch(room)

      const existingDispatch =
        dispatches.find(
          dispatch =>
            dispatch.agentName ===
            AGENT_NAME
        )

      if (existingDispatch) {
        console.log(
          `Agent already dispatched: ${existingDispatch.id}`
        )

        return res.json({
          dispatch: existingDispatch,
          alreadyDispatched: true,
        })
      }

      console.log(
        `Creating dispatch for ${AGENT_NAME} in room ${room}`
      )

      const dispatch =
        await dispatchClient.createDispatch(
          room,
          AGENT_NAME,
          {
            metadata:
              JSON.stringify({
                invitedAt:
                  new Date().toISOString(),
              }),
          }
        )

      console.log(
        `Dispatch created: ${dispatch.id}`
      )

      return res.json({
        dispatch,
        alreadyDispatched: false,
      })
    } finally {
      dispatchLocks.delete(room)
    }
  } catch (err) {
    console.error(
      'create dispatch error:',
      err
    )

    return res.status(500).json({
      error:
        'failed to dispatch agent',
      details: err.message,
    })
  }
})
// app.post('/api/agent/dispatch', async (req, res) => {
//   const { room } = req.body || {}

//   if (!room) {
//     return res.status(400).json({
//       error: 'room is required',
//     })
//   }

//   try {
//     const dispatches = await dispatchClient.listDispatch(room)

//     console.log(
//       `Dispatches for room "${room}":`,
//       JSON.stringify(dispatches, null, 2)
//     )

//     // Reuse only valid dispatches for this agent
//     const existingDispatch = dispatches.find(
//       (dispatch) =>
//         dispatch.agentName &&
//         dispatch.agentName === AGENT_NAME
//     )

//     if (existingDispatch) {
//       console.log(
//         `Agent already dispatched: ${existingDispatch.id}`
//       )

//       return res.json({
//         dispatch: existingDispatch,
//         alreadyDispatched: true,
//       })
//     }

//     // Remove orphaned dispatches
//     for (const dispatch of dispatches) {
//       if (!dispatch.agentName) {
//         try {
//           console.log(
//             `Removing orphaned dispatch: ${dispatch.id}`
//           )

//           await dispatchClient.deleteDispatch(
//             dispatch.id,
//             room
//           )
//         } catch (deleteError) {
//           console.warn(
//             `Failed deleting orphaned dispatch ${dispatch.id}:`,
//             deleteError
//           )
//         }
//       }
//     }

//     console.log(
//       `Creating dispatch for agent "${AGENT_NAME}" in room "${room}"`
//     )

//     const dispatch = await dispatchClient.createDispatch(
//       room,
//       AGENT_NAME,
//       {
//         metadata: JSON.stringify({
//           invitedAt: new Date().toISOString(),
//         }),
//       }
//     )

//     console.log(
//       `Dispatch created successfully: ${dispatch.id}`
//     )

//     return res.json({
//       dispatch,
//       alreadyDispatched: false,
//     })
//   } catch (err) {
//     console.error('create dispatch error:', err)

//     return res.status(500).json({
//       error: 'failed to dispatch agent',
//       details: err.message,
//     })
//   }
// })

/**
 * Remove dispatch
 */
app.delete('/api/agent/dispatch', async (req, res) => {
  const { room, dispatchId } = req.body || {}

  if (!room || !dispatchId) {
    return res.status(400).json({
      error: 'room and dispatchId are required',
    })
  }

  try {
    await dispatchClient.deleteDispatch(dispatchId, room)

    return res.json({
      removed: true,
    })
  } catch (err) {
    console.error('delete dispatch error:', err)

    return res.status(500).json({
      error: 'failed to remove agent',
      details: err.message,
    })
  }
})

/**
 * Health endpoint
 */
app.get('/health', (_, res) => {
  res.json({
    status: 'ok',
    agentName: AGENT_NAME,
    livekitUrl: LIVEKIT_URL,
  })
})

app.listen(PORT, () => {
  console.log(
    `Token + Dispatch Server running at http://localhost:${PORT}`
  )

  console.log(
    `Configured agent name: "${AGENT_NAME}"`
  )
})