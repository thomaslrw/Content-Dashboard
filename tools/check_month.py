"""Check a researched month file: python3 tools/check_month.py 2027-02"""
import json
import sys
import urllib.request

month = sys.argv[1]
d = json.load(open(f"data/months/{month}.json"))
problems = []
urls = set()
for day, e in d["days"].items():
    if not e.get("learn"):
        problems.append(f"{day}: no learn resources")
    for r in e.get("learn", []):
        for f in ("type", "title", "source", "url", "minutes"):
            if f not in r:
                problems.append(f"{day}: resource missing {f}")
        if r.get("type") not in ("video", "article", "paper", "tool"):
            problems.append(f"{day}: bad type {r.get('type')}")
        urls.add(r.get("url", ""))
    if e["format"] == "Breakdown":
        for f, n in (("hooks", 3), ("points", 3)):
            if len(e.get(f, [])) != n:
                problems.append(f"{day}: needs {n} {f}")
        if not e.get("cta"):
            problems.append(f"{day}: no cta")
        ap = e.get("apply") or {}
        if not ap.get("do") or len(ap.get("steps", [])) != 3:
            problems.append(f"{day}: needs apply with one 'do' action and 3 steps")
        if not ap.get("why"):
            problems.append(f"{day}: apply needs a 'why' for the viewer")
        if not (e.get("audience") or {}).get("who"):
            problems.append(f"{day}: needs audience.who")
        rl = e.get("reel") or {}
        if not (rl.get("url", "").startswith("https://") and rl.get("hook") and rl.get("why")):
            problems.append(f"{day}: needs a reel with url, hook and why")
        ev = e.get("evidence") or []
        if not 3 <= len(ev) <= 5:
            problems.append(f"{day}: needs 3 to 5 evidence items")
        for x in ev:
            for f in ("claim", "fact", "source"):
                if not x.get(f):
                    problems.append(f"{day}: evidence missing {f}")
            if x.get("url"):
                urls.add(x["url"])
if d.get("status") != "researched":
    problems.append("status is not 'researched'")

for path in (f"data/months/{month}.json", "data/linkedin.json", "data/playbook.json"):
    if "—" in open(path).read():
        problems.append(f"{path}: contains an em dash")

li = json.load(open("data/linkedin.json"))
if not any(w["start"].startswith(month) for w in li["weeks"]):
    problems.append("no LinkedIn weeks for this month")

for u in sorted(urls):
    if not u.startswith("https://"):
        problems.append(f"not https: {u}")
        continue
    try:
        req = urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"})
        code = urllib.request.urlopen(req, timeout=15).status
    except urllib.error.HTTPError as err:
        code = err.code
    except Exception as err:  # network blocked or timed out: check by hand
        code = f"unreachable ({type(err).__name__})"
    if code == 404 or code == 410:
        problems.append(f"broken link {code}: {u}")
    elif code != 200:
        print(f"check by hand ({code}): {u}")

print("\n".join(problems) if problems else f"{month} looks good: {len(d['days'])} days, {len(urls)} links")
sys.exit(1 if problems else 0)
