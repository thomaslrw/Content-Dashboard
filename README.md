# Content Dashboard

A personal dashboard for a year of daily AI videos (8 Dec 2026 to 31 Dec 2027): today's topic, what to learn first, progress on each video, and the whole year at a glance.

It's a static site hosted free on GitHub Pages. Progress syncs through Supabase's free tier, or saves in the browser until Supabase is set up.

## Views

- **Today:** the day's title, topic, phase and format, the articles and videos to learn from (with tick boxes), a "Mark as posted" tick and notes. Prev and Next move between days.
- **Month:** every day of a month with its title and progress, and whether that month's research is ready.
- **Year:** a calendar for every month, styled like a GitHub contribution graph, with posted days in green and planned topics marked.
- **LinkedIn:** a ghostwriter. Three post ideas a week (an insight, a journey post and a weekly recap) built from that week's videos. "Copy writing prompt" copies a prompt with the idea, your voice rules, the week's topics and your notes, ready to paste into Claude. Ideas live in `data/linkedin.json` and arrive with each month's research.
- **Roadmap:** the phases of the plan, with progress through each.

## How the content works

Everything the dashboard shows comes from the `data/` folder:

- `data/plan.json` holds the start and end dates, the phases, and the list of month files to load.
- `data/months/YYYY-MM.json` holds one month of topics and research. A month only shows once it's listed in `plan.json` under `"months"`.

Month file format:

```json
{
  "month": "2027-01",
  "status": "researched",
  "days": {
    "2027-01-04": {
      "title": "Why AI makes things up",
      "topic": "One or two sentences on what the video covers.",
      "format": "Deep dive",
      "tags": ["LLMs", "Hallucinations"],
      "learn": [
        { "type": "video", "title": "Resource title", "source": "YouTube", "url": "https://...", "minutes": 25, "note": "Watch 10:00 to 35:00" }
      ]
    }
  }
}
```

- `status` is `"topics"` when only titles are planned, and `"researched"` once the learning resources are in.
- Every field in a day is optional. Links only show if they start with `https://`.

New topics and research arrive as pull requests. Merging one deploys the update automatically.

## Setting up progress sync (Supabase, free)

1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste in all of `supabase/schema.sql` and press **Run**.
3. In **Authentication > URL Configuration**, set **Site URL** to the GitHub Pages address (e.g. `https://thomaslrw.github.io/content-dashboard/`) and add it under **Redirect URLs** too.
4. In **Project Settings > API**, copy the **Project URL** and the **anon / publishable key** into `config.js`.

Never put the `service_role` or secret key in this repo. The anon key is meant to be public, and the security rules in `schema.sql` make sure only you can read or change your progress.

Anything ticked on a device before signing in is copied up the first time you sign in there.

## Deploying

`.github/workflows/deploy.yml` publishes the site to GitHub Pages on every push to `main`. It also checks that every data file is valid JSON first, so a broken file can't take the site down. In the repo's **Settings > Pages**, the source should be **GitHub Actions**.

To run it locally, serve the folder with any static server, e.g. `python3 -m http.server`, and open `http://localhost:8000`.

## Jobs

The **Jobs** section (switch at the top) tracks job and apprenticeship applications: status, deadlines, follow-ups and interviews, with a "Needs attention" list. Applications save on the device and sync once `supabase/applications.sql` has been run in the Supabase SQL Editor.

## Inbox

Run `supabase/inbox.sql` once in the Supabase SQL editor, then the private one-line `inbox_writer` setup. A scheduled task reads Gmail (read-only) and adds job emails through the `add_inbox_items` function. The writer token is never stored in this repo.
