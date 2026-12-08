# Job leads brief

A scheduled task refreshes `data/job-leads.json` twice a week (Monday and Thursday). This is the brief it follows. The candidate's personal details are in the task's own instructions, not in this public repo.

## What to look for

Any realistic entry route into tech or AI where ambition counts more than experience:

- **Startup roles:** associate, implementation, solutions, customer success, support, operations, product specialist or sales development, at AI and software startups.
- **Apprenticeships:** Level 3 to 6, especially software, AI and automation, data, and cyber security.
- **Internships:** only those open to non-students.

Skip anything that asks for 2+ years' experience, a degree, high UCAS points or a senior title.

**Locations:** London (office or hybrid), Reading/Newbury/Thames Valley, or remote UK. Any salary.

## Where to look

- **Startups on Ashby:** `https://api.ashbyhq.com/posting-api/job-board/<company>` lists every open job. Check London AI startups, and add new boards you find.
- **Startups elsewhere:** Greenhouse (`boards-api.greenhouse.io/v1/boards/<company>/jobs`), company careers pages, and Welcome to the Jungle.
- **Apprenticeships:** findapprenticeship.service.gov.uk (searches: software, AI, automation, data, cyber; near London or Reading).

## Rules

- **Lead format:** `{company, role, kind (Startup|Apprenticeship|Internship|Job), location, pay, deadline (YYYY-MM-DD or ""), url, why}`.
- **`why` line:** one plain-English sentence on why it fits.
- **Links:** every URL must be the live advert. Open it and check it is still accepting applications.
- **Keeping the list current:**
  - Remove leads that have closed or passed their deadline.
  - Keep good leads that are still open.
  - Add new ones, aiming for 10 to 20 live leads in total.
- **Order:** soonest deadline first, then best fit.
- **Date:** set `updated` to today.
- **Copy:** no em dashes.
