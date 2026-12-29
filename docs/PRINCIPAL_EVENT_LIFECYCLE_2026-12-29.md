# Automatic expiration of public event listings (2026-12-29)

- Public event catalog, concert catalog, live web discovery and currently open discovery lists use the same eligibility rule: known end time must be strictly later than the current time.
- If no end time is available, retain the event through its announced Vietnam civil day (UTC+07), then hide it from discovery. Do not invent an end time. Events with neither date remain undated/unknown.
- Explicit date filters still exclude ended events; SQL filters run before pagination. Ongoing overnight events remain visible.
- Already-open discovery lists re-evaluate on the existing 10-second clock, using its lower bound to avoid premature expiry.
- Live discovery suppresses leads whose extracted events are all known to have expired. A source with active events can remain a lead.
- Historical records and direct event details remain available; no destructive deletion, migrations, cron jobs, source-authority changes, environment changes or new inventory are included.
- Synthetic regression tests cover expiration at the exact end, overnight events, missing times, local midnight, dated searches, history, and live provider results.
