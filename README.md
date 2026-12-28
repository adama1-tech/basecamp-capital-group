# Basecamp Capital Group website

Static site on Netlify, with Netlify Forms for leads.

- **Change the phone, email or legal name:** edit `site.config.json`. Every page updates on the next deploy.
- **Edit a page:** the files are in `src/`. The shared header and footer are in `src/partials/`.
- **Build:** `npm install` once, then `node build.mjs` writes the finished site to `dist/`. Netlify runs this on every deploy.

The build stops if the landing page mentions the ID numbers collected at step 3, or if any page calls an MCA a loan.

## Forms

Each step is its own Netlify Forms submission. Match them by `lead_id`.

| Step | Page | Form name |
| --- | --- | --- |
| 1. Contact and consent | `/` | `lead-capture` |
| 2. Business details | `/` | `merchant-application` |
| 3. Final details | `/complete-application` | `complete-application` |

Step 3 also records `uploaded_statements`: the storage paths of any bank statements, or `none`. `statements_link` opens the bucket in Supabase after sign-in.

Step 1 needs a first name and either a phone number or an email. Step 2 needs nothing. Step 3 needs the authorization checkbox and the owner's signature. Formats are checked only when a field is filled in.

## Bank statement uploads

Step 3 can send PDFs straight to a private Supabase bucket. Netlify only hands out the upload links (`netlify/functions/statement-upload-url.js`). Set this up once:

1. In Supabase, open the SQL Editor and run:

   ```sql
   insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
   values ('bank-statements', 'bank-statements', false, 26214400, array['application/pdf'])
   on conflict (id) do update
     set public = excluded.public,
         file_size_limit = excluded.file_size_limit,
         allowed_mime_types = excluded.allowed_mime_types;
   ```

   Don't add public access policies. The bucket needs none.

2. In Netlify, add two environment variables, then redeploy:
   - `SUPABASE_URL`: the project URL, such as `https://your-project.supabase.co`
   - `SUPABASE_SERVICE_ROLE_KEY`: the service role key. Mark it as secret. It has full access to that Supabase project, so never put it in this repo or in a page.

To find an applicant's files, open Storage > `bank-statements` in Supabase, then the folder named after their `lead_id`.

## Signed applications

When Step 3 is submitted, `netlify/functions/sign-application.js` creates two signed PDFs in the same bucket and folder, using the same two settings:

- `application-full-signed.pdf`: every field.
- `application-lender-signed.pdf`: the same document with phone, email and monthly revenue left blank, for the partner too.

Only the authorization checkbox and the owner's signature are required. Anything skipped is blank on the PDFs. A partner's details and signature are optional; when present, the PDFs have two pages.

`signed_app_full_path` and `signed_app_lender_path` in the Step 3 form record where they are. If an applicant signs again, the earlier copies stay in the folder with names starting `replaced-`. Everything on Step 3 except the SSN and EIN of the main applicant is only in the PDFs, not in Netlify Forms.

The text applicants agree to is in `authorization.mjs`. The page and the PDFs both use it.

Never add ad pixels or analytics to `/complete-application`.
