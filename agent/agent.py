import logging
from dotenv import load_dotenv

from livekit import agents
from livekit.agents import (
    Agent,
    AgentSession,
    JobContext,
    RoomInputOptions,
)

from livekit.plugins import silero, groq, deepgram

load_dotenv(".env.local")
load_dotenv(".env")

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("voice-agent")

AGENT_NAME = "voice-assistant"

INSTRUCTIONS = """
You are a helpful AI assistant in a multi-user voice room.

Rules:
- Listen to all participants.
- Multiple users may speak.
- Respond conversationally.
- Keep answers short.
- Address users by name when possible.
- If multiple users ask questions, answer them one at a time.
- If a question is unclear, ask who was speaking.
- Avoid long monologues.
- Speak naturally like you're in a conference call.
"""


class VoiceAssistant(Agent):
    def __init__(self):
        super().__init__(instructions=INSTRUCTIONS)


async def entrypoint(ctx: JobContext):
    logger.info("Joining room: %s", ctx.room.name)

    await ctx.connect()

    # Track participants
    @ctx.room.on("participant_connected")
    def participant_connected(participant):
        logger.info(
            "Participant joined: %s",
            participant.identity,
        )

    @ctx.room.on("participant_disconnected")
    def participant_disconnected(participant):
        logger.info(
            "Participant left: %s",
            participant.identity,
        )

    session = AgentSession(
        vad=silero.VAD.load(),

        # Better real-time voice recognition
        stt=deepgram.STT(
            model="nova-3",
            language="en-US",
        ),

        llm=groq.LLM(
            model="llama-3.3-70b-versatile",
        ),

        tts=deepgram.TTS(
            model="aura-2-asteria-en",
        ),

        allow_interruptions=True,
    )

    await session.start(
        room=ctx.room,
        agent=VoiceAssistant(),
        room_input_options=RoomInputOptions(),
    )

    participants = [
        p.identity
        for p in ctx.room.remote_participants.values()
    ]

    if participants:
        greeting = (
            f"Hello everyone. I can see "
            f"{', '.join(participants)}. "
            f"I'm here to help. What would you like to discuss?"
        )
    else:
        greeting = (
            "Hello. I'm your AI assistant. "
            "How can I help today?"
        )

    await session.generate_reply(
        instructions=greeting
    )

    logger.info(
        "Agent session started in room: %s",
        ctx.room.name,
    )


if __name__ == "__main__":
    agents.cli.run_app(
        agents.WorkerOptions(
            entrypoint_fnc=entrypoint,
            agent_name=AGENT_NAME,
        )
    )