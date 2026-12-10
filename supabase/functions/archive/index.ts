import { createArchiveHandler } from './handler.ts'

const serviceKey = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default ||
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

Deno.serve(createArchiveHandler({
  supabaseUrl: Deno.env.get('SUPABASE_URL') || '',
  serverKey: serviceKey,
  publicBase: Deno.env.get('ARCHIVE_PUBLIC_BASE') || Deno.env.get('PUBLIC_ARCHIVE_BASE_URL'),
}))
