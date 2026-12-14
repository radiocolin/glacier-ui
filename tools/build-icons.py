#!/usr/bin/env python3
"""Build the glossy icon set in src/icons/ from Material Icons shapes.

The shapes are Google's Material Icons (Apache-2.0, see src/icons/LICENSE-material.txt),
taken from the @material-design-icons/svg package (filled style). This script
re-renders them with a 2000s treatment: vertical gradient, darker rim,
glass highlight on the top half, and a soft drop shadow. Some icons are split
into layers so they can be two-tone.

    python3 tools/build-icons.py
"""
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "src" / "icons"

# Material Icons paths (24x24), some split into sub-shapes.
M = {
    "add_circle": "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm5 11h-4v4h-2v-4H7v-2h4V7h2v4h4v2z",
    "folder": "M10 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z",
    "folder_open": "M20 6h-8l-2-2H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm0 12H4V8h16v10z",
    "edit_body": "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25z",
    "edit_cap": "M20.71 7.04a.996.996 0 0 0 0-1.41l-2.34-2.34a.996.996 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z",
    "delete_can": "M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12z",
    "delete_lid": "M19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z",
    "sync": "M12 4V1L8 5l4 4V6c3.31 0 6 2.69 6 6 0 1.01-.25 1.97-.7 2.8l1.46 1.46A7.93 7.93 0 0 0 20 12c0-4.42-3.58-8-8-8zm0 14c-3.31 0-6-2.69-6-6 0-1.01.25-1.97.7-2.8L5.24 7.74A7.93 7.93 0 0 0 4 12c0 4.42 3.58 8 8 8v3l4-4-4-4v3z",
    "help": "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 17h-2v-2h2v2zm2.07-7.75-.9.92C13.45 12.9 13 13.5 13 15h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26c.37-.36.59-.86.59-1.41 0-1.1-.9-2-2-2s-2 .9-2 2H8c0-2.21 1.79-4 4-4s4 1.79 4 4c0 .88-.36 1.68-.93 2.25z",
    "home": "M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z",
    "public": "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z",
    "public_land_w": "M11 19.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93z",
    "public_land_e": "M17.9 17.39c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z",
    "bulb_base": "M9 21c0 .5.4 1 1 1h4c.6 0 1-.5 1-1v-1H9v1z",
    "bulb_glass": "M12 2C8.1 2 5 5.1 5 9c0 2.4 1.2 4.5 3 5.7V17c0 .5.4 1 1 1h6c.6 0 1-.5 1-1v-2.3c1.8-1.3 3-3.4 3-5.7 0-3.9-3.1-7-7-7z",
    "speed_dial": "m20.38 8.57-1.23 1.85a8 8 0 0 1-.22 7.58H5.07A8 8 0 0 1 15.58 6.85l1.85-1.23A10 10 0 0 0 3.35 19a2 2 0 0 0 1.72 1h13.85a2 2 0 0 0 1.74-1 10 10 0 0 0-.27-10.44z",
    "speed_needle": "M10.59 15.41a2 2 0 0 0 2.83 0l5.66-8.49-8.49 5.66a2 2 0 0 0 0 2.83z",
    "terminal_frame": "M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16c1.1 0 2-.9 2-2V6a2 2 0 0 0-2-2zm0 14H4V8h16v10z",
    "terminal_prompt": "M7.5 17l-1.41-1.41L8.67 13l-2.59-2.59L7.5 9l4 4-4 4z",
    "terminal_cursor": "M18 17h-6v-2h6v2z",
    "warning": "M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z",
}

# Palettes: (highlight, middle, shadow, rim)
BLUE = ("#8fc0f7", "#3f7fd6", "#1f4f9e", "#143a75")
GREEN = ("#9be66a", "#46ad22", "#22780f", "#1a560b")
AMBER = ("#ffe08a", "#f5b52a", "#d4860c", "#8a5208")
STEEL = ("#f2f4f7", "#b5bdc6", "#7f8994", "#4a525b")
RED = ("#f8a088", "#e0533a", "#b8321e", "#7f1a0f")
CREAM = ("#fffaf0", "#f1e2c0", "#d8c08c", "#8a6a3a")
GRAPHITE = ("#8e98a4", "#4c5560", "#2c333b", "#14181d")
YELLOW = ("#fff09a", "#fac829", "#e09a06", "#8a5a00")
ROSE = ("#ffc4c4", "#e98282", "#c25656", "#7f2a2a")
LIGHT = ("#ffffff", "#e9f1fb", "#bcd3ef", "#7f9cc4")


def layer(d, pal, gloss=True, clip=None, rim=1.0):
    return dict(d=d, pal=pal, gloss=gloss, clip=clip, rim=rim)


def flat(svg):
    """A plain SVG fragment drawn as-is (underlays, details)."""
    return dict(raw=svg)


ICONS = {
    "add": [
        layer("M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z", GREEN),
        flat('<path d="M10.1 5.8h3.8v4.3h4.3v3.8h-4.3v4.3h-3.8v-4.3H5.8v-3.8h4.3z" fill="url(#plus)" '
             'stroke="#1f5e0d" stroke-width="1.1" stroke-linejoin="round" paint-order="stroke"/>'),
    ],
    "appearance": [
        layer("M12 2C6.49 2 2 6.49 2 12s4.49 10 10 10c1.38 0 2.5-1.12 2.5-2.5 0-.61-.23-1.2-.64-1.67-.08-.1-.13-.21-.13-.33 0-.28.22-.5.5-.5H16c3.31 0 6-2.69 6-6 0-4.96-4.49-9-10-9z", CREAM),
        flat('<circle cx="6.5" cy="11.5" r="1.7" fill="#d9412b" stroke="#8e2216" stroke-width=".5"/>'
             '<circle cx="9.5" cy="7.3" r="1.7" fill="#f0b323" stroke="#8a5208" stroke-width=".5"/>'
             '<circle cx="14.5" cy="7.3" r="1.7" fill="#4caf3e" stroke="#1f5e0d" stroke-width=".5"/>'
             '<circle cx="17.5" cy="11.5" r="1.7" fill="#3373cf" stroke="#143a75" stroke-width=".5"/>'),
    ],
    "power": [
        layer("M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z", RED),
        flat('<g fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round">'
             '<path d="M8.4 8.2a5.2 5.2 0 1 0 7.2 0"/><path d="M12 5.8v5.4"/></g>'),
    ],
    "print": [
        flat('<path d="M7 2.5h10v6H7z" fill="#fff" stroke="#6f7e92" stroke-width=".8"/>'),
        layer("M19 8H5c-1.66 0-3 1.34-3 3v6h4v-3h12v3h4v-6c0-1.66-1.34-3-3-3z", STEEL),
        flat('<path d="M7 14h10v7.5H7z" fill="#fff" stroke="#6f7e92" stroke-width=".8"/>'
             '<path d="M9 16.8h6M9 19h4" stroke="#4a78c2" stroke-width="1" stroke-linecap="round"/>'
             '<circle cx="18" cy="11" r=".9" fill="#46ad22"/>'),
    ],
    "send": [
        layer("M2.01 21L23 12 2.01 3 2 10l15 2-15 2z", BLUE),
    ],
    "drafts": [
        flat('<path d="M5 2.5h10l4 4V21.5H5z" fill="#fff" stroke="#7f8994" stroke-width=".8" stroke-linejoin="round"/>'
             '<path d="M15 2.5v4h4" fill="#e6eaef" stroke="#7f8994" stroke-width=".8" stroke-linejoin="round"/>'
             '<path d="M7.5 10h9M7.5 13h9M7.5 16h5" stroke="#9fb0c4" stroke-width=".9" stroke-linecap="round"/>'),
        layer("M10 22v-2.6l7.4-7.4 2.6 2.6L12.6 22z", AMBER),
    ],
    "mail": [
        flat('<defs><linearGradient id="env" x1="0" y1="0" x2="0" y2="1">'
             '<stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#dde3ec"/></linearGradient></defs>'
             '<rect x="2.5" y="5" width="19" height="14" rx="1.6" fill="url(#env)" stroke="#6f7e92" stroke-width=".8"/>'
             '<path d="M3 6.2l9 6.6 9-6.6" fill="none" stroke="#4a78c2" stroke-width="1.4" stroke-linejoin="round"/>'
             '<path d="M3 18.4l6.6-5.6M21 18.4l-6.6-5.6" fill="none" stroke="#9fb0c4" stroke-width=".8"/>'),
    ],
    "document": [
        flat('<defs><linearGradient id="sheet" x1="0" y1="0" x2="1" y2="1">'
             '<stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#dfe5ee"/></linearGradient></defs>'
             '<path d="M5.5 2.5h8.5l5 5v13.2c0 .5-.4.8-.8.8H5.5c-.5 0-.8-.3-.8-.8V3.3c0-.5.3-.8.8-.8z" '
             'fill="url(#sheet)" stroke="#6f7e92" stroke-width=".8" stroke-linejoin="round"/>'
             '<path d="M14 2.5v4.2c0 .5.3.8.8.8H19z" fill="#c9d3e0" stroke="#6f7e92" stroke-width=".8" stroke-linejoin="round"/>'
             '<g stroke="#4a78c2" stroke-width="1.1" stroke-linecap="round">'
             '<path d="M7.5 11h9M7.5 13.6h9M7.5 16.2h9M7.5 18.8h5.5"/></g>'),
    ],
    "folder": [
        layer(M["folder"], BLUE, gloss=False),
        layer("M2 9.5h20V18c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2z", (BLUE[0], "#79a8e6", BLUE[1], BLUE[3])),
    ],
    "open": [
        flat('<path d="M5 6.5h12.5v8H5z" fill="#fff" stroke="#9fb0c4" stroke-width=".5"/>'),
        layer(M["folder_open"], BLUE),
        layer("M6 10.5h16.5l-2.4 9.5H2z", (BLUE[0], "#79a8e6", BLUE[1], BLUE[3])),
    ],
    "edit": [
        layer(M["edit_body"], AMBER),
        flat('<path d="M3 17.25V21h3.75z" fill="#f3d6a8" stroke="#8a5208" stroke-width=".5" stroke-linejoin="round"/>'
             '<path d="M3 19.4V21h1.6z" fill="#333"/>'),
        layer(M["edit_cap"], ROSE),
    ],
    "remove": [
        layer(M["delete_can"], STEEL),
        flat('<path d="M9.5 9.5v9M12 9.5v9M14.5 9.5v9" stroke="#6b7580" stroke-width=".9" stroke-linecap="round" opacity=".7"/>'),
        layer(M["delete_lid"], STEEL),
    ],
    "reset": [
        layer(M["sync"], BLUE, rim=1.3),
    ],
    "help": [
        layer("M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z", BLUE),
        flat('<g stroke="#143a75" stroke-width="4.3" stroke-linecap="round" fill="none">'
             '<path d="M9 9.4a3 3 0 1 1 4.4 2.6c-1 .6-1.4 1.1-1.4 2.3v.3"/><path d="M12 17.7v.01"/></g>'
             '<g stroke="url(#plus)" stroke-width="2.6" stroke-linecap="round" fill="none">'
             '<path d="M9 9.4a3 3 0 1 1 4.4 2.6c-1 .6-1.4 1.1-1.4 2.3v.3"/><path d="M12 17.7v.01"/></g>'),
    ],
    "home": [
        layer(M["home"], CREAM, clip=(0, 11.6, 24, 13)),
        layer(M["home"], RED, clip=(0, 0, 24, 11.6)),
        flat('<path d="M10 20v-6h4v6" fill="#8a5a2b" stroke="#5c3a18" stroke-width=".5"/>'),
    ],
    "web-browser": [
        layer("M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z", BLUE, gloss=False),
        layer(M["public_land_w"], GREEN, gloss=False, rim=0.6),
        layer(M["public_land_e"], GREEN, gloss=False, rim=0.6),
        flat('<ellipse cx="12" cy="7.5" rx="8" ry="5" fill="url(#gloss)" opacity=".8"/>'),
    ],
    "terminal": [
        flat('<rect x="3.5" y="7.5" width="17" height="11" fill="#0d1014"/>'),
        layer(M["terminal_frame"], GRAPHITE),
        flat(f'<path d="{M["terminal_prompt"]}" fill="#5be35b"/><path d="{M["terminal_cursor"]}" fill="#e9eef3"/>'),
    ],
    "tip": [
        layer(M["bulb_glass"], YELLOW),
        flat('<path d="M10 17.5v-3.2l-1.6-2.2M14 17.5v-3.2l1.6-2.2" fill="none" stroke="#a86f00" stroke-width=".8" opacity=".8"/>'),
        layer(M["bulb_base"], STEEL),
        flat('<path d="M9 19.4h6" stroke="#59626c" stroke-width=".6"/>'),
    ],
    "dashboard": [
        layer("M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z", ("#5b6b80", "#26313f", "#121820", "#0a0e14"), gloss=False),
        flat('<g transform="translate(12 12.6) scale(.72) translate(-12 -12)">'
             f'<path d="{M["speed_dial"]}" fill="#e9eef5"/><path d="{M["speed_needle"]}" fill="#ff5a3c"/></g>'
             '<circle cx="12" cy="12.6" r=".9" fill="#e9eef5"/>'),
        flat('<ellipse cx="12" cy="7.2" rx="7.6" ry="4.6" fill="url(#gloss)" opacity=".55"/>'),
    ],
    "warning": [
        flat('<rect x="10.5" y="9.5" width="3" height="9" fill="#222"/>'),
        layer(M["warning"], YELLOW),
    ],
}


def render(name, layers):
    defs, body = [], []
    for i, L in enumerate(layers):
        if "raw" in L:
            body.append(L["raw"])
            continue
        hi, mid, lo, rim = L["pal"]
        defs.append(
            f'<linearGradient id="f{i}" x1="0" y1="0" x2="0" y2="1">'
            f'<stop offset="0" stop-color="{hi}"/><stop offset=".55" stop-color="{mid}"/>'
            f'<stop offset="1" stop-color="{lo}"/></linearGradient>'
        )
        clip_attr = ""
        if L["clip"]:
            x, y, w, h = L["clip"]
            defs.append(f'<clipPath id="k{i}"><rect x="{x}" y="{y}" width="{w}" height="{h}"/></clipPath>')
            clip_attr = f' clip-path="url(#k{i})"'
        body.append(f"<g{clip_attr}>")
        # Rim: a stroke painted under the fill, so only its outer half shows.
        body.append(
            f'<path d="{L["d"]}" fill="url(#f{i})" stroke="{rim}" stroke-width="{L["rim"]}" '
            f'stroke-linejoin="round" paint-order="stroke"/>'
        )
        if L["gloss"]:
            defs.append(f'<clipPath id="c{i}"><path d="{L["d"]}"/></clipPath>')
            body.append(f'<ellipse cx="12" cy="20.5" rx="9" ry="5" fill="url(#glow)" clip-path="url(#c{i})"/>')
            body.append(f'<ellipse cx="12" cy="2.6" rx="12.5" ry="9.4" fill="url(#gloss)" clip-path="url(#c{i})"/>')
        body.append("</g>")

    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">'
        "<!-- Based on Material Icons (Apache-2.0); see LICENSE-material.txt -->"
        "<defs>"
        '<linearGradient id="gloss" x1="0" y1="0" x2="0" y2="1">'
        '<stop offset="0" stop-color="#fff" stop-opacity=".95"/>'
        '<stop offset=".7" stop-color="#fff" stop-opacity=".35"/>'
        '<stop offset="1" stop-color="#fff" stop-opacity=".15"/></linearGradient>'
        '<radialGradient id="glow" cx=".5" cy=".5" r=".5">'
        '<stop offset="0" stop-color="#fff" stop-opacity=".45"/>'
        '<stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>'
        '<linearGradient id="plus" x1="0" y1="0" x2="0" y2="1">'
        '<stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#e6eef5"/></linearGradient>'
        '<filter id="shadow" x="-20%" y="-20%" width="140%" height="150%">'
        '<feDropShadow dx="0" dy=".7" stdDeviation=".6" flood-color="#000" flood-opacity=".35"/></filter>'
        + "".join(defs)
        + "</defs>"
        '<g filter="url(#shadow)" transform="translate(12 12) scale(.94) translate(-12 -12)">'
        + "".join(body)
        + "</g></svg>\n"
    )


if __name__ == "__main__":
    for name, layers in ICONS.items():
        (OUT / f"{name}.svg").write_text(render(name, layers))
        print("wrote", name)
