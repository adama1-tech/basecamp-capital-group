// The private Supabase bucket, shared by the functions. Null until both settings exist in Netlify.
import { StorageClient } from '@supabase/storage-js';

export const BUCKET = 'bank-statements';
export const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export const reply = (status, body) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export function openBucket() {
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: key } = process.env;
  if (!SUPABASE_URL || !key) {
    console.error('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set in Netlify.');
    return null;
  }
  return new StorageClient(`${SUPABASE_URL.replace(/\/+$/, '')}/storage/v1`, {
    apikey: key,
    Authorization: `Bearer ${key}`,
  }).from(BUCKET);
}
