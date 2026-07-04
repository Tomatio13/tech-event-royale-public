import { A2AAgent } from '@mastra/core/a2a'
import { readCompactEnv } from '../env'
import { fetchWithGoogleIdToken } from '../gcp/id-token-fetch'

export const remoteEsAgent = new A2AAgent({
  url: readCompactEnv(
    'ES_AGENT_CARD_URL',
    'http://localhost:4222/api/.well-known/es-agent/agent-card.json',
  ),
  fetch: fetchWithGoogleIdToken,
  timeoutMs: 60_000,
})

export const remoteConnectAgent = new A2AAgent({
  url: readCompactEnv(
    'CONNECT_AGENT_CARD_URL',
    'http://localhost:4333/api/.well-known/connect-agent/agent-card.json',
  ),
  fetch: fetchWithGoogleIdToken,
  timeoutMs: 60_000,
})
