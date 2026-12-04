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
    adb("shell", "rm", "-f", "/sdcard/ui.xml")  # a dump that fails (an animated page never idles) must not reuse the last
    adb("shell", "uiautomator", "dump", "/sdcard/ui.xml")
    raw = adb("exec-out", "cat", "/sdcard/ui.xml")
    try:
        root = ET.fromstring(raw[raw.find("<?xml"):] if "<?xml" in raw else raw)
    except ET.ParseError:
        return []
    nodes = []
    for node in root.iter("node"):
        if node.get("package") == "android":
            continue  # system dialogs (e.g. "isn't responding" on a slow emulator) are hidden, never tapped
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


def screencap() -> bytes:
    """The screen as PNG, through a file on the device; empty when Android refuses (a FLAG_SECURE screen)."""
    adb("shell", "rm", "-f", "/sdcard/shot.png")
    err = adb("shell", "screencap", "-p", "/sdcard/shot.png")
    png = adb("exec-out", "cat", "/sdcard/shot.png", binary=True)
    if not png.startswith(b"\x89PNG"):
        log(f"  screencap gave no image: {err.strip()[:200]!r}")
        return b""
    return png


def shot(name: str, settle: float = 2.5) -> None:
    """Saves the screenshot and the visible labels. A protected screen (FLAG_SECURE, e.g. recovery words) keeps
    only its labels: Android refuses its pixels, by design."""
    global counter
    time.sleep(settle)
    counter += 1
    stem = f"{counter:02d}-{name}"
    png = screencap()
    texts = visible_texts(dump())
    if png:
        (OUT / f"{stem}.png").write_bytes(png)
    (OUT / f"{stem}.txt").write_text(("" if png else "# protected screen: no screenshot\n") + "\n".join(texts) + "\n",
                                     encoding="utf-8")
    log(f"shot {stem} ({len(png) // 1024} KB{'' if png else ', protected'}, {len(texts)} labels)")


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


FIRST_RUN_BUTTONS = ("Continue without restoring", "Not now", "Skip", "Later", "Maybe later", "Continue", "Got it",
                     "Close", "Done", "Start", "Next", "Allow")


def find_first_run_button() -> str | None:
    """The first polite way forward on screen, scrolling down up to three times to reach it."""
    for _ in range(4):
        nodes = dump()
        for label in FIRST_RUN_BUTTONS:
            if find(label, nodes, exact=True):
                return label
        scroll_down()
    return None


def at_home(nodes: list[dict]) -> bool:
    return bool(find("Home", nodes, exact=True) and find("AI", nodes, exact=True))


def past_first_run() -> None:
    """A first start may show the Safe restore offer or setup screens: capture each once, then move on politely."""
    seen: set[str] = set()
    for _ in range(8):
        nodes = dump()
        if at_home(nodes):
            return
        key = "|".join(visible_texts(nodes)[:3])
        if key not in seen:
            seen.add(key)
            shot(f"first-run-{len(seen)}", settle=1)
        label = find_first_run_button()
        if label:
            tap(label, exact=True)
        else:
            back()
        time.sleep(4)
        if not in_app():
            launch()
    log("  still not at Home after the first-run steps")


def tap_tab(label: str) -> bool:
    """A tab in the bottom bar: the lowest element with that exact label (Home's round actions share some names)."""
    want = label.lower()
    matches = [n for n in dump() if want in (n["text"].strip().lower(), n["desc"].strip().lower())]
    if not matches:
        log(f"  tab not found: {label!r}")
        return False
    x1, y1, x2, y2 = max(matches, key=lambda n: n["bounds"][1])["bounds"]
    adb("shell", "input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2))
    log(f"  tab {label!r}")
    return True


def fresh() -> None:
    """Each section starts from a fresh launch on Home, so one page's leftovers never steer the next."""
    launch()
    past_first_run()


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    adb("shell", "settings", "put", "system", "screen_off_timeout", "1800000")
    adb("shell", "settings", "put", "global", "hide_error_dialogs", "1")  # a slow software GPU trips ANR dialogs
    fresh()

    log("== Home")
    shot("home", settle=4)
    scroll_down()
    shot("home-scrolled")
    scroll_down()
    shot("home-bottom")

    log("== Search")
    fresh()
    if tap("Search Cyclone") or tap("Search", exact=True):
        shot("search-sheet")

    for tab, settle in (("Profiles", 3), ("AI", 6), ("Skills", 3), ("Brain", 3)):
        log(f"== {tab}")
        fresh()
        if tap_tab(tab):
            shot(f"tab-{tab.lower()}", settle=settle)
            scroll_down()
            shot(f"tab-{tab.lower()}-scrolled")

    log("== Settings")
    for section in (None, "Model & API", "Visual quality", "Set up Cyclone", "Permissions", "App Maps"):
        fresh()
        if not tap("Settings", exact=True):
            break
        time.sleep(2)
        if section is None:
            shot("settings")
            scroll_down()
            shot("settings-scrolled")
            scroll_down()
            shot("settings-bottom")
        elif tap(section, exact=True) or (scroll_down() or tap(section, exact=True)):
            shot(f"settings-{re.sub(r'[^a-z]+', '-', section.lower()).strip('-')}")
            scroll_down()
            shot(f"settings-{re.sub(r'[^a-z]+', '-', section.lower()).strip('-')}-scrolled")
    (OUT / "capture-log.txt").write_text("\n".join(LOG) + "\n", encoding="utf-8")
    log(f"done: {counter} screens")
    return 0


if __name__ == "__main__":
    sys.exit(main())
