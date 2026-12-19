"""
Regenerate data/fixtures/fr-payload-subset.json from a live France Atlas checkout.
Read-only on the source: /root/projects/france/data/payload/payload.json and
web/data/bank/datasets/*.json. Selection order is fixed, so the output is
byte-stable for a given payload. The NL atlas uses the same payload canon, so no
per-country branch exists here (see nl-shape-note.md).

  python3 data/fixtures/make-fr-subset.py
"""
import json, os, collections
SRC="/root/projects/france/data/payload/payload.json"
DS="/root/projects/france/web/data/bank/datasets"
p=json.load(open(SRC))
nodes=p['nodes']; by={n['i']:n for n in nodes}
child=collections.defaultdict(list)
for n in nodes:
    if n.get('p'): child[n['p']].append(n['i'])
root=[n for n in nodes if n.get('p') is None][0]

def chain(i):
    c=[]; cur=i
    while cur and cur in by:
        c.append(cur); cur=by[cur].get('p')
    return list(reversed(c))

kept=[]
def take(i):
    for a in chain(i):
        if a not in kept: kept.append(a)

# 1) explicit ids required by the brief
take('N2G01')
for i in ['G45WX','NLBhous0d48d4e050cf']: take(i)
# 2) one math-rich node per branch (deterministic: first in payload order)
seen_branch=set()
for n in nodes:
    br=chain(n['i'])[1] if len(chain(n['i']))>1 else None
    if not br or br in seen_branch: continue
    if (n.get('math') or {}).get('items'):
        take(n['i']); seen_branch.add(br)
# 3) two whole branches, breadth first
for b in root.get('kids',[])[:3]:
    take(b)
    for d in child.get(b,[])[:3]:
        take(d)
        for k in child.get(d,[])[:3]:
            take(k)
            for g in child.get(k,[])[:1]:
                take(g)
# 4) nodes with ds (dataset binding path)
for n in nodes:
    if n.get('ds'): take(n['i'])
# 5) math-free leaves and deep chains for maxDepth
deep=sorted([n for n in nodes if n['d']>=4], key=lambda n:n['i'])
for n in deep:
    if len([k for k in kept if by[k]['d']>=4])>=6: break
    take(n['i'])
kept=kept[:64]
byk=set(kept)
out=[]
for i in kept:
    n=by[i]
    m=n.get('math') or {}
    items=m.get('items') or []
    rec={'i':i,'p':n.get('p'),'t':n.get('t'),'d':n.get('d'),'l':n.get('l'),
         'prob':n.get('prob',''),'tier':n.get('tier',''),'hyp_n':n.get('hyp_n',0),
         'fr_label':n.get('fr_label'),'kids':[k for k in (n.get('kids') or []) if k in byk]}
    if n.get('ds'): rec['ds']=n['ds']
    if n.get('mdls'): rec['mdls']=n['mdls']
    if n.get('ev'): rec['ev']=n['ev'][:2]
    if items:
        rec['math']={'n':m.get('n',len(items)),'items':[{'title':it.get('title',''),'tex':it.get('tex',''),'tag':it.get('tag','')} for it in items]}
    out.append(rec)
series=[]
for f in sorted(os.listdir(DS)):
    if not f.endswith('.json'): continue
    d=json.load(open(os.path.join(DS,f)))
    first=(d.get('series') or [{}])[0]
    pts=[q for q in (first.get('points') or []) if isinstance(q,dict)]
    pts.sort(key=lambda q:(q.get('x') if q.get('x') is not None else 0))
    pts=pts[:24]
    units=[x.get('unit') for x in (d.get('fields') or []) if x.get('unit')]
    series.append({'id':d.get('id',f[:-5]),'title':d.get('title',f[:-5]),
      'unit':(units or (d.get('quality') or {}).get('units') or [''])[0],
      'kind':'time' if (d.get('temporal') or {}).get('kind')=='time' else 'years',
      'years':[q.get('x') for q in pts],'values':[q.get('v') for q in pts],
      'series_labels':[s.get('label','') for s in (d.get('series') or [])][:6],
      'source':(d.get('source') or {}).get('provider',''),'truncated':True})
payload={'nodes':out,'links':[{'s':n['p'],'t':n['i']} for n in out if n.get('p')],
 'quiz':[],'roles':{},'series':series,
 'meta':{'title':'FR atlas payload subset (fixture)','source':SRC,'generated':'2026-12-13',
   'with_math':sum(1 for n in out if (n.get('math') or {}).get('items')),
   'with_ds':sum(1 for n in out if n.get('ds')),'nodes_total':len(out),
   'series_total':len(series),
   'note':'subset of the France Atlas payload; series rows come from web/data/bank/datasets/*.json (u3ve.dataset/1.0), truncated to 24 points each; the NL atlas shares this payload canon'}}
txt=json.dumps(payload,ensure_ascii=False,separators=(',',':'))
open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'fr-payload-subset.json'),'w').write(txt)
print('nodes',len(out),'bytes',len(txt.encode()),'math',payload['meta']['with_math'],
      'items',sum(len(n['math']['items']) for n in out if n.get('math')),
      'nomath',sum(1 for n in out if not n.get('math')),
      'deep4',sum(1 for n in out if n['d']>=4))
