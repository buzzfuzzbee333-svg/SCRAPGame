# SweepRiot setup

## Existing services

This repository is intended to use the existing SweepRiot Supabase project:

- Project ref: `fvcpvyrovpfbjhnznegy`
- Do not create a replacement project.
- Do not use the service-role key in the browser.

## Local development

1. Install Node.js 22 or newer.
2. Clone this repository and enter the project directory.
3. Run `npm install`.
4. Copy `.env.example` to `.env`.
5. Set `VITE_SUPABASE_URL` to the existing project's URL.
6. Set `VITE_SUPABASE_ANON_KEY` to that project's publishable/anon key.
7. Run `npm run dev` and open the local URL printed by Vite.

The publishable/anon key is intended for browser use. Database security must come from Row Level Security, not from hiding that key.

## Database

Review the migration in `supabase/migrations` before applying it to the existing project. It creates the SweepRiot profile, platform directory, user lineup, submissions, claim history, and private balance snapshot tables with RLS policies.

After applying the migration, create the first administrator deliberately:
1. Sign up through the application.
2. In the Supabase SQL editor, verify the matching row in `public.profiles`.
3. Change only that user's `role` from `member` to `admin` using an authorized project owner session.

Never expose the service-role key or grant users permission to change their own role.

## Deployment

Build with `npm run build`. The output directory is `dist`. Cloudflare Pages can deploy the Vite project using:

- Build command: `npm run build`
- Build output directory: `dist`
- Environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`

Configure Supabase Auth's site URL and redirect allow-list for the eventual production domain before launch.
