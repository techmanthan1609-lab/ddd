# LiveKit Voice Room

Real-time voice communication between multiple users, plus an AI agent that
joins on request, built with React and LiveKit.

## Project Structure

```
livekit-voice-app/
├── client/          # React + Vite frontend (port 3000)
│   └── src/
│       ├── App.jsx
│       └── components/
│           ├── JoinScreen.jsx   # Name / room entry form
│           └── VoiceRoom.jsx    # Live room, participant tiles, agent invite
├── server/          # Express token + dispatch server (port 4000)
│   └── src/
│       └── index.js
├── agent/           # Python LiveKit agent worker
│   ├── agent.py
│   └── README.md
└── package.json     # Root workspace (runs client + server together)
```

## How the pieces fit together

```
React client  ──(GET /api/token)──▶  Express server  ──▶  LiveKit server
     │                                      │                    ▲
     │ (joins room with token)              │ (createDispatch)   │
     └──────────────────────────────────────┼────────────────────┤
                                              ▼                    │
                                     "voice-assistant" job ──▶ Agent worker
                                                                    │
                                                          joins same room,
                                                          publishes audio
```

The agent worker registers with `agent_name="voice-assistant"`, so LiveKit
does **not** auto-join it to new rooms. It only joins when the server calls
`AgentDispatchClient.createDispatch()` — which happens when a user clicks
**"Invite AI agent"** in the room UI.

## Prerequisites

- Node.js 20+
- Python 3.10+
- Docker (to run LiveKit server locally)
- A free Groq Cloud API key (https://console.groq.com) for the agent's STT/LLM/TTS

---

## Step 1 — Start LiveKit Server (Docker)

```bash
docker run -d \
  --name livekit-dev \
  -p 7880:7880 \
  -p 7881:7881 \
  -p 7882:7882/udp \
  -e LIVEKIT_KEYS="devkey: secret" \
  livekit/livekit-server \
  --dev \
  --bind 0.0.0.0
```

| Port | Purpose |
|------|---------|
| 7880 | WebSocket signalling (HTTP/WS) |
| 7881 | WebRTC TCP fallback |
| 7882/udp | WebRTC UDP media (main audio path) |

Check it's running: `docker logs livekit-dev`
Stop / restart: `docker stop livekit-dev` / `docker start livekit-dev`

---

## Step 2 — Configure and run the client + token server

```bash
cp server/.env.example server/.env     # defaults match the Docker command above
npm install                             # installs both client and server workspaces
npm run dev                             # starts server (4000) and client (3000) together
```

Open http://localhost:3000, enter your name and a room name, and click
**Join room**. At this point you can talk to other browser tabs in the same
room — there's no agent yet.

---

## Step 3 — Run the agent and invite it into a room

```bash
cd agent
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python agent.py download-files          # downloads Silero VAD weights
cp .env.example .env.local              # fill in GROQ_API_KEY + LIVEKIT_* values
python agent.py dev                     # starts the agent worker, idle until dispatched
```

Back in the browser, click **"🤖 Invite AI agent"** in the room header. The
server creates an explicit dispatch, the worker picks up the job, and the
agent's tile appears in the grid once it joins and greets the room.

See `agent/README.md` for more detail on how explicit dispatch works and
how to trigger it from the LiveKit CLI directly.

---

## Environment Variables

**server/.env**

| Variable | Default | Description |
|---|---|---|
| `LIVEKIT_URL` | `ws://localhost:7880` | WebSocket URL of your LiveKit server |
| `LIVEKIT_API_KEY` | `devkey` | API key (matches `--dev` Docker key) |
| `LIVEKIT_API_SECRET` | `secret` | API secret |
| `AGENT_NAME` | `voice-assistant` | Must match `agent_name` in `agent/agent.py` |
| `PORT` | `4000` | Token server port |

**agent/.env.local**

| Variable | Description |
|---|---|
| `LIVEKIT_URL` / `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` | Must match `server/.env` |
| `GROQ_API_KEY` | Powers STT, LLM, and TTS for the agent |

---

