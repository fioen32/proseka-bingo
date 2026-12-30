"""Validate a release and build only the files intended for GitHub Pages."""
from pathlib import Path
from datetime import datetime
import argparse
import re
import shutil
import sys
import update_data as u

ROOT = Path(__file__).resolve().parent
WEB_FILES = (
    "index.html", "index.css", "index.js",
    "create.html", "create.css", "create.js",
    "play.html", "play.css", "play.js",
    "result.html", "result.css", "result.js",
    "history.html", "history.css", "history.js",
    "share.html", "share.css", "share.js",
    "share-page.js", "share-link.js",
    "common.css", "common.js", "music.js", "storage.js", "session.js",
    "bingo.js", "archive.js", "image-link.js", "site-config.js",
    "guide.html", "faq.html", "about.html", "privacy.html", "contact.html",
    "updates.html", "support.css",
    "challenge.html", "challenge-play.html", "challenge-stats.html", "challenge.css",
    "challenge-analysis.js", "challenge-stats.js",
    "challenge-result.html", "challenge-backup.html", "challenge-share.html",
    "challenge-image.js", "challenge-transfer.js", "challenge-export-ui.js",
    "challenge-result.js", "challenge-backup.js", "challenge-share.js", "challenge-export.css",
    "challenge-state.js", "challenge-storage.js", "challenge-core.js",
    "challenge-music.js", "challenge-manager.js", "challenge-play.js", "challenge-home.js", "challenge-link.js",
    "selection.html", "selection-edit.html", "selection.css",
    "selection-state.js", "selection-catalog.js", "selection-storage.js", "selection-link.js",
    "selection-core.js", "selection-manager.js", "selection-edit.js", "selection-home.js",
    "selection-result.html", "selection-result.js", "selection-result-ui.js",
    "selection-compare.html", "selection-compare.js",
    "selection-export.html", "selection-export.js", "selection-export.css",
    "selection-image.js", "selection-render.js", "selection-transfer.js",
    "selection-share.html", "selection-share.js", "selection-backup.html", "selection-backup.js",
)

def manifest(root: Path, *, mode="confirmed", now=None):
    u.require(mode in ("confirmed", "provisional"), "Release mode must be confirmed or provisional")
    for name in ("data", "jackets"):
        u.require((root / name).is_dir() and not (root / name).is_symlink(),
                  f"Missing or invalid directory: {name}")
    for name in (*WEB_FILES, "data/musics.json", "data/metadata.json"):
        p = root / name
        u.require(p.is_file() and not p.is_symlink(), f"Missing or invalid file: {name}")
    config = (root / "site-config.js").read_text(encoding="utf-8-sig")
    modes = re.findall(r'^\s*eligibility\s*:\s*["\']([^"\']+)["\']', config, re.M)
    u.require(modes == [mode], f"site-config.js: eligibility must match release mode {mode}")
    today = (now or datetime.now(u.JST)).date()
    raw = u.read_bytes(root / "data/musics.json")
    rows = u.parse_json(raw, "music data")
    u.validate_rows(rows, today)
    count = sum(r["isAvailable"] and (r["isCheerfulEligible"] is True if mode == "confirmed" else r["isCheerfulEligible"] is not False) for r in rows)
    u.require(count >= 25, f"At least 25 eligible songs required in {mode} mode; got {count}")
    meta = u.parse_json(u.read_bytes(root / "data/metadata.json"), "metadata")
    u.require(isinstance(meta, dict) and isinstance(meta.get("updatedAt"), str),
              "metadata.json: missing updatedAt")
    try:
        date = datetime.fromisoformat(meta["updatedAt"])
        u.require(date.tzinfo is not None, "updatedAt must contain a timezone")
    except ValueError as e:
        raise u.UpdateError("metadata.json: invalid updatedAt") from e
    if "sha256" in meta:
        u.require(meta["sha256"] == u.hashlib.sha256(raw).hexdigest(),
                  "metadata.json: music data checksum mismatch")
    if "musicCount" in meta:
        u.require(meta["musicCount"] == len(rows), "metadata.json: music count mismatch")
    pending, placeholders = u.jacket_inventory(root, rows)
    u.require(not pending, "Missing jacket images: " + ", ".join(pending))
    u.validate_jacket_metadata(meta, placeholders)
    jackets = sorted({f'jackets/{r["jacket"]}.png' for r in rows})
    return [*WEB_FILES, "data/musics.json", "data/metadata.json", *jackets]

def build(root: Path, out: Path, *, mode="confirmed", now=None):
    files = manifest(root, mode=mode, now=now)
    out.mkdir(parents=True, exist_ok=False)
    try:
        for name in files:
            dest = out / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(root / name, dest)
        (out / ".nojekyll").touch()
    except BaseException:
        shutil.rmtree(out)
        raise
    print(f"Release artifact prepared: {len(files)} files + .nojekyll")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=["confirmed", "provisional"], default="confirmed", help="explicit release mode; development is never allowed")
    parser.add_argument("--output", type=Path, help="new output folder; omit to validate only")
    args = parser.parse_args()
    try:
        if args.output:
            build(ROOT, args.output, mode=args.mode)
        else:
            print(f"Release preflight OK: {len(manifest(ROOT, mode=args.mode))} files")
        return 0
    except (u.UpdateError, OSError, ValueError) as e:
        print(f"Release blocked: {e}", file=sys.stderr)
        return 1

if __name__ == "__main__":
    raise SystemExit(main())
