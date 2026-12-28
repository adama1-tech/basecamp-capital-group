#!/usr/bin/env node
/**
 * Stamp public contact details from js/site-config.js into static HTML so
 * crawlers, Meta review, and no-JS visitors see the same email and phone.
 */
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const configSrc = fs.readFileSync(path.join(root, "js/site-config.js"), "utf8");

function readString(key) {
  const match = configSrc.match(new RegExp(`${key}:\\s*"([^"]+)"`));
  if (!match) {
    throw new Error(`Could not read ${key} from js/site-config.js`);
  }
  return match[1];
}

const config = {
  brandName: readString("brandName"),
  legalName: readString("legalName"),
  location: readString("location"),
  email: readString("email"),
  phoneDisplay: readString("phoneDisplay"),
  phoneTel: readString("phoneTel"),
};

const htmlFiles = [
  "index.html",
  "privacy-policy/index.html",
  "terms/index.html",
  "complete-application/index.html",
  "thank-you/index.html",
];

function stamp(html) {
  return html
    .replaceAll("{{BRAND_NAME}}", config.brandName)
    .replaceAll("{{LEGAL_NAME}}", config.legalName)
    .replaceAll("{{LOCATION}}", config.location)
    .replaceAll("{{CONTACT_EMAIL}}", config.email)
    .replaceAll("{{CONTACT_PHONE_DISPLAY}}", config.phoneDisplay)
    .replaceAll("{{CONTACT_PHONE_TEL}}", config.phoneTel)
    .replace(
      /(<[^>]*data-config="email"[^>]*>)([^<]*)(<\/[^>]+>)/g,
      `$1${config.email}$3`
    )
    .replace(
      /(<[^>]*data-config="phone"[^>]*>)([^<]*)(<\/[^>]+>)/g,
      `$1${config.phoneDisplay}$3`
    )
    .replace(/mailto:[^"'>\s]+/g, `mailto:${config.email}`)
    .replace(/tel:\+?1?\d{10}/g, `tel:${config.phoneTel}`);
}

for (const relative of htmlFiles) {
  const filePath = path.join(root, relative);
  const original = fs.readFileSync(filePath, "utf8");
  const next = stamp(original);
  if (next !== original) {
    fs.writeFileSync(filePath, next);
    console.log(`Updated ${relative}`);
  } else {
    console.log(`Unchanged ${relative}`);
  }
}

console.log(
  `Stamped contact details: ${config.email} · ${config.phoneDisplay}`
);
