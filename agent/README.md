# LiveKit Agent Worker

This worker joins a room only when the server explicitly dispatches it.
The agent will remain silent unless the configured trigger word is spoken.

## Setup

```bash
cd agent
python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env.local
```

Edit `.env.local` to match one of the agent profiles in
[`server/src/agents.js`](../server/src/agents.js).

## Run

```bash
python agent.py dev
```

## Trigger-word behavior

- The worker listens to final transcripts only.
- If the transcript does not contain the configured `TRIGGER_WORD`, the agent stays silent.
- If the transcript contains the trigger word, the agent removes the trigger
  word from the prompt and responds briefly.
- If only the trigger word was spoken, the agent asks what the user needs.

## Multiple agents

To run more than one agent profile, start one worker process per profile with
matching `AGENT_NAME`, `AGENT_LABEL`, and `TRIGGER_WORD` values.

For example:

```bash
AGENT_NAME=meeting-scribe AGENT_LABEL="Meeting Scribe" TRIGGER_WORD=scribe python agent.py dev
AGENT_NAME=briefing-coach AGENT_LABEL="Briefing Coach" TRIGGER_WORD=coach python agent.py dev
```
