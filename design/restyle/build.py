THEMES = {
"A": dict(title="A · Ink-green ledger", bg="#EEF1F0", paper="#FFFFFF", ink="#14201C", slate="#55625D", rule="#D3DAD7", acc="#0F5C4D", acc2="#0B4337", accbg="#E1EEEA",
          sel="#E8EFED", ui="'Helvetica Neue','Inter',-apple-system,'Segoe UI',Arial,sans-serif", head="600", note="#EDEFE6", noteink="#4A4A2E", desk="#DDE3E0"),
"B": dict(title="B · Warm neutral, oxblood", bg="#F1EEE9", paper="#FFFEFC", ink="#211A19", slate="#675C58", rule="#DCD5CD", acc="#7A1F2B", acc2="#5E1721", accbg="#F3E4E4",
          sel="#F0E9E2", ui="'Source Sans 3','Helvetica Neue',Arial,sans-serif", head="600", note="#F1EBDD", noteink="#4F4430", desk="#E4DDD3"),
}
THEMES["C"]=dict(title="C · Ink and Rule", bg="#F5F6F7", paper="#FFFFFF", ink="#16181D", slate="#5B616B", rule="#D9DCE1", acc="#16181D", acc2="#000000", accbg="#EEF0F3",
          sel="#EEF0F3", ui="'IBM Plex Sans','Helvetica Neue',Arial,sans-serif", head="600", note="#F5F6F7", noteink="#5B616B", desk="#E6E8EB")
EXTRA={"C":"""
:root{--brick:#B42318;--ochre:#8A5A00;--moss:#1E6B3A;--decided:#33415C;--link:#1D5FBF}
.btn:focus-visible,a:focus-visible,.dec:focus-visible,textarea:focus-visible{outline:2px solid var(--link);outline-offset:2px}
.btn,.dec,.note textarea,.notice,.vh .tabs,kbd{border-radius:2px}
.pair,.found,.desk{border-radius:2px}
.notice{border:1px solid var(--rule);background:#fff}
.m-d{background:var(--decided)}.stat.d{color:var(--decided)}
.row.sel{box-shadow:inset 2px 0 0 var(--ink)}
.val em{background:#FDECEA;padding:0 1px}
th:nth-child(2),td:nth-child(2){text-align:right;padding-right:28px;width:60px}
.lh h2,.dechead,.found h3{letter-spacing:.04em}
.top{border-bottom-color:var(--ink)}
.brand i{border-color:var(--ink)}.brand i:after{background:var(--ink)}
.dec.on{background:#fff;box-shadow:inset 0 0 0 1px var(--ink);border-color:var(--ink)}
.page .hit{background:#FDECEA;outline-color:var(--brick)}
"""}
TPL = open("template.html").read()
for k, t in THEMES.items():
    s = TPL
    for a, b in t.items(): s = s.replace("{{"+a+"}}", b)
    s = s.replace("{{extra}}", EXTRA.get(k, ""))
    open(f"conflicts-{k}.html", "w").write(s)
