"""
LiveKit Voice Agent
===================
Uses the modern livekit-agents v1.x API:

  AgentSession  — orchestrates the STT → LLM → TTS pipeline
  Agent         — defines instructions / personality
  WorkerOptions — registers the worker process with LiveKit

Provider stack (all swappable in .env.local):
  VAD  : Silero  (local, offline)
  STT  : Groq Whisper Large v3 Turbo
  LLM  : Groq Llama 3.3 70B Versatile
  TTS  : Groq PlayAI TTS

Step 3 — Explicit dispatch
---------------------------
This worker registers with `agent_name="voice-assistant"` in WorkerOptions.
Once an agent_name is set, LiveKit STOPS auto-dispatching it to every new
room. The agent only joins a room when something explicitly requests it —
in this project, that's the server's POST /api/agent/dispatch endpoint,
which calls AgentDispatchClient.createDispatch(room, "voice-assistant").

Run in dev mode:
    python agent.py dev

Download required model files first (Silero VAD):
    python agent.py download-files
"""

import logging
from dotenv import load_dotenv

from livekit import agents
from livekit.agents import AgentSession, Agent, RoomInputOptions, JobContext
from livekit.plugins import groq, silero, deepgram

# Alternative provider plugins — swap in if you'd rather use these instead
# of Groq. Each needs its own API key in .env.local.
# from livekit.plugins import deepgram, openai, cartesia

# Load .env.local first, then .env as fallback
load_dotenv(".env.local")
load_dotenv(".env")

logger = logging.getLogger("voice-agent")

# Must match AGENT_NAME in server/.env, since the server dispatches by this name
AGENT_NAME = "voice-assistant"


# ── Agent personality / instructions ─────────────────────────────────────────

INSTRUCTIONS = """
You are a friendly, concise voice assistant participating in a multi-user
voice room. Your role is to help all participants in the room.

Guidelines:
- Keep responses short and conversational — this is voice, not text.
- Respond naturally, as if speaking in a group call.
- If multiple people are talking, politely acknowledge each.
- Don't repeat yourself unnecessarily.
- Use plain language; avoid markdown, bullet points, or numbered lists.
- When you're not sure who's speaking, you can ask.
"""


class VoiceAssistant(Agent):
    """
    Subclass Agent to set instructions and any startup behaviour.
    You can override on_user_turn_completed() or other hooks here later.
    """

    def __init__(self) -> None:
        super().__init__(instructions=INSTRUCTIONS)


# ── Entrypoint (called only when explicitly dispatched to a room) ────────────

async def entrypoint(ctx: JobContext):
    """
    Called by the worker each time a job is explicitly dispatched to it.
    ctx.room is the LiveKit Room object — already joined at this point
    after ctx.connect().
    """
    logger.info("Agent joining room: %s", ctx.room.name)

    # Connect to the room (subscribes to all audio tracks by default)
    await ctx.connect()

    # Build the pipeline: VAD → STT → LLM → TTS
    session = AgentSession(
        # Voice Activity Detection — runs locally, no API key needed
        vad=silero.VAD.load(),

        # Speech-to-Text
        stt=groq.STT(model="whisper-large-v3-turbo"),
        # stt=deepgram.STT(model="nova-3", language="en-US"),

        # Large Language Model
        llm=groq.LLM(model="llama-3.3-70b-versatile"),
        # llm=openai.LLM(model="gpt-4o-mini", temperature=0.7),

        # Text-to-Speech
        # tts=groq.TTS(model="playai-tts", voice="Arista-PlayAI"),
        tts=deepgram.TTS(
    model="aura-2-asteria-en",
),
        # tts=cartesia.TTS(model="sonic-3", voice="9626c31c-bec5-4cca-baa8-f8ba9e84c8bc"),

        # Allow the user to interrupt the agent mid-speech
        allow_interruptions=True,
    )

    # Start the session — this wires up everything and connects to the room
    await session.start(
        room=ctx.room,
        agent=VoiceAssistant(),
        room_input_options=RoomInputOptions(
            # Subscribe to audio from ALL participants (not just one)
            # This lets the agent hear everyone in the multi-user room.
        ),
    )

    # Send an initial greeting once the session is ready
    await session.generate_reply(
        instructions="Greet everyone in the room warmly and let them know you're here to help."
    )

    logger.info("Agent session started in room: %s", ctx.room.name)


# ── Worker entry point ────────────────────────────────────────────────────────

if __name__ == "__main__":
    agents.cli.run_app(
        agents.WorkerOptions(
            entrypoint_fnc=entrypoint,
            # Setting agent_name switches this worker to EXPLICIT dispatch:
            # it will no longer auto-join every new room. It only joins when
            # a dispatch is created for "voice-assistant" (see server/src/index.js).
            agent_name=AGENT_NAME,
        )
    )
