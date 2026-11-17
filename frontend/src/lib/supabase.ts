import { createClient } from '@supabase/supabase-js'

const productionAppOrigin = 'https://careerpilot-ai-vercel.vercel.app'

export function getAuthCallbackUrl(
  isDevelopment = import.meta.env.DEV,
  developmentOrigin = window.location.origin,
): string {
  const origin = isDevelopment ? developmentOrigin : productionAppOrigin
  return new URL('/auth/callback', origin).toString()
}

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

export const supabase = supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: 'pkce',
      persistSession: true,
    },
  })
  : null

export const supabaseConfigurationError = supabase
  ? null
  : 'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in the frontend environment.'

export function requireSupabase() {
  if (!supabase) {
    throw new Error(supabaseConfigurationError ?? 'Supabase is not configured.')
  }

  return supabase
}
