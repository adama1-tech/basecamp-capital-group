/**
 * Single source of truth for public contact details and legal entity info.
 *
 * Swap email/phone here once Adam confirms the Workspace inbox and RingCentral line.
 * Candidate replacements (do not publish until confirmed):
 *   email: an @basecampcapitalgroup.com Workspace address
 *   phone: (954) 703-6739 or (954) 759-3164
 *
 * After editing, run `node scripts/apply-site-config.mjs` (Netlify also runs this on deploy)
 * so crawlers and no-JS visitors see the same values.
 */
window.SITE_CONFIG = {
  brandName: "Basecamp Capital Group",
  legalName: "Aabzh Capital LLC d/b/a Basecamp Capital Group",
  location: "Fort Lauderdale, FL",
  email: "basecampcapitalgroup@gmail.com",
  phoneDisplay: "(954) 591-8410",
  phoneTel: "+19545918410",
};
