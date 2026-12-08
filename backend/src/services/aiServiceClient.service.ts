import { config } from '../config/env'
import { ApiError } from '../utils/ApiError'
import { logStructured } from '../utils/structuredLog'
import {
  copilotReplySchema,
  knowledgeCountSchema,
  knowledgeDeleteSchema,
  type KnowledgeDocument,
  type KnowledgeSourceType,
  type RetrievedSource,
} from '../validation/knowledge.schema'

export interface AiServiceClient {
  ingest(userId: string, documents: KnowledgeDocument[]): Promise<{ sourceCount: number; chunkCount: number }>
  status(userId: string): Promise<{ sourceCount: number; chunkCount: number }>
  deleteSource(userId: string, sourceType: KnowledgeSourceType, sourceId: string): Promise<{ deleted: number }>
  respond(
    userId: string,
    query: string,
    history: Array<{ role: 'user' | 'assistant'; content: string }>,
    requestId?: string,
  ): Promise<{
    answer: string
    sources: RetrievedSource[]
    provider: string
    model: string
  }>
}

export function createAiServiceClient(
  baseUrl = config.aiServiceUrl,
  internalToken = config.aiServiceInternalToken,
  fetchImplementation: typeof fetch = fetch
): AiServiceClient {
  async function request(
    path: string,
    method: 'GET' | 'POST' | 'DELETE',
    body?: unknown,
    requestId?: string,
    operation?: string,
  ) {
    if (!internalToken) throw new ApiError(503, 'AI service authentication is not configured')

    const requestUrl = new URL(path.replace(/^\//, ''), `${new URL(baseUrl).origin}/`)
    const startedAt = Date.now()
    if (requestId && operation) {
      logStructured('copilot.ai_service.request.started', {
        request_id: requestId,
        operation,
        method,
        timeout_ms: method === 'POST' ? 120_000 : 30_000,
      })
    }

    let response: Response
    try {
      response = await fetchImplementation(requestUrl, {
        method,
        headers: {
          'X-Internal-Token': internalToken,
          ...(requestId ? { 'X-Request-ID': requestId } : {}),
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(method === 'POST' ? 120_000 : 30_000),
      })
    } catch (error) {
      const errorName = error instanceof Error ? error.name : 'UnknownError'
      const timedOut = errorName === 'TimeoutError' || errorName === 'AbortError'
      if (requestId && operation) {
        logStructured('copilot.ai_service.request.failed', {
          request_id: requestId,
          operation,
          stage: 'network',
          error_code: timedOut ? 'TIMEOUT' : errorName,
          duration_ms: Date.now() - startedAt,
        }, 'error')
      }
      throw new ApiError(
        timedOut ? 504 : 502,
        timedOut ? 'Copilot service timed out' : 'AI service is unavailable',
      )
    }

    if (!response.ok) {
      if (requestId && operation) {
        logStructured('copilot.ai_service.request.failed', {
          request_id: requestId,
          operation,
          stage: 'response',
          status: response.status,
          error_code: `AI_SERVICE_HTTP_${response.status}`,
          duration_ms: Date.now() - startedAt,
        }, 'error')
      }
      throw new ApiError(response.status === 503 ? 503 : 502, 'AI service could not complete the request')
    }

    try {
      const output = await response.json() as unknown
      if (requestId && operation) {
        logStructured('copilot.ai_service.request.completed', {
          request_id: requestId,
          operation,
          status: response.status,
          duration_ms: Date.now() - startedAt,
        })
      }
      return output
    } catch (error) {
      const errorName = error instanceof Error ? error.name : 'UnknownError'
      const timedOut = errorName === 'TimeoutError' || errorName === 'AbortError'
      if (requestId && operation) {
        logStructured('copilot.ai_service.request.failed', {
          request_id: requestId,
          operation,
          stage: timedOut ? 'response_read' : 'response_parse',
          error_code: timedOut ? 'TIMEOUT' : errorName,
          duration_ms: Date.now() - startedAt,
        }, 'error')
      }
      if (timedOut) throw new ApiError(504, 'Copilot service timed out')
      throw new ApiError(502, 'AI service returned an invalid response')
    }
  }

  return {
    async ingest(userId, documents) {
      const output = await request('/internal/v1/knowledge/ingest', 'POST', { userId, documents }, undefined, 'knowledge.ingest')
      const parsed = knowledgeCountSchema.safeParse(output)
      if (!parsed.success) throw new ApiError(502, 'AI service returned invalid ingestion status')
      return parsed.data
    },

    async status(userId) {
      const path = `/internal/v1/knowledge/status?userId=${encodeURIComponent(userId)}`
      const output = await request(path, 'GET', undefined, undefined, 'knowledge.status')
      const parsed = knowledgeCountSchema.safeParse(output)
      if (!parsed.success) throw new ApiError(502, 'AI service returned invalid knowledge status')
      return parsed.data
    },

    async deleteSource(userId, sourceType, sourceId) {
      const path = `/internal/v1/knowledge/${encodeURIComponent(sourceType)}/${encodeURIComponent(sourceId)}?userId=${encodeURIComponent(userId)}`
      const output = await request(path, 'DELETE', undefined, undefined, 'knowledge.delete')
      const parsed = knowledgeDeleteSchema.safeParse(output)
      if (!parsed.success) throw new ApiError(502, 'AI service returned invalid deletion status')
      return parsed.data
    },

    async respond(userId, query, history, requestId) {
      const output = await request(
        '/internal/v1/copilot/respond',
        'POST',
        { userId, query, history },
        requestId,
        'copilot.respond',
      )
      const parsed = copilotReplySchema.safeParse(output)
      if (!parsed.success) {
        if (requestId) {
          logStructured('copilot.ai_service.response.invalid', {
            request_id: requestId,
            operation: 'copilot.respond',
            error_code: 'COPILOT_RESPONSE_SCHEMA_INVALID',
          }, 'error')
        }
        throw new ApiError(502, 'AI service returned an invalid Copilot response')
      }
      return parsed.data
    },
  }
}

export const aiServiceClient = createAiServiceClient()
