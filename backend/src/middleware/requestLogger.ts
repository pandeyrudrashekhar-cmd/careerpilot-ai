import type { RequestHandler } from 'express'
import { randomUUID } from 'node:crypto'
import { logStructured } from '../utils/structuredLog'

export const requestLogger: RequestHandler = (request, response, next) => {
  const startedAt = Date.now()
  const requestPath = request.path
  const requestId = randomUUID()
  const isCopilotRequest = request.originalUrl.startsWith('/api/copilot/')
  request.requestId = requestId
  response.setHeader('X-Request-ID', requestId)

  if (isCopilotRequest) {
    logStructured('copilot.request.received', {
      request_id: requestId,
      method: request.method,
    })
  }

  response.on('finish', () => {
    const durationMs = Date.now() - startedAt
    if (isCopilotRequest) {
      logStructured('copilot.request.completed', {
        request_id: requestId,
        status: response.statusCode,
        duration_ms: durationMs,
      })
    } else {
      console.info(`[request] ${request.method} ${requestPath} ${response.statusCode} ${durationMs}ms`)
    }
  })

  next()
}
