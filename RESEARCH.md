# Monthly research

A scheduled task researches next month's videos once a month. This is the brief it follows.

## What to do

1. Find the first month in `data/plan.json` `months` whose file in `data/months/` has `"status": "topics"`. If none, stop.
2. For every **Breakdown** day in that month:
   - `learn`: 3 resources `{type, title, source, url, minutes, note}`. Use `video`, `article`, `paper` or `tool`. Keep any that are already there if they are still good.
   - `hooks`: 3 hook options.
   - `points`: 3 key points.
   - `cta`: the closing question.
   - `apply`: `{ "do": one clear action the viewer can take today, "steps": [3 short steps to do it] }`. Information is what they learn; education is what they change. Give one action, not a menu: more options means less action. Make it specific and doable in minutes with free tools.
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
- **Audience:** people who use ChatGPT but don't follow AI. Use plain English.
  - Thomas is a learner one step ahead of them, not a guru.
- **Copy:** no em dashes.
- **Plan:** don't change titles, topics or the order of the plan.
