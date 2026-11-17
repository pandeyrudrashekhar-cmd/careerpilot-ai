import { describe, expect, it } from 'vitest'
import { getAuthCallbackUrl } from './supabase'

describe('getAuthCallbackUrl', () => {
  it('uses the deployed Vercel callback URL outside development', () => {
    expect(getAuthCallbackUrl(false, 'http://localhost:3000')).toBe('https://careerpilot-ai-vercel.vercel.app/auth/callback')
  })

  it('uses localhost:3000 only for local development', () => {
    expect(getAuthCallbackUrl(true, 'http://localhost:3000')).toBe('http://localhost:3000/auth/callback')
  })

  it('uses the configured Vite origin during local development', () => {
    expect(getAuthCallbackUrl(true, 'http://localhost:5173')).toBe('http://localhost:5173/auth/callback')
  })
})
