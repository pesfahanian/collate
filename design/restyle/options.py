import re
src = open("conflicts-C.html").read()
head, rest = src.split('<main class="main">', 1)
tail = rest.split('</main>', 1)[1]

EXTRA = """
.main{display:block;max-width:1100px}
.crumb{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:14px}
.optnote{background:#fff;border:1px dashed var(--ink);border-radius:2px;padding:8px 12px;margin-bottom:16px;font-size:12.5px;color:var(--slate)}
.optnote b{color:var(--ink)}
.grp{background:var(--paper);border:1px solid var(--rule);border-radius:2px;margin-bottom:14px}
.gh{display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border-bottom:1px solid var(--rule);background:#FAFAFB}
.gh .v{font-family:var(--mono);font-size:20px;font-weight:500}
.gh .c{font-size:12.5px;color:var(--slate);display:flex;gap:8px;align-items:center}
.gh .c .mk{width:10px;height:10px;display:inline-block}
.doc-row{display:flex;justify-content:space-between;align-items:center;padding:7px 14px;border-bottom:1px solid var(--rule);cursor:pointer;font-size:13px}
.doc-row:last-child{border-bottom:0}.doc-row:hover{background:var(--sel)}
.doc-row.on{background:var(--sel);box-shadow:inset 3px 0 0 var(--ink)}
.doc-row .t{color:var(--slate);font-size:12px}
.tag{font-size:11px;font-weight:600;border:1px solid var(--ink);border-radius:2px;padding:0 6px;line-height:18px}
.vw{background:var(--paper);border:1px solid var(--rule);border-radius:2px;padding:12px 14px}
.vw .vh2{display:flex;justify-content:space-between;font-size:12.5px;color:var(--slate);margin-bottom:8px}
.vw .vh2 b{color:var(--ink)}
.vw .desk{max-height:340px;overflow:hidden}
.q2{font-family:var(--mono);font-size:12px;color:var(--slate);margin-top:8px}.q2 q{color:var(--ink)}
.cols{display:grid;gap:14px}
.col{background:var(--paper);border:1px solid var(--rule);border-radius:2px;padding:12px 14px;min-width:0}
.col .says{font-size:12px;color:var(--slate)}.col .val{font-family:var(--mono);font-size:22px;font-weight:500;margin:2px 0 4px}
.col .cnt{font-size:12.5px;display:flex;gap:8px;align-items:center;margin-bottom:8px}
.arrows{display:flex;gap:6px;align-items:center;font-size:12px;color:var(--slate)}
.arrows span.b{border:1px solid #8c9692;border-radius:2px;padding:0 8px;line-height:22px;background:#fff;color:var(--ink)}
.thumb{width:100%;aspect-ratio:4/3;background:#fff;border:1px solid var(--rule);position:relative;overflow:hidden;margin-top:8px}
.thumb:before{content:"";position:absolute;inset:8px;background:repeating-linear-gradient(#e6e8eb 0 2px,transparent 2px 9px)}
.link{font-size:12.5px;text-decoration:underline;cursor:pointer}
.dl{margin:4px 0;font-size:12.5px;display:flex;justify-content:space-between;border-bottom:1px solid var(--rule);padding:3px 0}
.dec3{display:flex;gap:10px;margin-top:16px}
.dec3 .dec{flex:1;min-width:0}
.m1{background:var(--moss);border-radius:50%;box-sizing:border-box;border:2px solid var(--moss)}
.m2{background:var(--brick);transform:rotate(45deg) scale(.82)}
.pane2{background:var(--paper);border:1px solid var(--rule);border-radius:2px;padding:10px 14px;margin-bottom:12px}
.pane2 .pt{font-size:12.5px;display:flex;justify-content:space-between;margin-bottom:6px}
.split{display:grid;grid-template-columns:minmax(0,1fr) 420px;gap:20px;align-items:start}
.sticky{position:sticky;top:12px}
.pane2 .pt b{font-family:var(--mono);font-weight:500}
"""

def page(val, label="Birth date"):
    return f'''<div class="desk"><div class="page"><div class="h">DOCUMENT</div><div class="photo"></div>
<div class="ln"><span>Family name</span><span>DESHMUKH</span></div><div class="ln"><span>Given name</span><span>ANANYA S</span></div>
<div class="ln hit"><span>{label}</span><span>{val}</span></div><div class="ln"><span>Country</span><span>INDIA</span></div><div class="ln"><span>Place of birth</span><span>PUNE</span></div></div></div>'''

def decide():
    return '''<div class="dechead" style="margin-top:18px">Your decision</div><div class="dec3">
<button class="dec"><kbd>1</kbd><span class="t">Real conflict<small>The documents truly differ</small></span></button>
<button class="dec"><kbd>2</kbd><span class="t">Explained<small>There is a reason</small></span></button>
<button class="dec"><kbd>3</kbd><span class="t">Reading error<small>The pages agree. The app misread one</small></span></button></div>'''

def crumb(): return '<div class="crumb"><h1>Date of birth</h1><span class="pg">2 of 8 · ANANYA S DESHMUKH</span></div>'
def note(t): return f'<div class="optnote">{t}</div>'

DOCS6 = [("02_passport_bio_page.jpg","Passport · p. 1"),("05_I-485_application.pdf","I-485 · p. 1"),("17_I-693_medical.pdf","I-693 · p. 1"),("22_EAD_card.jpg","EAD · p. 1"),("23_driver_license.jpg","Driver's license · p. 1"),("25_national_id.jpg","National ID · p. 1")]

def o1():
    rows6 = "".join(f'<div class="doc-row"><span>{a}</span><span class="t">{b}</span></div>' for a,b in DOCS6)
    left = f'''<div class="grp"><div class="gh"><span class="v">November 5, 1991</span><span class="c">Found in 6 documents</span></div>{rows6}</div>
<div class="grp"><div class="gh"><span class="v">11/15/1991</span><span class="c"><i class="mk m2"></i>Found in 1 document</span></div>
<div class="doc-row on"><span>04_I-130_petition.pdf</span><span class="t">I-130 · p. 1 &nbsp; <span class="tag">Showing</span></span></div></div>
<div class="grp"><div class="gh"><span class="v">05/11/1991</span><span class="c"><i class="mk m2"></i>Found in 1 document</span></div>
<div class="doc-row"><span>01_birth_certificate_Ananya.pdf</span><span class="t">Birth certificate · p. 1</span></div></div>'''+decide()
    right = f'''<div class="vw sticky"><div class="vh2"><span><b>04_I-130_petition.pdf</b><br>I-130 · page 1 of 3</span><span style="text-align:right">− ×1 +<br>⟲ ⟳</span></div>{page("11/15/1991","Beneficiary date of birth")}
<div class="q2">Quote: <q>Beneficiary date of birth: 11/15/1991</q></div>
<div style="margin-top:10px;display:flex;justify-content:space-between;font-size:12.5px"><span class="link">Correct this reading <kbd>E</kbd></span><span class="arrows"><span class="b">‹</span> 3 of 8 <span class="b">›</span></span></div></div>'''
    return crumb()+note("<b>Option 1 · One list grouped by value, page viewer on the right.</b> Click any document name on the left and its page shows in the viewer on the right. The viewer stays in place while you scroll. No left, right or pairs. It opens on the odd value.")+f'<div class="split"><div>{left}</div><div>{right}</div></div>'

def o2():
    return crumb()+note("<b>Option 2 · One page per different value.</b> Each value has its own page. Arrows flip through documents that agree. No choosing pairs. With three values the third wraps below.")+f'''
<div class="cols" style="grid-template-columns:1fr 1fr">
<div class="col"><div class="says">Says</div><div class="val">November 5, 1991</div><div class="cnt">Found in 6 documents <span class="arrows"><span class="b">‹</span> 1 of 6 <span class="b">›</span></span></div>
<div class="dl"><b style="font-weight:600">02_passport_bio_page.jpg</b><span>Passport · p. 1</span></div>{page("05 NOV 1991")}<div class="q2">Quote: <q>Date of birth: 05 NOV 1991</q></div></div>
<div class="col"><div class="says">Says</div><div class="val">11/15/1991</div><div class="cnt"><i class="mk m2" style="width:10px;height:10px;display:inline-block"></i>Found in 1 document</div>
<div class="dl"><b style="font-weight:600">04_I-130_petition.pdf</b><span>I-130 · p. 1</span></div>{page("11/15/1991","Beneficiary date of birth")}<div class="q2">Quote: <q>Beneficiary date of birth: 11/15/1991</q></div></div>
<div class="col" style="grid-column:1/2"><div class="says">Says</div><div class="val">05/11/1991</div><div class="cnt"><i class="mk m2" style="width:10px;height:10px;display:inline-block"></i>Found in 1 document</div>
<div class="dl"><b style="font-weight:600">01_birth_certificate_Ananya.pdf</b><span>Birth certificate · p. 1</span></div>{page("05/11/1991")}<div class="q2">Quote: <q>Date of birth: 05/11/1991</q></div></div></div>'''+decide()

def o3():
    def card(val, n, docs, quote, bad):
        lst="".join(f'<div class="dl"><span>{a}</span><span class="link">Open page</span></div>' for a in docs)
        mk='<i class="mk m2" style="width:10px;height:10px;display:inline-block"></i>' if bad else ''
        return f'<div class="col"><div class="val">{val}</div><div class="cnt">{mk}Found in {n} document{"s" if n>1 else ""}</div>{lst}<div class="thumb"></div><div class="q2">Quote: <q>{quote}</q></div></div>'
    return crumb()+note("<b>Option 3 · Cards per value, page opens full size on click.</b> Click \"Open page\" or the preview and the page opens large over the screen, with Next and Close.")+f'''
<div class="cols" style="grid-template-columns:1.25fr 1fr 1fr">
{card("November 5, 1991",6,["Passport · p. 1","I-485 · p. 1","I-693 · p. 1","EAD · p. 1","Driver's license · p. 1","National ID · p. 1"],"Date of birth: 05 NOV 1991",False)}
{card("11/15/1991",1,["I-130 petition · p. 1"],"Beneficiary date of birth: 11/15/1991",True)}
{card("05/11/1991",1,["Birth certificate · p. 1"],"Date of birth: 05/11/1991",True)}</div>'''+decide()

def o4():
    pages = "".join(f'<div class="doc-row{" on" if i in (0,6) else ""}"><span>{a}</span><span class="t">{b} {"<span class=tag>Showing</span>" if i in (0,6) else ""}</span></div>' for i,(a,b) in enumerate(DOCS6+[("04_I-130_petition.pdf","I-130 · p. 1"),("01_birth_certificate_Ananya.pdf","Birth certificate · p. 1")]))
    pages = "".join(f'<div class="doc-row{" on" if a.startswith(("02_","04_")) else ""}"><span>{a}</span><span class="t">{b} {"<span class=tag>Showing</span>" if a.startswith(("02_","04_")) else ""}</span></div>' for a,b in DOCS6+[("04_I-130_petition.pdf","I-130 · p. 1"),("01_birth_certificate_Ananya.pdf","Birth certificate · p. 1")])
    return crumb()+note("<b>Option 4 · Same screen, new words.</b> Two pages, each labelled with its document and what it says. Click a document in the list and it replaces the page that says something different. No Left or Right wording.")+f'''
<div class="grp" style="margin-bottom:14px"><div class="gh"><span class="c" style="font-weight:600;color:var(--ink)">Documents</span><span class="c">Click a document to see its page</span></div>{pages}</div>
<div class="pane2"><div class="pt"><span><b>02_passport_bio_page.jpg</b> · says <b>November 5, 1991</b></span><span>⟲ ⟳</span></div>{page("05 NOV 1991")}</div>
<div class="pane2"><div class="pt"><span><b>04_I-130_petition.pdf</b> · says <b>11/15/1991</b></span><span>⟲ ⟳</span></div>{page("11/15/1991","Beneficiary date of birth")}</div>'''+decide()

for n,f in enumerate([o1,o2,o3,o4],1):
    h = head.replace("</style>", EXTRA+"</style>",1).replace("Collate — C · Ink and Rule", f"Collate — Option {n}")
    open(f"compare-{n}.html","w").write(h+'<main class="main">'+f()+'</main>'+tail)
