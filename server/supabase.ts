import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { ServerDatabase } from './store.ts';

const SUPABASE_URL = process.env.SUPABASE_URL?.trim() || '';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
export const SUPABASE_STORAGE_BUCKET = process.env.SUPABASE_STORAGE_BUCKET?.trim() || 'circulars';

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return null;
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

export async function loadDbFromSupabase(): Promise<ServerDatabase | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  try {
    const { data, error } = await sb
      .from('vtkg_store')
      .select('data')
      .eq('id', 1)
      .maybeSingle();

    if (error) {
      console.warn('[Supabase] Could not read vtkg_store:', error.message);
      return null;
    }
    return (data?.data as ServerDatabase) ?? null;
  } catch (err) {
    console.warn('[Supabase] Read error:', err);
    return null;
  }
}

export async function saveDbToSupabase(db: ServerDatabase): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) return;
  try {
    const { error } = await sb
      .from('vtkg_store')
      .upsert({ id: 1, data: db, updated_at: new Date().toISOString() }, { onConflict: 'id' });
    if (error) {
      console.warn('[Supabase] Could not save vtkg_store:', error.message);
    }
  } catch (err) {
    console.warn('[Supabase] Save error:', err);
  }
}

export async function uploadCircularToSupabase(
  fileName: string,
  buffer: Buffer,
  mimeType: string
): Promise<string | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  try {
    const { error } = await sb.storage
      .from(SUPABASE_STORAGE_BUCKET)
      .upload(fileName, buffer, { contentType: mimeType, upsert: true });
    if (error) {
      console.warn('[Supabase Storage] Upload failed:', error.message);
      return null;
    }
    const { data } = sb.storage.from(SUPABASE_STORAGE_BUCKET).getPublicUrl(fileName);
    return data?.publicUrl || null;
  } catch (err) {
    console.warn('[Supabase Storage] Upload error:', err);
    return null;
  }
}
