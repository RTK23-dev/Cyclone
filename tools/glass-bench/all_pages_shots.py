"""Screenshots of every Glass page (Monitor and Workspace) for design review, with the same fixtures as home_shots.py.

A real gateway serves the built Glass with a seeded Command Center. Phone data, tasks, approvals and routines are
FIXTURES (see home_shots.py); every other request goes to the real local gateway, so pages without a fixture show their
real empty or error state. Nothing here touches the owner's Cyclone.

    python tools/glass-bench/all_pages_shots.py --out shots/v3 --label v3 [--narrow]
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import home_shots as hs  # noqa: E402
from glass_bench import harness  # noqa: E402

ROUTES = [
    ("monitor-home", "#/home"), ("monitor-devices", "#/devices"), ("monitor-phone", "#/phone"), ("monitor-runs", "#/runs"),
    ("monitor-run", "#/runs/run_fixture_002"), ("monitor-apps", "#/apps"), ("monitor-app", "@app"),
    ("monitor-knowledge", "#/knowledge"), ("monitor-lab", "#/lab"), ("monitor-market", "#/market"),
    ("monitor-settings", "#/settings"), ("monitor-remote", "#/remote"), ("monitor-attach", "#/attach"),
    ("ws-home", "#/command/home"), ("ws-page", "@page"), ("ws-approvals", "#/command/approvals"),
    ("ws-tasks", "#/command/tasks"), ("ws-routines", "#/command/routines"), ("ws-results", "#/command/results"),
    ("ws-accounts", "#/command/accounts"), ("ws-numbers", "#/command/numbers"), ("ws-vault", "#/command/vault"),
    ("ws-connections", "#/command/connections"), ("ws-fleet", "#/command/fleet"), ("ws-health", "#/command/health"),
    ("ws-ai", "#/command/ai"), ("ws-ports", "#/command/ports"), ("ws-trash", "#/command/trash"),
]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--label", required=True)
    parser.add_argument("--narrow", action="store_true", help="also shoot 760x1000")
    parser.add_argument("--only", default="", help="comma-separated route names")
    parser.add_argument("--theme", choices=("dark", "light"), default="dark", help="light sets data-theme on <html>")
    args = parser.parse_args()
    from playwright.sync_api import sync_playwright

    args.out.mkdir(parents=True, exist_ok=True)
    views = {"desktop": (1440, 900)} | ({"narrow": (760, 1000)} if args.narrow else {})
    only = {x for x in args.only.split(",") if x}
    harness.seed = hs.seed_workspace  # type: ignore[assignment]
    lines = []
    with harness.gateway() as (gw, _), sync_playwright() as p:
        browser = p.chromium.launch(executable_path=str(harness.CHROMIUM) if harness.CHROMIUM.exists() else None)
        try:
            for view, (w, h) in views.items():
                context = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
                page = context.new_page()
                page.route("**/v1/pc/welcome", lambda route: route.fulfill(status=200, content_type="application/json", body='{"seen": true}'))
                hs.install_fixtures(page, hs.STATES["dense"])
                page.goto(gw.launch_url())
                page.wait_for_timeout(1500)
                if args.theme == "light":
                    page.evaluate("document.documentElement.dataset.theme = 'light'")
                for name, target in ROUTES:
                    if only and name not in only:
                        continue
                    if target.startswith("@"):
                        source, pattern = {"@app": ("#/apps", 'a[href^="#/apps/"]'), "@page": ("#/command/home", 'a[href^="#/command/page/"]')}[target]
                        page.evaluate(f"location.hash = '{source}'")
                        page.wait_for_timeout(1800)
                        target = page.evaluate(f"document.querySelector('{pattern}')?.getAttribute('href') || '{source}'")
                    page.evaluate(f"location.hash = '{target}'")
                    page.wait_for_timeout(1800)
                    overflow = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
                    tall = min(4000, max(h, page.evaluate("document.documentElement.scrollHeight")))
                    page.set_viewport_size({"width": w, "height": tall})
                    page.wait_for_timeout(250)
                    file = f"{args.label}-{name}-{view}.png"
                    page.screenshot(path=str(args.out / file))
                    page.set_viewport_size({"width": w, "height": h})
                    lines.append(f"{file}\t{target}\t{w}x{h}\thorizontal overflow {overflow}px")
                context.close()
        finally:
            browser.close()
    (args.out / "INDEX.txt").write_text(
        "Fixture screens (phone data, tasks, approvals, routines from tools/glass-bench/home_shots.py); everything else is a\n"
        "real local gateway with a seeded workspace and no phone.\n\n" + "\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
