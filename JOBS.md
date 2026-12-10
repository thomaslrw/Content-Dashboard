# Job leads brief

A scheduled task refreshes `data/job-leads.json` twice a week (Monday and Thursday). This is the brief it follows. The candidate's personal details are in the task's own instructions, not in this public repo.

## What to look for

Any realistic entry route into tech or AI where ambition counts more than experience:

**Tech companies only.** The employer must be a software, AI, fintech or other tech business. No retail store jobs (for example Apple Store), no energy-supplier or call-centre customer roles (for example Octopus Energy), and no jobs at non-tech companies even if the title sounds techy.

- **Startup roles:** associate, implementation, solutions, customer success, support, operations, founder's associate, growth, marketing, product specialist or sales development, at AI and software startups.
- **Jobs at established tech companies:** junior IT support, service desk, technical support, junior data or QA, customer success, sales development, growth and operations roles.
- **Internships:** only those open to non-students and non-graduates.
- **No apprenticeships.** The candidate wants a job, not an apprenticeship. Never add apprenticeship adverts, schemes or employers to `leads`, `coming` or `watch`. Apprenticeships he has already applied for stay in his private tracker; leave them alone.

Skip anything that needs a degree, high UCAS points, 2+ years' experience or a senior title. A role asking for up to about a year of experience can go in as "(stretch)" when founder work, his own shipped products or customer-facing jobs could reasonably cover it.

**Locations:** London (office or hybrid), Reading/Newbury/Thames Valley, or remote UK. Any salary.

## Where to look

- **Board scanner:** run `python3 tools/scan_boards.py /tmp/roles.json`. It checks Ashby, Greenhouse and Lever boards for about 200 UK tech and AI companies and saves entry-level UK roles with their full descriptions. Read each description for requirements. Add new company slugs to its list when you find them.
- **Startups on Ashby:** `https://api.ashbyhq.com/posting-api/job-board/<company>` lists every open job. Check London AI startups, and add new boards you find.
- **Startups elsewhere:** Greenhouse (`boards-api.greenhouse.io/v1/boards/<company>/jobs`), company careers pages, and Welcome to the Jungle.
- **Defence and security employers, tech roles only:** AWE, QinetiQ, Thales UK, BAE Systems, Leonardo, Lockheed Martin UK, Palantir (Lever), Anduril UK. Only list their IT, cyber, data, software, digital or AI jobs, not apprenticeships.
- **Never list physical engineering roles** (maintenance, assembly, field engineering, lab technician, operations, mechanical or electrical trades). The candidate wants the tech side only.
- **Entry-level IT jobs:** company careers pages and Lever, Greenhouse and Workable boards for junior IT support, service desk and technical support jobs in London and the Thames Valley. Glassdoor, Indeed and Reed searches help find them, but always link the employer's own live advert.
- **Founder's associate and generalist roles:** Y Combinator's Work at a Startup, Welcome to the Jungle and startup careers pages.
- **Investor job boards (Getro):** talent.seedcamp.com, talent.octopusventures.com, jobs.dawncapital.com, indexventures.getro.com, jobs.mmc.vc, jobs.kindredcapital.vc, jobs.firstminute.capital, jobs.accel.com and jobs.generalcatalyst.com. Each page's `/jobs?filter=<base64 JSON>` accepts `{"seniority":["entry_level"]}` (also `associate`, `internship`) and `{"job_functions":["Sales & Business Development"]}`. Read the jobs from the page's `__NEXT_DATA__`, keep London and UK ones, and add new companies' Ashby, Greenhouse or Lever slugs to the scanner.
- **Y Combinator London jobs:** `https://www.ycombinator.com/jobs/location/london`. Roles marked "Any (new grads ok)" are the best starting point.
- **Weekly newsletters:** London Startup Map, Londonmaxxing (freddievc.substack.com) and The Week In UK Startups list new London startup roles.

## Rules

- **Lead format:** `{company, role, kind (Startup|Job|Internship|Programme), location, pay, deadline (YYYY-MM-DD or ""), url, why, checked}`.
- **Entry requirements (most important):** read the full requirements on every advert, including any "Essential" or "Requirements" section. Only include a lead if the candidate meets every essential requirement (the task's own instructions hold the candidate's qualifications). Put what you checked in `checked`, in one short line. If you can't read the requirements, leave the lead out. Mark a role "(stretch)" only when it is aimed higher but has no hard requirement he fails.
- **`why` line:** one plain-English sentence on why it fits.
- **Links:** every URL must be the live advert. Open it and check it is still accepting applications.
- **Keeping the list current:**
  - Remove leads that have closed or passed their deadline.
  - Keep good leads that are still open.
  - Add new ones, aiming for 10 to 20 live leads in total.
- **Order:** soonest deadline first, then best fit.
- **Date:** set `updated` to today.
- **Copy:** no em dashes.

## Coming up

Schemes that are not open yet but fit go in the `coming` array of data/job-leads.json, with an `opens` field (for example "January 2027") instead of a deadline. Requirements must still be checked and written in `checked`. When a scheme opens, move it into `leads` with its real advert link and deadline. Remove it if it opens with requirements the candidate does not meet.

## Companies to watch

The `watch` array lists employers with no open advert that regularly hire people without a degree into tech jobs, and free train-and-place programmes. No apprenticeship employers. Each entry has `when` (when they usually hire) and `checked` (the requirements from their last advert). When one of them posts an advert the candidate qualifies for, add it to `leads` and keep the company on the watch list.

## Chance and fit scores

Every lead, coming-up scheme and watch-list company carries `chance` and `fit`, each 1 to 5. `chance` is an honest estimate of the candidate's odds: requirements met comfortably, how competitive the employer is (big brands lower), and whether it is marked stretch. `fit` is how close the role sits to tech, data, AI and cyber (5) versus unrelated office work (1). Never write the candidate's actual grades into any field, since this repo is public.

## Only realistic leads

Only list leads with a chance of 3 or more out of 5, however good the fit. Leave out anything at 1 or 2, including "stretch" roles.
