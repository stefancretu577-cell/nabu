#!/usr/bin/env python3
"""Re-themes the Nabu Health app (health/index.html, a compiled React bundle) to match the game.

The bundle is built on named colour tokens (space, space-card, space-raised, space-border, ink, muted, accent, ok,
watch, alert). This script remaps every token, in the compiled CSS and in the chart colours inside the JavaScript,
to the Lyra Base palette, switches the fonts to the game's (Chakra Petch, IBM Plex Sans, IBM Plex Mono), fixes the
names that contradicted the game (ISS, NABU-1), reads the mission day from the game, and adds a small override
stylesheet (health/theme.css).

Run once:  python3 tools/theme-health.py        (it refuses to run twice on the same file)
"""
import re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
F = ROOT / "health" / "index.html"
MARK = "<!-- nabu-theme: lyra-night -->"
t = F.read_text(encoding="utf-8")
if MARK in t:
    sys.exit("health/index.html is already themed")

# token: (old rgb triplet, new hex)
TOK = {
    "space":        ("241 245 249", "#141220"),
    "space-card":   ("255 255 255", "#1d1a2a"),
    "space-raised": ("232 238 244", "#262137"),
    "space-border": ("214 222 230", "#3a3350"),
    "ink":          ("61 61 60",    "#ece6f6"),
    "ink-soft":     ("79 79 78",    "#d3cbe3"),
    "muted":        ("107 107 106", "#a197b8"),
    "accent":       ("28 128 173",  "#3fc7b5"),
    "accent-soft":  ("43 159 204",  "#8fe3d6"),
    "ok":           ("31 138 91",   "#6fd38f"),
    "watch":        ("183 121 31",  "#f2c14e"),
    "alert":        ("197 48 48",   "#f07a8a"),
}
rgb = lambda h: " ".join(str(int(h[i:i + 2], 16)) for i in (1, 3, 5))
n = {"css": 0, "hex": 0}

# 1. compiled utility classes: .bg-space{...rgb(241 245 249 / ...)} and the /NN alpha variants (#rrggbbAA)
def css_rule(m):
    name, body = m.group(1), m.group(2)
    base = re.sub(r"\\/\d+$", "", name)                       # bg-space-card\/90 -> bg-space-card
    tok = re.sub(r"^(bg|text|border|ring|ring-offset|from|to|via|fill|stroke|divide|outline|placeholder|shadow|decoration|accent|caret)-", "", base)
    if tok not in TOK:
        return m.group(0)
    old, new = TOK[tok]
    oldhex = "#" + "".join(f"{int(x):02x}" for x in old.split())
    b2 = body.replace(f"rgb({old}", f"rgb({rgb(new)}")
    b2 = re.sub(re.escape(oldhex) + r"(?=[0-9a-fA-F]{2}\b|[;}\s])", new, b2, flags=re.I)
    if b2 != body:
        n["css"] += 1
    return "." + name + "{" + b2 + "}"
t = re.sub(r"\.((?:[a-z-]+:)?(?:bg|text|border|ring|ring-offset|from|to|via|fill|stroke|divide|outline|shadow)-[a-z-]+(?:\\/\d+)?)\{([^{}]*)\}", css_rule, t)

# 1b. component rules (.card, .label, dividers, hover: variants) carry the same token values under other names:
#     remap the token triplets everywhere in the stylesheets except the 3D twin overlay (.hs-, .exo-, already dark).
def restyle(block):
    def rule(m):
        sel, body = m.group(1), m.group(2)
        if sel.lstrip().startswith((".hs", ".exo")):
            return m.group(0)
        for tok, (old, new) in TOK.items():
            if tok == "space-card":
                continue
            oldhex = "#" + "".join(f"{int(x):02x}" for x in old.split())
            body = body.replace(f"rgb({old} ", f"rgb({rgb(new)} ")
            body = re.sub(re.escape(oldhex) + r"(?=[0-9a-fA-F]{2}\b|[;}\s])", new, body, flags=re.I)
        if sel.strip() in (".card", ".bg-white") or "space-card" in sel:
            body = body.replace("rgb(255 255 255 ", "rgb(29 26 42 ")
        body = body.replace("border-color:#e5e7eb", "border-color:#3a3350")
        if "bg-ink\\/40" in sel:
            body = "background-color:#08060ecc"                 # modal backdrop: darker, not lavender
        return sel + "{" + body + "}"
    return re.sub(r"([^{}]+)\{([^{}]*)\}", rule, block)
t = re.sub(r"(<style[^>]*>)(.*?)(</style>)", lambda m: m.group(1) + restyle(m.group(2)) + m.group(3), t, flags=re.S)

# 2. the same colours written as hex in the JavaScript (charts, inline styles)
HEX = {"#1C80AD": "#3fc7b5", "#2B9FCC": "#8fe3d6", "#B7791F": "#f2c14e", "#C53030": "#f07a8a", "#1F8A5B": "#6fd38f",
       "#3D3D3C": "#ece6f6", "#4F4F4E": "#d3cbe3", "#6B6B6A": "#a197b8", "#D6DEE6": "#3a3350", "#F1F5F9": "#141220"}
for old, new in HEX.items():
    t, k = re.subn(re.escape(old) + r"(?![0-9a-fA-F]{3}\b)", new, t, flags=re.I); n["hex"] += k
# white used as a card or chart background in JS (not white text): dot outlines, card gradients, tooltip boxes
for a, b in [('stroke:"#FFFFFF"', 'stroke:"#1d1a2a"'), ("transparent 70%), #FFFFFF", "transparent 70%), #1d1a2a"),
             ('backgroundColor:"#fff",border:"1px solid #ccc"', 'backgroundColor:"#1d1a2a",border:"1px solid #3a3350"'),
             ("--tw-ring-offset-color: #FFFFFF", "--tw-ring-offset-color: #1d1a2a"),
             (".bg-white{--tw-bg-opacity: 1;background-color:rgb(255 255 255", ".bg-white{--tw-bg-opacity: 1;background-color:rgb(29 26 42")]:
    t = t.replace(a, b)

# 3. page ground and colour scheme
t = t.replace(":root{color-scheme:light;background:#141220}", ":root{color-scheme:dark;background:#141220}")
t = t.replace(":root{color-scheme:light;", ":root{color-scheme:dark;")

# 4. fonts: the game's families
t = t.replace("family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600",
              "family=Chakra+Petch:wght@500;600;700&family=IBM+Plex+Sans:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600")
t = t.replace("JetBrains Mono", "IBM Plex Mono").replace("font-family:Inter,", 'font-family:"IBM Plex Sans",').replace("fontFamily:\"Inter", "fontFamily:\"IBM Plex Sans")

# 5. names and facts that contradicted the game
t = t.replace('name:"Cmdr. A. Popescu",callsign:"NABU-1",initials:"AP",station:"International Space Station"',
              'name:"Commander",callsign:"Lyra-1",initials:"C",station:"Lyra Base · planet Nabu"')
t = t.replace("an={day:47,", 'an={day:(()=>{try{const g=JSON.parse(localStorage.getItem("nabu.en.v2"));return g&&g.day>0?g.day:47}catch(e){return 47}})(),')
t = t.replace('"Ku-band · AOS · 0.6 s latency"', '"Earth link · relay via Lyra comms · light delay ~8 min"')
t = t.replace('{name:"Ing. Marin",', '{name:"Eng. Marin",')
# the last two Romanian strings on screen
t = t.replace("Bluetooth (serviciul standard Heart Rate)", "Bluetooth (standard Heart Rate service)")
t = t.replace(':"Deconectat"', ':"Disconnected"')
t = t.replace('"detalii NOAA":"detalii NASA"', '"NOAA details":"NASA details"')
t = t.replace('name:"Risc SANS (vedere)",unit:"% risc"', 'name:"SANS risk (vision)",unit:"% risk"')
t = t.replace('"Teaca nervului optic (ONSD)"', '"Optic nerve sheath (ONSD)"')
t = t.replace('unit:"% pierdere"', 'unit:"% loss"')
t = t.replace('unit:"% risc"', 'unit:"% risk"')
t = t.replace('children:["actualizat: ",', 'children:["updated: ",')
t = t.replace('" · critic ≥ "', '" · critical ≥ "')
t = t.replace('"ro-RO"', '"en-GB"')                          # dates and times in English format
t = t.replace('watch:"WARNING",alert:"CRITIC"}', 'watch:"WARNING",alert:"CRITICAL"}')
t = t.replace('CRITIC:{title:"CRITIC"', 'CRITIC:{title:"Critical"').replace('CRITIC:{label:"CRITIC"', 'CRITIC:{label:"CRITICAL"')
t = t.replace('"Relay oprit"', '"Relay off"').replace('"Nabu OS · ceasul astronautului"', '"Nabu OS · the astronaut\'s watch"')
# the Lyra Base crew, as in the game and the console
t = t.replace('Hp=[{name:"Cmdr. Ionescu",missionDays:142},{name:"Dr. Popa",missionDays:142},{name:"Eng. Marin",missionDays:87}]',
              'Hp=[{name:"Commander",missionDays:142},{name:"Alexander",missionDays:142},{name:"Ana",missionDays:87}]')

# 5b. remove the Nabu OS smartwatch section (a watch simulator and relay set-up, not part of the game)
t = t.replace("y.jsx(Dee,{onComplete:S}),y.jsx(Zee,{})]}", "y.jsx(Dee,{onComplete:S})]}")
t = t.replace(',"To-do list","Nabu OS watch"]', ',"To-do list"]')

# 6. override stylesheet, loaded last
t = t.replace("</head>", f'{MARK}<link rel="stylesheet" href="theme.css"></head>', 1) if "</head>" in t else t.replace('<div id="root"></div>', f'{MARK}<link rel="stylesheet" href="theme.css"><div id="root"></div>', 1)
F.write_text(t, encoding="utf-8")
print(f"themed: {n['css']} utility rules, {n['hex']} hex colours in scripts")
