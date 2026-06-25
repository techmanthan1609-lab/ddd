export const AVAILABLE_AGENTS = [
  {
    id: 'voice-assistant',
    label: 'Voice Assistant',
    agentName: 'voice-assistant',
    triggerWord: 'assistant',
    description: 'General-purpose room helper.',
  },
  {
    id: 'meeting-scribe',
    label: 'Meeting Scribe',
    agentName: 'meeting-scribe',
    triggerWord: 'scribe',
    description: 'Captures notes and recap points.',
  },
  {
    id: 'briefing-coach',
    label: 'Briefing Coach',
    agentName: 'briefing-coach',
    triggerWord: 'coach',
    description: 'Short answers, summaries, and follow-ups.',
  },
]

export function findAgent(agentId) {
  return AVAILABLE_AGENTS.find(agent => agent.id === agentId) ?? null
}

export function findAgentByName(agentName) {
  return AVAILABLE_AGENTS.find(agent => agent.agentName === agentName) ?? null
}

export function parseRoomMetadata(metadata) {
  if (!metadata) {
    return {
      hostIdentity: null,
      createdAt: null,
      selectedAgentIds: [],
    }
  }

  try {
    const parsed = JSON.parse(metadata)

    return {
      hostIdentity: parsed.hostIdentity ?? null,
      createdAt: parsed.createdAt ?? null,
      selectedAgentIds: Array.isArray(parsed.selectedAgentIds)
        ? parsed.selectedAgentIds
        : [],
    }
  } catch {
    return {
      hostIdentity: null,
      createdAt: null,
      selectedAgentIds: [],
    }
  }
}

export function serializeRoomMetadata(metadata) {
  return JSON.stringify({
    hostIdentity: metadata.hostIdentity ?? null,
    createdAt: metadata.createdAt ?? new Date().toISOString(),
    selectedAgentIds: metadata.selectedAgentIds ?? [],
  })
}

export function buildAgentView({ participants, dispatches, metadata }) {
  const participantIdentities = new Set(
    participants.map(participant => participant.identity)
  )
  const participantNames = new Set(
    participants.map(participant => participant.name).filter(Boolean)
  )
  const dispatchByAgentName = new Map(
    dispatches.map(dispatch => [dispatch.agentName, dispatch])
  )
  const selectedAgentIds = new Set(metadata.selectedAgentIds ?? [])

  return AVAILABLE_AGENTS.map(agent => {
    const dispatch = dispatchByAgentName.get(agent.agentName) ?? null
    const connected =
      participantIdentities.has(agent.agentName) ||
      participantNames.has(agent.agentName)

    return {
      ...agent,
      selected: selectedAgentIds.has(agent.id) || Boolean(dispatch),
      connected,
      dispatchId: dispatch?.id ?? null,
      dispatchMetadata: dispatch?.metadata ?? null,
    }
  })
}
