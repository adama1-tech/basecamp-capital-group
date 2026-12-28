// Turns a finished Step 3 into two signed PDFs in the private bucket: a full copy, and a copy
// for submissions with phones, emails and monthly revenue left blank. Applicants may skip any
// detail, so only the lead_id, authorization and owner's signature are required.
// These requests carry SSNs and birth dates: never log the request or its fields.
import { BUCKET, UUID, openBucket, reply } from '../lib/storage.js';
import { applicationPdf, printable } from '../lib/application-pdf.js';

const MAX_SIGNATURE = 700_000; // characters of base64
const WITHHELD = ['phone', 'email', 'monthly_revenue'];

export const config = {
  path: '/api/sign-application',
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};

const date = (text) => {
  const [, m, d, y] = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/) || [];
  const at = new Date(Date.UTC(y, m - 1, d));
  return at.getUTCDate() === +d && at.getUTCMonth() === m - 1 && +y > 1800 && at <= new Date();
};
// name: [label, longest allowed, check when filled in]
const PERSON = {
  owner_name: ['Full name', 100],
  title: ['Title / Role', 60],
  ownership: ['Ownership', 7, (v) => /^\d{1,3}(\.\d{1,2})?%$/.test(v) && parseFloat(v) > 0 && parseFloat(v) <= 100],
  dob: ['Date of birth', 10, date],
  ssn: ['SSN', 11, (v) => /^\d{3}-\d{2}-\d{4}$/.test(v)],
  phone: ['Phone', 20, (v) => v.replace(/\D/g, '').length >= 10],
  email: ['Email', 120, (v) => /^\S+@\S+\.\S+$/.test(v)],
  home_address: ['Home address', 160],
};
const FIELDS = {
  legal_name: ['Legal business name', 100],
  dba: ['DBA', 100],
  entity_type: ['Entity type', 40],
  start_date: ['Business start date', 10, date],
  time_in_business: ['Time in business', 40],
  industry: ['Industry', 60],
  ein: ['EIN', 10, (v) => /^\d{2}-\d{7}$/.test(v)],
  business_address: ['Business address', 160],
  property: ['Business property', 10],
  website: ['Business website', 100],
  funding_amount: ['Amount requested', 60],
  use_of_funds: ['Use of funds', 60],
  monthly_revenue: ['Monthly revenue', 60],
  credit_score: ['Credit score', 40],
  open_advances: ['Open advances', 150],
  ...PERSON,
};
const SIGNER = { printed: ['Typed signature', 60] };

class Invalid extends Error {}

function readFields(input, spec, prefix = '') {
  const fields = {};
  for (const [name, [label, longest, valid]] of Object.entries(spec)) {
    const raw = input?.[name] ?? '';
    const text = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : null;
    if (text === null || text.length > longest || (text && valid && !valid(text))) {
      throw new Invalid(`Check the ${prefix}${label} field.`);
    }
    fields[name] = printable(text);
    if (fields[name] === null) throw new Invalid(`Use English letters in the ${prefix}${label} field.`);
  }
  return fields;
}

// The partner's section and signature are optional. Nothing filled in means no partner.
function readPartner(input) {
  if (!input) return null;
  const fields = readFields(input.fields, PERSON, 'partner’s ');
  const signature = input.signature ? readSignature(input.signature) : null;
  if (input.signature && !signature) throw new Invalid('Add the partner’s signature again.');
  if (!signature && !Object.values(fields).some(Boolean)) return null;
  const { printed } = readFields({ printed: input.signer_name }, SIGNER, 'partner’s ');
  return { fields, signature, printedName: fields.owner_name || printed, method: method(input) };
}

const method = (input) => (input.method === 'typed' ? 'typed' : 'drawn');

// A PNG of a sensible size, read from its header before anything decodes it.
function readSignature(dataUrl) {
  if (typeof dataUrl !== 'string' || dataUrl.length > MAX_SIGNATURE) return null;
  const [, base64] = dataUrl.match(/^data:image\/png;base64,([a-z0-9+/]+=*)$/i) || [];
  const png = Buffer.from(base64 || '', 'base64');
  if (png.length < 100 || png.toString('latin1', 1, 4) !== 'PNG') return null;
  return png.readUInt32BE(16) <= 2000 && png.readUInt32BE(20) <= 1000 ? png : null;
}

const eastern = (at, options) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', ...options }).format(at);

export default async (req, context) => {
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' });

  let input;
  try { input = await req.json(); } catch { return reply(400, { error: 'Invalid request.' }); }
  if (typeof input?.lead_id !== 'string' || !UUID.test(input.lead_id)) return reply(400, { error: 'Invalid lead_id.' });
  if (input.authorized !== true) return reply(400, { error: 'Check the authorization box to sign.' });
  const signature = readSignature(input.signature);
  if (!signature) return reply(400, { error: 'Add your signature again.' });
  let fields, partner, printedName;
  try {
    fields = readFields(input.fields, FIELDS);
    partner = readPartner(input.partner);
    printedName = fields.owner_name || readFields({ printed: input.signer_name }, SIGNER).printed;
  } catch (e) {
    if (e instanceof Invalid) return reply(400, { error: e.message });
    throw e;
  }

  const bucket = openBucket();
  if (!bucket) return reply(503, { error: 'Signing is unavailable.' });

  const leadId = input.lead_id.toLowerCase();
  const signedAt = new Date();
  const audit = {
    leadId,
    signedAt,
    signedUtc: signedAt.toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC'),
    signedEt: eastern(signedAt, { dateStyle: 'long', timeStyle: 'long' }).replace(/\s+/g, ' '),
    dateEt: eastern(signedAt, { month: '2-digit', day: '2-digit', year: 'numeric' }),
    ip: context?.ip || 'unavailable',
    method: method(input) + (partner?.signature ? `, partner ${partner.method}` : ''),
    userAgent: (req.headers.get('user-agent') || 'unavailable').replace(/[^\x20-\x7e]/g, '').slice(0, 220),
  };

  let copies;
  try {
    copies = await Promise.all([
      applicationPdf({ fields, signature, printedName, partner, audit }),
      applicationPdf({ fields, signature, printedName, partner, audit, blank: WITHHELD }),
    ]);
  } catch (e) {
    console.error('Could not build a signed application:', e.name);
    return reply(400, { error: 'Add your signature again.' });
  }

  const names = ['application-full-signed.pdf', 'application-lender-signed.pdf'];
  const saved = await Promise.all(names.map(async (name, i) => {
    const path = `${leadId}/${name}`;
    // Signing again keeps the earlier signed copy under another name. Nothing there yet is fine.
    await bucket.move(path, `${leadId}/replaced-${signedAt.getTime()}-${name}`);
    return bucket.upload(path, copies[i], { contentType: 'application/pdf' });
  }));
  const failed = saved.find((result) => result.error);
  if (failed) {
    console.error(`Could not save to ${BUCKET}:`, failed.error.message);
    return reply(502, { error: 'Signing is unavailable.' });
  }
  return reply(200, { full: saved[0].data.path, lender: saved[1].data.path });
};
