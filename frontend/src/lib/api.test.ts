import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from './api'

describe('apiRequest errors', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows a sanitized Copilot error with its correlation ID', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: false,
      message: 'Copilot could not complete your request. Please try again.',
      requestId: '44ecb337-2268-471c-9464-232dc65cd8a3',
    }), {
      status: 502,
      headers: { 'Content-Type': 'application/json' },
    })))

    await expect(apiRequest('/copilot/conversations/example/messages', 'access-token', {
      method: 'POST',
      body: JSON.stringify({ content: 'Help me prepare.' }),
    })).rejects.toThrow('Copilot could not complete your request. Please try again. (Reference ID: 44ecb337-2268-471c-9464-232dc65cd8a3)')
  })

  it('handles non-JSON upstream failures using the response correlation header', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>upstream failure</html>', {
      status: 502,
      headers: { 'X-Request-ID': '44ecb337-2268-471c-9464-232dc65cd8a3' },
    })))

    await expect(apiRequest('/copilot/conversations/example/messages', 'access-token', {
      method: 'POST',
      body: JSON.stringify({ content: 'Help me prepare.' }),
    })).rejects.toThrow('Request failed (502). (Reference ID: 44ecb337-2268-471c-9464-232dc65cd8a3)')
  })
})
