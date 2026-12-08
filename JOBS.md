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

- **Board scanner:** run `python3 tools/scan_boards.py /tmp/roles.json`. It checks Ashby, Greenhouse and Lever boards for about 200 UK tech and AI companies and saves entry-level UK roles with their full descriptions. Read each description for requirements. Add new company slugs to its list when you find them.
- **Startups on Ashby:** `https://api.ashbyhq.com/posting-api/job-board/<company>` lists every open job. Check London AI startups, and add new boards you find.
- **Startups elsewhere:** Greenhouse (`boards-api.greenhouse.io/v1/boards/<company>/jobs`), company careers pages, and Welcome to the Jungle.
- **Defence and security employers, tech roles only:** AWE, QinetiQ, Thales UK, BAE Systems, Leonardo, Lockheed Martin UK, Palantir (Lever), Anduril UK. Only list their IT, cyber, data, software, digital or AI roles. BAE Level 3 cyber and IM&T apprenticeships reopen in January (minimum 3 GCSEs incl. English and Maths); check them then.
- **Never list physical engineering roles** (maintenance, assembly, field engineering, lab technician, operations, mechanical or electrical trades). The candidate wants the tech side only.
- **Apprenticeships:** findapprenticeship.service.gov.uk. Search software, AI, automation, data, cyber, IT support, digital, developer, technology, infrastructure and network, near London, Reading, Newbury, Basingstoke, Slough and Guildford (15 to 25 miles). Many Level 3 and 4 roles ask only for GCSE English and Maths.

## Rules

- **Lead format:** `{company, role, kind (Startup|Apprenticeship|Internship|Job), location, pay, deadline (YYYY-MM-DD or ""), url, why, checked}`.
- **Entry requirements (most important):** read the full requirements on every advert, including "Essential qualifications" and "Other requirements" on apprenticeship listings. Only include a lead if the candidate meets every essential requirement (the task's own instructions hold the candidate's qualifications). Put what you checked in `checked`, in one short line. If you can't read the requirements, leave the lead out. Mark a role "(stretch)" only when it is aimed higher but has no hard requirement he fails.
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

The `watch` array lists employers with no open advert that regularly hire people without a degree into tech roles (big apprenticeship employers, free train-and-place programmes). Each entry has `when` (when they usually hire) and `checked` (the requirements from their last advert). When one of them posts an advert the candidate qualifies for, add it to `leads` and keep the company on the watch list.

## Chance and fit scores

Every lead, coming-up scheme and watch-list company carries `chance` and `fit`, each 1 to 5. `chance` is an honest estimate of the candidate's odds: requirements met comfortably, how competitive the employer is (big brands lower), and whether it is marked stretch. `fit` is how close the role sits to tech, data, AI and cyber (5) versus unrelated office work (1). Never write the candidate's actual grades into any field, since this repo is public.
