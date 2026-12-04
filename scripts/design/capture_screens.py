"""Capture real screens of the published Cyclone phone app on an Android emulator (design handoff).

Runs inside `.github/workflows/design-screens.yml`, after the release APK is installed. It drives the app the way a
person would, by reading the screen's accessibility tree (uiautomator) and tapping elements by their label, never by
fixed coordinates, and saves for each screen:
- `<out>/<nn>-<name>.png`: the screenshot;
- `<out>/<nn>-<name>.txt`: the texts and labels visible on it (what an agent needs to name elements).

Nothing here signs in, types a secret, grants an approval or changes the phone beyond opening the app's own pages.
Every step is best effort: a screen that cannot be reached is logged and skipped, never fatal.
"""
from __future__ import annotations

import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path

PACKAGE = "com.cyclone.mobile"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "screens")
LOG: list[str] = []
counter = 0


def adb(*args: str, binary: bool = False, timeout: int = 60):
    done = subprocess.run(["adb", *args], capture_output=True, timeout=timeout)
    return done.stdout if binary else done.stdout.decode("utf-8", "replace")


def log(text: str) -> None:
    LOG.append(text)
    print(text, flush=True)


def dump() -> list[dict]:
    """Every node on screen: text, label, bounds, clickable."""
    adb("shell", "uiautomator", "dump", "/sdcard/ui.xml")
    raw = adb("exec-out", "cat", "/sdcard/ui.xml")
    try:
        root = ET.fromstring(raw[raw.find("<?xml"):] if "<?xml" in raw else raw)
    except ET.ParseError:
        return []
    nodes = []
    for node in root.iter("node"):
        bounds = [int(x) for x in re.findall(r"\d+", node.get("bounds", ""))]
        if len(bounds) != 4:
            continue
        nodes.append({"text": node.get("text", ""), "desc": node.get("content-desc", ""), "bounds": bounds,
                      "clickable": node.get("clickable") == "true", "package": node.get("package", "")})
    return nodes


def visible_texts(nodes: list[dict]) -> list[str]:
    seen, out = set(), []
    for n in nodes:
        for value in (n["text"], n["desc"]):
            value = value.strip()
            if value and value not in seen:
                seen.add(value)
                out.append(value)
    return out


def shot(name: str, settle: float = 2.5) -> None:
    global counter
    time.sleep(settle)
    counter += 1
    stem = f"{counter:02d}-{name}"
    png = adb("exec-out", "screencap", "-p", binary=True)
    (OUT / f"{stem}.png").write_bytes(png)
    texts = visible_texts(dump())
    (OUT / f"{stem}.txt").write_text("\n".join(texts) + "\n", encoding="utf-8")
    log(f"shot {stem} ({len(png) // 1024} KB, {len(texts)} labels)")


def find(label: str, nodes: list[dict] | None = None, exact: bool = False) -> dict | None:
    nodes = dump() if nodes is None else nodes
    want = label.lower()
    for n in nodes:
        for value in (n["text"], n["desc"]):
            v = value.strip().lower()
            if v and ((v == want) if exact else (v == want or v.startswith(want))):
                return n
    return None


def tap(label: str, exact: bool = False) -> bool:
    node = find(label, exact=exact)
    if node is None:
        log(f"  not found: {label!r}")
        return False
    x1, y1, x2, y2 = node["bounds"]
    adb("shell", "input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2))
    log(f"  tapped {label!r}")
    return True


def back() -> None:
    adb("shell", "input", "keyevent", "KEYCODE_BACK")
    time.sleep(1.2)


def scroll_down() -> None:
    size = re.search(r"(\d+)x(\d+)", adb("shell", "wm", "size"))
    w, h = (int(size.group(1)), int(size.group(2))) if size else (1080, 2400)
    adb("shell", "input", "swipe", str(w // 2), str(int(h * 0.72)), str(w // 2), str(int(h * 0.30)), "450")
    time.sleep(1.0)


def launch() -> None:
    adb("shell", "am", "force-stop", PACKAGE)
    adb("shell", "monkey", "-p", PACKAGE, "-c", "android.intent.category.LAUNCHER", "1")
    time.sleep(10)


def in_app() -> bool:
    return any(n["package"] == PACKAGE for n in dump())


def past_first_run() -> None:
    """A first start may show setup or permission screens: capture each, then move on politely."""
    for step in range(6):
        nodes = dump()
        if find("Home", nodes, exact=True) and find("AI", nodes, exact=True):
            return
        shot(f"first-run-{step + 1}", settle=1)
        for label in ("Not now", "Skip", "Later", "Maybe later", "Continue", "Got it", "Close", "Done", "Start", "Next"):
            if find(label, nodes, exact=True):
                tap(label, exact=True)
                break
        else:
            back()
        time.sleep(2)
        if not in_app():
            launch()


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    adb("shell", "settings", "put", "system", "screen_off_timeout", "1800000")
    launch()
    past_first_run()

    log("== Home")
    shot("home", settle=4)
    scroll_down()
    shot("home-scrolled")
    scroll_down()
    shot("home-bottom")

    log("== Search")
    launch()
    past_first_run()
    if tap("Search Cyclone") or tap("Search", exact=True):
        shot("search-sheet")
        back()

    for tab, settle in (("Profiles", 3), ("AI", 6), ("Skills", 3), ("Brain", 3)):
        log(f"== {tab}")
        if tap(tab, exact=True):
            shot(f"tab-{tab.lower()}", settle=settle)
            scroll_down()
            shot(f"tab-{tab.lower()}-scrolled")

    log("== Settings")
    tap("Home", exact=True)
    time.sleep(2)
    if tap("Settings", exact=True) or tap("Open settings") or tap("Menu"):
        shot("settings")
        scroll_down()
        shot("settings-scrolled")
        for section in ("AI", "Appearance", "Visual quality", "Drive", "Phone", "Privacy", "About"):
            if tap(section, exact=True):
                shot(f"settings-{section.lower().replace(' ', '-')}")
                back()
    (OUT / "capture-log.txt").write_text("\n".join(LOG) + "\n", encoding="utf-8")
    log(f"done: {counter} screens")
    return 0


if __name__ == "__main__":
    sys.exit(main())
