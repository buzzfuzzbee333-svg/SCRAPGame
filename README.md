# SweepRiot

SweepRiot is a mobile-first organizer for tracking sweepstakes-platform bonus availability, reset information, personal claim history, and optional balance snapshots.

It is an organization tool, not an automated claiming service. Users visit each official platform and complete claims themselves.

## Phase 1 foundation

- Email/password signup and sign-in through Supabase Auth
- Private user platform lineup and manual claim records
- Shared approved platform directory
- Community platform submissions with administrator review
- Optional private balance snapshot storage in the database
- Schedule metadata that distinguishes verified, estimated, and unverified information
- Mobile-first PWA-ready Vite/React application

## Stack

- React + TypeScript + Vite
- Supabase Auth + PostgreSQL + Row Level Security
- Cloudflare Pages-compatible static build

## Start

See [docs/SETUP.md](docs/SETUP.md) before configuring the existing Supabase project. Never put a Supabase service-role key in the frontend.

## Scope guardrails

SweepRiot does not log into third-party accounts, automate claims, store third-party credentials, bypass platform controls, or promise earnings. All claim actions are manual.
