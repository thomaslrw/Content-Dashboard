"""Scan Ashby, Greenhouse and Lever job boards of UK tech and AI companies for entry-level roles.
Usage: python3 tools/scan_boards.py /tmp/roles.json  (then read each role's description for its requirements)"""
import json, re, subprocess, sys, concurrent.futures as cf
slugs = """andurilindustries oxa cambridge-aerospace chaosindustries helsing synthesia elevenlabs wayve cleo tide monzo gocardless onfido multiverse quantexa peak tractable polyai faculty cohere granola attio omnea juicebox incident lindushealth ravelin paddle thoughtmachine motorway zego marshmallow cuvva cera healx causaly signal-ai builder.ai stability isomorphiclabs deepmind wise checkout primer truelayer yapily lendable bloomandwild depop deliveroo citymapper bulb octopusenergy kraken ocadotechnology hopin pento spendesk pleo payhawk ramp tessl conjecture apolloresearch anthropic openai mistral perplexity harvey legora luminance robin-ai definely genie lawhive wordsmith lexverify tally fintern yonder curve kroo atom starling allica tembo moneybox plum chip freetrade lightyear trading212 nutmeg vestd seedlegals capdesk ledgy carta beamery hibob personio factorial deel remote oyster papaya rippling gitlab vercel linear notion intercom zendesk front loom miro canva figma airtable retool posthog supabase neon prisma clerk resend stytch workos tines snyk darktrace cyberark bluevoyant cybersmart riskledger panaseer orchestra conveo luma maze dovetail unitary unlikelyai builtwith opencosmos sensat improbable maze physicsx cusp mintlify gradientlabs gradient-labs elyos vapi cognism peakon pollen sona trullion legl alphasense lightinc ankar artificialanalysis basis nory superscript tractable sylvera cognitivo fresha thriva huma flo bloom zoe second-nature lantum patchwork accurx kheiron""".split()
pat = re.compile(r'\b(associate|graduate|junior|apprentice|intern|entry|trainee|coordinator|assistant|representative|sdr|bdr|support|onboarding|operations analyst|analyst|specialist|executive)\b', re.I)
senior = re.compile(r'senior|lead|manager|head|principal|staff|director|vp|architect|\bii\b|\biii\b', re.I)
loc = re.compile(r'london|united kingdom|\buk\b|remote|england|reading|emea|europe', re.I)
def get(u):
    r = subprocess.run(['curl','-s','-m','15',u],capture_output=True,text=True).stdout
    try: return json.loads(r)
    except Exception: return None
def scan(s):
    out=[]
    d=get(f'https://api.ashbyhq.com/posting-api/job-board/{s}')
    if d and d.get('jobs'):
        for j in d['jobs']:
            l=(j.get('location') or '')+' '+' '.join(x.get('location','') for x in j.get('secondaryLocations',[]))
            if pat.search(j['title']) and not senior.search(j['title']) and loc.search(l):
                out.append(('ashby',s,j['title'],l.strip(),j['jobUrl'],j.get('descriptionPlain','')))
    d=get(f'https://boards-api.greenhouse.io/v1/boards/{s}/jobs?content=true')
    if d and d.get('jobs'):
        import html as H
        for j in d['jobs']:
            l=j.get('location',{}).get('name','')
            if pat.search(j['title']) and not senior.search(j['title']) and loc.search(l):
                t=re.sub(r'<[^>]+>',' ',H.unescape(j.get('content','')))
                out.append(('greenhouse',s,j['title'],l,j['absolute_url'],t))
    d=get(f'https://api.lever.co/v0/postings/{s}?mode=json')
    if isinstance(d,list):
        for j in d:
            l=j.get('categories',{}).get('location','') or ''
            if pat.search(j['text']) and not senior.search(j['text']) and loc.search(l):
                t=j.get('descriptionPlain','')+' '+' '.join(x.get('content','') for x in j.get('lists',[]))
                out.append(('lever',s,j['text'],l,j['hostedUrl'],re.sub(r'<[^>]+>',' ',t)))
    return out
res=[]
with cf.ThreadPoolExecutor(16) as ex:
    for r in ex.map(scan,sorted(set(slugs))): res+=r
json.dump(res,open(sys.argv[1] if len(sys.argv)>1 else 'roles.json','w'))
print(len(res))
