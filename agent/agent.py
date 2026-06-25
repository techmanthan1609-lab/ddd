import asyncio
import logging
import os
import re
from pathlib import Path

from dotenv import load_dotenv

from livekit import agents
from livekit.agents import Agent, AgentSession, JobContext, StopResponse
from livekit.agents.voice.room_io import RoomOptions
from livekit.plugins import deepgram, groq, silero

AGENT_DIR = Path(__file__).resolve().parent

load_dotenv(AGENT_DIR / ".env.local")
load_dotenv(AGENT_DIR / ".env")

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("voice-agent")

AGENT_NAME = os.getenv("AGENT_NAME", "voice-assistant")
AGENT_LABEL = os.getenv("AGENT_LABEL", "Voice Assistant")
TRIGGER_WORD = os.getenv("TRIGGER_WORD", "assistant").strip()

SYSTEM_PROMPT = f"""
You are {AGENT_LABEL}, an invited agent in a multi-user LiveKit voice room.

Rules:c
- Keep every response short, direct, and spoken.
- Do not produce markdown, numbered lists, or long explanations.
- If the user only calls your trigger word, ask what they need.
""".strip()


def extract_triggered_prompt(transcript: str) -> str | None:
    if not transcript:
        return None

    pattern = rf"\b{re.escape(TRIGGER_WORD)}\b"
    if not re.search(pattern, transcript, flags=re.IGNORECASE):
        return None

    cleaned = re.sub(pattern, "", transcript, count=1, flags=re.IGNORECASE)
    cleaned = cleaned.strip(" ,.:;!?-")
    return cleaned or None


class VoiceAssistant(Agent):
    def __init__(self):
        super().__init__(instructions=SYSTEM_PROMPT)

    async def on_user_turn_completed(self, turn_ctx, new_message):
        transcript = new_message.text_content or ""
        triggered_prompt = extract_triggered_prompt(transcript)

        logger.info("Final user transcript: %r", transcript)

        if triggered_prompt is None:
            logger.info(
                "Ignoring transcript because trigger word %r was not present",
                TRIGGER_WORD,
            )
            raise StopResponse()

        if triggered_prompt.strip():
            logger.info("Trigger word matched. Prompt sent to LLM: %r", triggered_prompt)
            new_message.content = [triggered_prompt]
        else:
            logger.info("Trigger word matched without a prompt body")
            new_message.content = [
                "The user only called your trigger word. Ask what they need in one short sentence."
            ]


async def entrypoint(ctx: JobContext):
    logger.info("Agent joining room: %s", ctx.room.name)
    sessions_by_participant = {}

    async def start_participant_session(_, participant):
        if participant.identity in sessions_by_participant:
            return

        logger.info("Starting voice session for participant: %s", participant.identity)

        session = AgentSession(
            stt=groq.STT(model="whisper-large-v3-turbo"),
            llm=groq.LLM(model="llama-3.3-70b-versatile"),
            tts=deepgram.TTS(model="aura-2-asteria-en"),
            vad=silero.VAD.load(),
            turn_handling={
                "interruption": {
                    "enabled": True,
                },
                "preemptive_generation": {
                    "enabled": False,
                },
            },
        )

        def on_transcription(ev):
            logger.info(
                "STT event participant=%s final=%s speaker=%s transcript=%r",
                participant.identity,
                ev.is_final,
                ev.speaker_id,
                ev.transcript,
            )

        session.on("user_input_transcribed", on_transcription)
        sessions_by_participant[participant.identity] = session

        await session.start(
            room=ctx.room,
            agent=VoiceAssistant(),
            record=False,
            room_options=RoomOptions(
                audio_input=True,
                audio_output=True,
                text_output=True,
                participant_identity=participant.identity,
                close_on_disconnect=True,
            ),
        )

        logger.info(
            "Agent session ready for participant: %s with trigger word: %s",
            participant.identity,
            TRIGGER_WORD,
        )

    async def close_participant_session(identity):
        session = sessions_by_participant.pop(identity, None)
        if session is not None:
            logger.info("Closing voice session for participant: %s", identity)
            await session.aclose()

    @ctx.room.on("participant_disconnected")
    def on_participant_disconnected(participant):
        asyncio.create_task(close_participant_session(participant.identity))

    async def close_all_sessions():
        await asyncio.gather(
            *[
                close_participant_session(identity)
                for identity in list(sessions_by_participant)
            ],
            return_exceptions=True,
        )

    ctx.add_shutdown_callback(close_all_sessions)
    ctx.add_participant_entrypoint(start_participant_session)

    await ctx.connect()

    logger.info(
        "Agent session started in room: %s with trigger word: %s",
        ctx.room.name,
        TRIGGER_WORD,
    )


if __name__ == "__main__":
    agents.cli.run_app(
        agents.WorkerOptions(
            entrypoint_fnc=entrypoint,
            agent_name=AGENT_NAME,
        )
    )
