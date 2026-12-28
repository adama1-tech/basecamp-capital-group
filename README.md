# Basecamp Capital Group

Static marketing site for [basecampcapitalgroup.com](https://basecampcapitalgroup.com), hosted on Netlify.

## Contact details

Public email and phone live in one place: [`js/site-config.js`](js/site-config.js).

Current published values:

- Email: `basecampcapitalgroup@gmail.com`
- Phone: `(954) 591-8410`

When Adam confirms the Workspace inbox and RingCentral line, update `email`, `phoneDisplay`, and `phoneTel` in `js/site-config.js`. Netlify runs `node scripts/apply-site-config.mjs` on deploy so the HTML, `mailto:`, and `tel:` links stay in sync.

## Application flow and lead storage

Submissions are stored in **Netlify Forms** (form detection is already enabled on the Netlify project). There is no Supabase database.

Netlify Forms cannot update an existing submission, so each step creates a new submission linked by a shared `lead_id`:

1. **Step 1 — Continue** posts to the `lead-capture` form with name, email, phone, consent (`yes`/`no`), and `lead_id`. The UI waits for a successful save before showing Step 2, so partial leads are kept if the visitor drops off.
2. **Step 2 — Submit** posts to the `merchant-application` form with the same `lead_id` plus business details. The UI waits for a successful save, then redirects to `/complete-application?lead_id=...`.
3. **Step 3 — `/complete-application`** is a separate `noindex, nofollow` page. SSN and EIN are collected only here, then posted to the `complete-application` form with the same `lead_id`. If someone opens this page without a lead ID, they see a recovery message instead of the SSN/EIN form.

Match records in Netlify Forms (or a CSV export) by `lead_id`.

After the first deploy of this change:

- Confirm **Forms → Enable form detection** is still on, then redeploy so the new `lead_id`, `application_stage`, and `complete-application` fields/forms are registered.
- Existing `lead-capture` and `merchant-application` form names are unchanged so current notifications keep working.
- SSN and EIN were removed from `merchant-application`. Older submissions still retain those values in the Netlify API, but the Forms UI only shows fields from the latest deployed form version.

## Local preview

```bash
node scripts/apply-site-config.mjs
node scripts/dev-server.mjs
```

Then open `http://127.0.0.1:4173`. The local server accepts form POSTs and writes redacted submissions to `/tmp/bcg-form-submissions.jsonl`.

## Pretty URLs

These routes are real pages, not an SPA fallback:

- `/privacy-policy`
- `/terms`
- `/complete-application`
- `/thank-you`
