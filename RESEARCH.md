# Monthly research

A scheduled task researches next month's videos once a month. This is the brief it follows.

## What to do

0. **Backfill first.** For every day from today to the end of next month that is already researched, add any missing `audience`, `apply.why`, `evidence` or `reel` (rules below). Do this even if there is no new month to research.
1. Find the first month in `data/plan.json` `months` whose file in `data/months/` has `"status": "topics"`. If none, do step 0 only, then go to step 6.
2. For every **Breakdown** day in that month:
   - `learn`: 3 resources `{type, title, source, url, minutes, note}`. Use `video`, `article`, `paper` or `tool`. Keep any that are already there if they are still good.
   - `hooks`: 3 hook options.
   - `points`: 3 key points.
   - `cta`: the closing question.
   - `audience`: `{ "who": who this video is for, "level": one of Never used AI, Casual user, Daily user, Power user, Business owner, Builder, "knows": what they already know }`. Pick the real viewer for that topic: a jobs video is for worried workers, an agents video for daily users, a pricing video for business owners. Early months lean broad; later months get more niche.
   - `apply`: `{ "why": one sentence on why this matters to that viewer's life or work, "do": one clear action the viewer can take today, "steps": [3 short steps to do it] }`. Information is what they learn; education is what they change. Give one action, not a menu: more options means less action. Make it specific and doable in minutes with free tools.
   - `evidence`: 3 to 5 items `{claim, fact, source, url, date, check?}`, one for every claim Thomas will make on camera, in the order he'll say them.
     - `claim`: what he says. `fact`: the finding or number, short enough to be the on-screen graphic. `source`: who found it. `date`: when.
     - Primary sources first: the study, the company's own page, the official stats. News only when there is no primary source, and then name it.
     - Find every number with search on the day you research it, never from memory. If figures conflict, use the most recent from the most direct source and say so in `check`.
     - Use `check` for anything Thomas must confirm on filming day (live prices, market caps, leaderboards) or caveats he must say out loud (a survey, a forecast, a third-party estimate).
     - A demo he records himself (a tokenizer, a side-by-side prompt test) counts as evidence: set `url` to the tool, or `""` with `date` "Film it".
   - `reel`: the top-performing short video on that day's topic, for Thomas to break down. See **Viral reels** below.
3. Give every **News** day the same `learn` list as the month's first News day.
4. Set `"status": "researched"`.
5. In `data/linkedin.json`, add one week for each Monday in the month (`start` is the Monday's date). Each week gets 3 posts `{type, hook, angle, outline[]}` drawn from that week's videos. Types are Journey, Insight and Weekly recap. Follow `voice.style`.
6. Run `python3 tools/check_month.py YYYY-MM` and fix anything it reports.
7. Open a pull request, merge it, and confirm the Pages deploy succeeded.

## Rules

- **Resources:** prefer primary sources, the best explainers (3Blue1Brown, Andrej Karpathy, Jay Alammar, Epoch AI), official lab pages, and UK angles where they help.
  - Every link must load. Find current facts with search, never from memory.
  - Each `note` says which part to read or watch and why.
- **Hooks:** use the formats in `data/playbook.json`, but copy the structure, never the wording. Vary the formats across the month, and write each hook for that day's topic.
- **Length:** videos are 90 to 120 seconds long.
  - The 3 points should fill that time: about 25 to 30 seconds each, with one example or visual.
  - Pay off the hook within 15 seconds.
- **Audience:** plain English always. The default viewer uses ChatGPT but doesn't follow AI; set `audience` per video when it's someone more specific.
  - Thomas is a learner one step ahead of them, reporting what he found, never an expert. Evidence is what lets him say "according to...".
- **Workflow:** Thomas learns each topic in the morning and films and posts it the same day.
- **Copy:** no em dashes.
- **Plan:** don't change titles, topics or the order of the plan.

## Viral reels

Every Breakdown day gets one `reel`: `{platform, url, author, views, posted, secs, hook, why}`. Use ScrapeCreators. The API key is in the scheduled task's instructions, never in this repo: pass it as the `x-api-key` header and never write it to a file.

1. Search both platforms with a plain query for the topic, the way a viewer would type it:
   - TikTok: `GET https://api.scrapecreators.com/v1/tiktok/search/keyword?query=...&sort_by=most-liked&date_posted=last-6-months`, then the same with `sort_by=relevance`. Views are `aweme_info.statistics.play_count`. Don't pass `trim=true`; it changes the response shape.
   - Instagram: `GET https://api.scrapecreators.com/v2/instagram/reels/search?query=...&date_posted=last-year`.
2. Pick the most-viewed video from the last 6 to 12 months that is actually about the topic and in English. Raw results are full of memes, games and unrelated hashtag spam: read every caption and skip anything off topic. Prefer explainers, skits or clips about the idea over pure promos.
3. Get its transcript (`/v1/tiktok/video/transcript?url=...&language=en&use_ai_as_fallback=true` or `/v2/instagram/media/transcript?url=...`). If there isn't one, use the caption's first line.
4. `hook`: the opening line, under 15 words. `why`: 2 or 3 sentences on why it likely spread (hook type from `data/playbook.json`, format, length, authority, emotion), and what Thomas can do differently. If its claims are shaky, say so.
5. Budget: about 4 credits per day, roughly 120 a month. Never spend more than 300 in one run.
