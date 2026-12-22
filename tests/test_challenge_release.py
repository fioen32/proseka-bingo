"""Check that all local resources needed by the new entry points are present in the release allowlist."""
import unittest
import tempfile
import shutil
import re
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit
import prepare_release as release
import update_data as u
from test_update_data import NOW, row, png

ROOT = Path(__file__).resolve().parents[1]

class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
        self.resources = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get("id"):
            self.ids.append(attrs["id"])
        for key in ("href", "src"):
            if attrs.get(key):
                self.resources.append(attrs[key])

class ChallengeReleaseTest(unittest.TestCase):
    def test_entry_points_and_dependencies_allowlisted(self):
        for page in (name for name in release.WEB_FILES if name.endswith(".html")):
            self.assertIn(page, release.WEB_FILES)
            parser = Links()
            parser.feed((ROOT / page).read_text(encoding="utf-8-sig"))
            for ref in parser.resources:
                url = urlsplit(ref)
                if url.path and not url.netloc and not url.scheme:
                    name = url.path.removeprefix("./")
                    self.assertIn(name, release.WEB_FILES, f"{page}: {name}")
                    self.assertTrue((ROOT / name).is_file(), name)

    def test_new_page_ids_unique(self):
        for page in (name for name in release.WEB_FILES if name.endswith(".html")):
            parser = Links()
            parser.feed((ROOT / page).read_text(encoding="utf-8-sig"))
            self.assertEqual(len(parser.ids),len(set(parser.ids)),page)

    def test_literal_element_ids_exist(self):
        for page in ("create", "play", "challenge-play", "challenge-stats", "challenge-result", "challenge-backup", "challenge-share"):
            parser = Links()
            parser.feed((ROOT / (page + ".html")).read_text(encoding="utf-8"))
            script = (ROOT / (page + ".js")).read_text(encoding="utf-8")
            required = set(re.findall(r'\$\("([a-zA-Z0-9_-]+)"\)', script))
            self.assertTrue(required.issubset(set(parser.ids)), f"{page}: {required - set(parser.ids)}")

    def test_support_pages_and_release_notes(self):
        for page in ("guide.html", "faq.html", "about.html", "privacy.html", "updates.html"):
            text = (ROOT / page).read_text(encoding="utf-8-sig")
            self.assertIn("全曲チャレンジ", text, page)
            self.assertNotIn("非公式ファン制作・開発版", text, page)
        self.assertIn("全曲チャレンジ", (ROOT / "index.html").read_text(encoding="utf-8-sig"))
        self.assertIn("v1.0.0 全曲チャレンジ追加", (ROOT / "updates.html").read_text(encoding="utf-8-sig"))
        self.assertNotIn("現在は開発中", (ROOT / "challenge.html").read_text(encoding="utf-8-sig"))
        self.assertIn('data-release-note="challenge"', (ROOT / "challenge.html").read_text(encoding="utf-8-sig"))
        privacy = (ROOT / "privacy.html").read_text(encoding="utf-8-sig")
        for word in ("IndexedDB", "PC1", "Googleフォーム", "JSON"):
            self.assertIn(word, privacy)
    
    def test_full_provisional_build_with_750_fixture_songs(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / "source"
            root.mkdir()
            for name in release.WEB_FILES:
                if name == "site-config.js":
                    (root / name).write_text('window.BingoConfig = {\n eligibility: "provisional",\n contactUrl: "",\n};', encoding="utf-8")
                else:
                    shutil.copyfile(ROOT / name, root / name)
            (root / "data").mkdir()
            (root / "jackets").mkdir()
            rows = [row(i, eligible=False if i <= 7 else None) for i in range(1, 751)]
            for song in rows[:7]:
                song["cheerfulExclusionReason"] = "検証用"
            raw = u.json_bytes(rows)
            (root / "data/musics.json").write_bytes(raw)
            (root / "data/metadata.json").write_bytes(u.json_bytes(
                {"updatedAt": NOW.isoformat(), "musicCount": len(rows), "sha256": u.hashlib.sha256(raw).hexdigest()}))
            image = png()
            for song in rows:
                (root / "jackets" / (song["jacket"] + ".png")).write_bytes(image)
            (root / "private.txt").write_text("not public", encoding="utf-8")
            out = Path(temp) / "site"
            release.build(root, out, mode="provisional", now=NOW)
            actual = {x.relative_to(out).as_posix() for x in out.rglob("*") if x.is_file()}
            self.assertEqual(actual, set(release.WEB_FILES) | {"data/musics.json", "data/metadata.json", ".nojekyll"} |
                             {"jackets/" + song["jacket"] + ".png" for song in rows})
            self.assertEqual((out / "data/musics.json").read_bytes(), raw)

    def test_private_tests_not_allowlisted(self):
        self.assertTrue(all(not x.startswith(("tests/",".github/","backups/")) for x in release.WEB_FILES))
        self.assertEqual(len(set(release.WEB_FILES)),len(release.WEB_FILES))

if __name__ == "__main__":
    unittest.main()
