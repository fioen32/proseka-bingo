"""Copy only the validated data and referenced images from the local development folder."""
import argparse
import shutil
import sys
import tempfile
from pathlib import Path
import update_data as u
import prepare_release as p

def stage(source, destination, mode):
    source = source.resolve()
    destination = destination.resolve()
    u.require(source != destination, "Source and destination must differ")
    u.require(not (destination / "data").exists() and not (destination / "jackets").exists(),
              "Destination data or jackets directory already exists. Do not overwrite; review existing files.")
    with u.update_lock(source):
        music = u.read_bytes(source / "data/musics.json")
        meta = u.read_bytes(source / "data/metadata.json")
        rows = u.parse_json(music, "music data")
        u.validate_rows(rows, u.datetime.now(u.JST).date())
        u.require(not u.missing_images(source, rows), "Missing or invalid jacket images")
        with tempfile.TemporaryDirectory(prefix="bingo-stage-", dir=destination) as t:
            tmp = Path(t)
            for name in p.WEB_FILES:
                shutil.copyfile(destination / name, tmp / name)
            (tmp / "data").mkdir()
            (tmp / "jackets").mkdir()
            (tmp / "data/musics.json").write_bytes(music)
            (tmp / "data/metadata.json").write_bytes(meta)
            for name in sorted({r["jacket"] + ".png" for r in rows}):
                shutil.copyfile(source / "jackets" / name, tmp / "jackets" / name)
            p.manifest(tmp, mode=mode)
            (tmp / "data").rename(destination / "data")
            try:
                (tmp / "jackets").rename(destination / "jackets")
            except OSError:
                (destination / "data").rename(tmp / "data")
                raise
    print(f"Copied {len(rows)} songs and {len({r['jacket'] for r in rows})} jacket images.")
    print("Development data and Git repository are unchanged. Verify publication permissions before git add.")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--mode", choices=["provisional", "confirmed"], required=True)
    args = parser.parse_args()
    try:
        stage(args.source, Path(__file__).resolve().parent, args.mode)
        return 0
    except (OSError, ValueError, u.UpdateError) as e:
        print(f"Staging failed: {e}", file=sys.stderr)
        return 1

if __name__ == "__main__":
    raise SystemExit(main())
