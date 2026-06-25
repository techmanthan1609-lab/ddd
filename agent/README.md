# Voice Agent (explicit dispatch)

This worker registers with `agent_name="voice-assistant"`, which means
LiveKit will **not** auto-join it to every room. It only joins a room when
the token server creates an explicit dispatch for it — i.e. when someone
clicks **"Invite AI agent"** in the React app.

## Setup

```bash
cd agent
python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python agent.py download-files     # downloads Silero VAD weights
cp .env.example .env.local
# fill in GROQ_API_KEY and the LIVEKIT_* values (must match server/.env)
```

## Run

```bash
python agent.py dev
```

The worker connects to your LiveKit server and waits idle — it won't appear
in any room until dispatched.

## Verifying explicit dispatch is working

1. Start the worker (`python agent.py dev`) and leave it running.
2. Join a room from the React client.
3. Click **"Invite AI agent"**.
4. Watch the worker logs — you should see a new job picked up and
   `Agent joining room: <room-name>` logged, and the agent's tile should
   appear in the participant grid a few seconds later.

If you instead want the agent to auto-join as soon as the first participant
connects (no button needed), that's done differently — via a
`RoomConfiguration` with an agent dispatch attached to the access token
itself, rather than `agent_name` + a separate dispatch call. Removing
`agent_name` from `WorkerOptions` would also restore old-style auto-dispatch,
but then the room/server side has no control over when it joins.

## CLI alternative to the "Invite AI agent" button

You can also trigger a dispatch directly with the LiveKit CLI, useful for
debugging without the UI:

```bash
lk dispatch create --agent-name voice-assistant --room <room-name>
```
