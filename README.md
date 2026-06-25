# LiveKit Voice Room

Real-time voice rooms with host controls, selectable agents, and wake-word gated replies.

## What this app supports

- A user can create a room.
- A host can kick other users from the room.
- A host can invite and remove available agents from the room.
- The room UI includes a sidebar of available agents for the current room.
- Only invited agents can listen and speak in the room.
- Each agent only responds when its trigger word is spoken.
- Each agent profile has its own trigger word.

## Project Structure

```text
livekit-voice-app/
|-- client/          # React + Vite frontend
|   `-- src/
|       |-- App.jsx
|       `-- components/
|           |-- JoinScreen.jsx   # Create/join room form
|           `-- VoiceRoom.jsx    # Live room, moderation sidebar, agent controls
|-- server/          # Express token + room control server
|   `-- src/
|       `-- index.js
|-- agent/           # Python LiveKit agent worker
|   |-- agent.py
|   `-- README.md
`-- package.json     # Root workspace
```

## How it works

```text
React client -> Express server -> LiveKit server
    |             |   |   |
    |             |   |   +-- createDispatch / deleteDispatch
    |             |   +------ createRoom / updateRoomMetadata / removeParticipant
    |             +---------- mint participant token
    +------------------------ join room with token
```

The worker registers with an explicit `agent_name`, so it does not auto-join
every room. It only joins when the server creates a dispatch for that
particular agent. The agent also ignores audio unless the configured trigger
word is present in the transcript.

## Prerequisites

- Node.js 20+
- Python 3.10+
- Docker, for the local LiveKit server
- A Groq Cloud API key for the agent STT/LLM/TTS stack

## Step 1 - Start LiveKit Server

```bash
docker run -d --name livekit-dev -p 7880:7880 -p 7881:7881 -p 7882:7882/udp -e LIVEKIT_KEYS="devkey: secret" livekit/livekit-server --dev --bind 0.0.0.0
```

## Step 2 - Run the client and room control server

```bash
cp server/.env.example server/.env
npm install
npm run dev
```

Open http://localhost:3000 and either create a room as host or join an
existing room.

## Step 3 - Run one or more agents

```bash
cd agent
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env.local
python agent.py dev
```

To run multiple agents, start one worker process per agent profile using
matching `AGENT_NAME`, `AGENT_LABEL`, and `TRIGGER_WORD` values.

## Environment variables

**server/.env**

| Variable | Default | Description |
| --- | --- | --- |
| `LIVEKIT_URL` | `ws://localhost:7880` | LiveKit server URL |
| `LIVEKIT_API_KEY` | `devkey` | LiveKit API key |
| `LIVEKIT_API_SECRET` | `secret` | LiveKit API secret |
| `PORT` | `4000` | Express server port |

**agent/.env.local**

| Variable | Description |
| --- | --- |
| `LIVEKIT_URL` / `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` | Must match the room control server |
| `GROQ_API_KEY` | Powers STT, LLM, and TTS |
| `AGENT_NAME` | Must match the `agentName` for a profile in `server/src/agents.js` |
| `AGENT_LABEL` | Human-readable display name for prompts/logs |
| `TRIGGER_WORD` | Word the agent waits for before responding |

## Relevant LiveKit docs

- https://docs.livekit.io/client-sdk-js/
- https://github.com/livekit/server-sdk-js
- https://docs.livekit.io/agents/
