import type { SupabaseClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || ''
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || ''

export const isSupabaseConfigured = (): boolean => {
  return (
    Boolean(supabaseUrl) &&
    Boolean(supabaseAnonKey) &&
    !supabaseUrl.includes('your-project-ref') &&
    supabaseUrl.startsWith('https://')
  )
}

/**
 * The real client when cloud sync is configured. Otherwise the library is never even
 * downloaded and this is null, so check `isSupabaseConfigured()` before using it.
 */
export const supabase = (
  isSupabaseConfigured()
    ? (await import('@supabase/supabase-js')).createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
        },
      })
    : null
) as SupabaseClient
