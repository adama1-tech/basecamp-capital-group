# Basecamp Capital Group website

Static site on Netlify, with Netlify Forms for leads.

- **Change the phone, email or legal name:** edit `site.config.json`. Every page updates on the next deploy.
- **Edit a page:** the files are in `src/`. The shared header and footer are in `src/partials/`.
- **Build:** `node build.mjs` writes the finished site to `dist/`. Netlify runs this on every deploy.

The build stops if the landing page mentions the ID numbers collected at step 3, or if any page calls an MCA a loan.

## Forms

Each step is its own Netlify Forms submission. Match them by `lead_id`.

| Step | Page | Form name |
| --- | --- | --- |
| 1. Contact and consent | `/` | `lead-capture` |
| 2. Business details | `/` | `merchant-application` |
| 3. Final details | `/complete-application` | `complete-application` |

Never add ad pixels or analytics to `/complete-application`.
