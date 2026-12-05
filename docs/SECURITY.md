# Security and product boundaries

- Authentication is required before accessing the dashboard.
- Supabase Row Level Security protects profiles, user platform lineups, claim records, and balance snapshots.
- The browser must use only the project's publishable/anon key. Never add a service-role key to source control or frontend environment variables.
- Admin status is stored in profiles and can only be granted by a trusted project administrator.
- Community submissions are private to their submitter and administrators until approved.
- Platform schedules default to unverified. Do not infer a universal daily reset or display an unverified schedule as fact.
- Users visit official platform websites and perform claims themselves.
- No automated login, claim execution, credential collection, cookie/token collection, CAPTCHA bypass, or eligibility/geolocation bypass.
- Promotional currency, nonredeemable credits, and cash are distinct balance categories.
- SweepRiot is an independent organizer and must not imply affiliation with listed platforms.
- Legal, privacy, age/eligibility, subscription, and jurisdiction-specific review is required before public launch.
