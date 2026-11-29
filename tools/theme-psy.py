#!/usr/bin/env python3
"""Re-themes the ASTRO-PSY assessment (psy/index.html, a compiled React bundle) and the fatigue monitor's own popups
(consent dialog, "Are you OK?" screen, report) to the game's Lyra night style, the same as the Nabu Health app.

ASTRO-PSY is built on the same colour tokens as Nabu Health, so the same mapping applies; it also loads the same
override stylesheet (health/theme.css). The monitor's popups use inline styles, in psy/index.html and in monitor.js
(the copy the game uses), so those are remapped too.

Run once:  python3 tools/theme-psy.py        (it refuses to run twice on psy/index.html)
"""
import re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
F = ROOT / "psy" / "index.html"
MARK = "<!-- nabu-theme: lyra-night -->"
t = F.read_text(encoding="utf-8")
if MARK in t:
    sys.exit("psy/index.html is already themed")

TOK = {
    "space": ("241 245 249", "#141220"), "space-card": ("255 255 255", "#1d1a2a"), "space-raised": ("232 238 244", "#262137"),
    "space-border": ("214 222 230", "#3a3350"), "ink": ("61 61 60", "#ece6f6"), "ink-soft": ("79 79 78", "#d3cbe3"),
    "muted": ("107 107 106", "#a197b8"), "accent": ("28 128 173", "#3fc7b5"), "accent-soft": ("43 159 204", "#8fe3d6"),
    "ok": ("31 138 91", "#6fd38f"), "watch": ("183 121 31", "#f2c14e"), "alert": ("197 48 48", "#f07a8a"),
}
rgb = lambda h: " ".join(str(int(h[i:i + 2], 16)) for i in (1, 3, 5))
hexof = lambda old: "#" + "".join(f"{int(x):02x}" for x in old.split())

# 1. every stylesheet rule: token colours (rgb triplets and #rrggbb[aa]); white only where it is a card
def restyle(block):
    def rule(m):
        sel, body = m.group(1), m.group(2)
        for tok, (old, new) in TOK.items():
            if tok == "space-card":
                continue
            body = body.replace(f"rgb({old} ", f"rgb({rgb(new)} ")
            body = re.sub(re.escape(hexof(old)) + r"(?=[0-9a-fA-F]{2}\b|[;}\s])", new, body, flags=re.I)
        if sel.strip() in (".card", ".bg-white") or "space-card" in sel:
            body = body.replace("rgb(255 255 255 ", "rgb(29 26 42 ")
            body = re.sub(r"#ffffff(?=[0-9a-fA-F]{2}\b)", "#1d1a2a", body, flags=re.I)
        body = body.replace("border-color:#e5e7eb", "border-color:#3a3350")
        if "bg-ink\\/40" in sel:
            body = "background-color:#08060ecc"
        return sel + "{" + body + "}"
    return re.sub(r"([^{}]+)\{([^{}]*)\}", rule, block)
t = re.sub(r"(<style[^>]*>)(.*?)(</style>)", lambda m: m.group(1) + restyle(m.group(2)) + m.group(3), t, flags=re.S)

# 2. the same colours as hex in the scripts
HEX = {"#1C80AD": "#3fc7b5", "#2B9FCC": "#8fe3d6", "#B7791F": "#f2c14e", "#C53030": "#f07a8a", "#1F8A5B": "#6fd38f",
       "#3D3D3C": "#ece6f6", "#4F4F4E": "#d3cbe3", "#6B6B6A": "#a197b8", "#D6DEE6": "#3a3350", "#F1F5F9": "#141220"}
for old, new in HEX.items():
    t = re.sub(re.escape(old) + r"(?![0-9a-fA-F]{3}\b)", new, t, flags=re.I)

# 3. the fatigue monitor's popups (inline styles): consent dialog, report card, status pills, buttons
INLINE = [
    ("background:#fff;color:#16213A", "background:#1d1a2a;color:#ece6f6;border:1px solid #3a3350"),
    ("color:#16213A", "color:#ece6f6"), ("background:#E9EDF4", "background:#262137"), ("background:#F8FAFC", "background:#262137"),
    ("solid #D5DBE6", "solid #3a3350"), ("solid #CBD5E1", "solid #3a3350"), ("dashed #CBD5E1", "dashed #3a3350"),
    ("color:#64748B", "color:#a197b8"), ("color:#5B6782", "color:#a197b8"),
    ("ok: ['#DFF2E7', '#1E7F4E']", "ok: ['#1d3a2c', '#7fdc9c']"), ("warn: ['#FFF2CC', '#9A6B00']", "warn: ['#3a3018', '#f2c14e']"),
    ("bad: ['#FBE0E0', '#B42323']", "bad: ['#3d1f27', '#f48c9a']"), ("['#E9EDF4', '#5B6782']", "['#262137', '#a197b8']"),
    ("border:1px solid #CBD5E1;border-radius:16px;padding:16px;background:#fff", "border:1px solid #3a3350;border-radius:16px;padding:16px;background:#1d1a2a;color:#ece6f6"),
    # the camera selector box in chapter 1 and the report boxes (after the borders above are remapped)
    ("border-radius:16px;padding:14px 16px;background:#fff;", "border-radius:16px;padding:14px 16px;background:#1d1a2a;color:#ece6f6;"),
    ("border:1px solid #3a3350;background:#fff;", "border:1px solid #3a3350;background:#262137;color:#ece6f6;"),
    ("border-radius:16px;padding:16px;background:#fff;", "border-radius:16px;padding:16px;background:#1d1a2a;color:#ece6f6;"),
]
# English number and date formats, and the downloadable report's language and title
ENGLISH = [
    ('.replace(".",",")', ''),                                     # 1,25 → 1.25
    ("toLocaleString('ro-RO')", "toLocaleString('en-GB')"),
    ('<html lang="ro">', '<html lang="en">'),
    ("<title>Raport Nabu</title>", "<title>Nabu report</title>"),
    ("Raport Nabu ·", "Nabu report ·"),
]
def inline(s):
    for a, b in INLINE + ENGLISH:
        s = s.replace(a, b)
    return s
t = inline(t)
t = t.replace('l="Cmdr. A. Popescu"', 'l="Commander"')       # the same astronaut as in the game

# 4. fonts and page
t = t.replace("family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600",
              "family=Chakra+Petch:wght@500;600;700&family=IBM+Plex+Sans:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600")
t = t.replace("JetBrains Mono", "IBM Plex Mono").replace("font-family:Inter,", 'font-family:"IBM Plex Sans",')
t = t.replace(":root{color-scheme:light;", ":root{color-scheme:dark;")
t = t.replace("</head>", f'{MARK}<link rel="stylesheet" href="../health/theme.css"></head>', 1)
F.write_text(t, encoding="utf-8")

# 5. the game's own copy of the monitor (same popups)
M = ROOT / "monitor.js"
m = M.read_text(encoding="utf-8")
m2 = inline(m)
if m2 != m:
    M.write_text(m2, encoding="utf-8")
print("ASTRO-PSY themed; monitor.js popups", "themed" if m2 != m else "already themed")
