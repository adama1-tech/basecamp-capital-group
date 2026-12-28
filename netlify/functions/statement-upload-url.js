// Returns short-lived upload links so the browser can send bank statement PDFs
// straight to a private Supabase bucket. The service role key never leaves this function.
import { StorageClient } from '@supabase/storage-js';

const BUCKET = 'bank-statements';
const MAX_FILES = 6;
const MAX_BYTES = 25 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export const config = {
  path: '/api/statement-upload-url',
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};

const reply = (status, body) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

function safeName(name) {
  const base = name
    .replace(/\.pdf$/i, '')
    .replace(/[^a-z0-9_-]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return base || 'statement';
}

export default async (req) => {
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' });

  let input;
  try { input = await req.json(); } catch { return reply(400, { error: 'Invalid request.' }); }

  const leadId = input?.lead_id;
  const files = input?.files;
  if (typeof leadId !== 'string' || !UUID.test(leadId)) return reply(400, { error: 'Invalid lead_id.' });
  if (!Array.isArray(files) || files.length < 1 || files.length > MAX_FILES) {
    return reply(400, { error: `Send 1 to ${MAX_FILES} files.` });
  }
  for (const file of files) {
    if (typeof file?.name !== 'string' || !/\.pdf$/i.test(file.name)) {
      return reply(400, { error: 'Only PDF files are accepted.' });
    }
    if (!Number.isInteger(file.size) || file.size < 1 || file.size > MAX_BYTES) {
      return reply(400, { error: 'Each file must be 25 MB or smaller.' });
    }
  }

  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: key } = process.env;
  if (!SUPABASE_URL || !key) {
    console.error('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set in Netlify.');
    return reply(503, { error: 'Uploads are unavailable.' });
  }

  const bucket = new StorageClient(`${SUPABASE_URL.replace(/\/+$/, '')}/storage/v1`, {
    apikey: key,
    Authorization: `Bearer ${key}`,
  }).from(BUCKET);

  const now = Date.now();
  const results = await Promise.all(files.map((file, i) =>
    // now + i keeps paths unique when two files share a name.
    bucket.createSignedUploadUrl(`${leadId.toLowerCase()}/${now + i}-${safeName(file.name)}.pdf`)));

  const failed = results.find((r) => r.error);
  if (failed) {
    console.error('Supabase refused an upload link:', failed.error.message);
    return reply(502, { error: 'Uploads are unavailable.' });
  }
  // Where Basecamp opens the files. It needs a Supabase sign-in, so it is safe to email.
  const project = new URL(SUPABASE_URL).hostname.split('.')[0];
  return reply(200, {
    uploads: results.map(({ data }) => ({ path: data.path, url: data.signedUrl })),
    link: `https://supabase.com/dashboard/project/${project}/storage/files/buckets/${BUCKET}`,
  });
};
