# Supabase setup for Pixelvale

The browser sends world updates to the existing Netlify function. The function validates the avatar and stores it in Supabase Postgres. The Supabase secret stays on the server and is never added to `index.html`.

## 1. Create the database tables

Open the [migration SQL file](supabase/migrations/20261203000000_world_storage.sql) in the workspace and copy its SQL contents. In the Supabase project, open **SQL Editor**, paste those statements, and click **Run**. Do not paste the file path itself; SQL Editor expects SQL, not a local filename.

This creates the shared player roster, one-home-per-Sparkplug records, and daily contributions. Row Level Security is enabled, and direct `anon` and `authenticated` table access is revoked; the Netlify function uses the server key.

## 2. Add Netlify function environment variables

In the Netlify site settings, add these variables and enable the **Functions** scope:

- `SUPABASE_URL`: the project URL from Supabase **Project Settings → API**.
- `SUPABASE_SECRET_KEY`: a Supabase secret API key. The code also accepts the older `SUPABASE_SERVICE_ROLE_KEY` variable name.

Do not put the secret key in the HTML, a `VITE_` variable, or a public repository. For local development, put the same values in a git-ignored `.env` file and run the site with `netlify dev`.

## 3. Deploy the site

Deploy the site to Netlify so `/api/world` and the daily build function can run. The scheduled contribution job runs at 00:05 UTC each day (08:05 Singapore time).

The project code is ready, but a Supabase project URL/key and a published Netlify site have not been connected in this workspace yet.
