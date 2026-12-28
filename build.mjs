// Builds src/ into dist/. No dependencies: run `node build.mjs`.
// {{key}} is filled from site.config.json, {{> name}} from src/partials/name.html.
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { authorization, config } from './authorization.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const src = join(root, 'src');
const dist = join(root, 'dist');

const digits = config.phone.replace(/\D/g, '');
const values = {
  ...config,
  phoneHref: `tel:+${digits.length === 10 ? `1${digits}` : digits}`,
  emailHref: `mailto:${config.email}`,
  authorization: authorization.map((text) => `<p>${text}</p>`).join('\n'),
  year: String(new Date().getFullYear()),
};

const include = (html) =>
  html.replace(/\{\{>\s*([\w-]+)\s*\}\}/g, (_, name) =>
    include(readFileSync(join(src, 'partials', `${name}.html`), 'utf8').trim()));

function render(html, page) {
  return include(html)
    .replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) => {
      if (!(key in values)) throw new Error(`${page}: unknown value {{${key}}}`);
      return values[key];
    });
}

// Compliance guardrails: stop the deploy rather than publish a violation.
function check(html, page) {
  if (page === 'index.html') {
    const found = html.match(/\b(ssn|ein|tax id|social security)\b|business_ein/i);
    if (found) throw new Error(`${page}: "${found[0]}" must not appear on the landing page`);
  }
  // The disclaimer may say what an MCA is not; nothing else may use the word.
  const rest = html.replace(/are not loans|traditional loans/g, '');
  if (/\b(loans?|lenders?)\b/i.test(rest)) throw new Error(`${page}: never call an MCA a loan`);
}

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);
for (const page of readdirSync(src).filter((f) => f.endsWith('.html'))) {
  const html = render(readFileSync(join(src, page), 'utf8'), page);
  check(html, page);
  writeFileSync(join(dist, page), html);
  console.log(`built ${page}`);
}
check(authorization.join(' '), 'signed application');
for (const asset of ['css', 'js', 'favicon.svg']) {
  cpSync(join(src, asset), join(dist, asset), { recursive: true });
}
