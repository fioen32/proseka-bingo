"""Offline wiring checks for the three-mode home and common navigation."""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit
import re
import unittest
import prepare_release as release

ROOT = Path(__file__).resolve().parents[1]

def source(name):
    return (ROOT / name).read_text(encoding="utf-8-sig")

class Page(HTMLParser):
    def __init__(self, file):
        super().__init__()
        self.ids, self.scripts, self.styles, self.links = [], [], [], []
        self.feed(source(file))
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if a.get("id"):
            self.ids.append(a["id"])
        if tag == "script" and a.get("src"):
            self.scripts.append(a["src"])
        if tag == "link" and a.get("rel") == "stylesheet":
            self.styles.append(a["href"])
        if tag == "a" and a.get("href"):
            self.links.append(a["href"])

class HomeUITests(unittest.TestCase):
    def test_home_ids_and_script_chain(self):
        p = Page("index.html")
        self.assertEqual(len(p.ids), len(set(p.ids)))
        for js in ("index.js", "challenge-home.js", "selection-home.js"):
            needed = set(re.findall(r'\$\("([\w-]+)"\)', source(js)))
            self.assertTrue(needed <= set(p.ids), (js, needed-set(p.ids)))
        for chain in (["common.js", "index.js"], ["storage.js", "session.js", "share.js", "index.js"],
                      ["challenge-state.js", "challenge-storage.js", "challenge-home.js"],
                      ["selection-state.js", "selection-storage.js", "selection-home.js"]):
            self.assertEqual(sorted(chain, key=p.scripts.index), chain)
    def test_three_create_and_management_links(self):
        p = Page("index.html")
        for name in ("music-bingo", "all-song-challenge", "music-selection"):
            self.assertIn(name, p.ids)
        for href in ("create.html?new=1", "history.html", "challenge.html?new=1", "challenge.html",
                     "selection.html?new=1", "selection.html"):
            self.assertIn(href, p.links)
        for href in p.links:
            self.assertIn(urlsplit(href).path, release.WEB_FILES)
        self.assertTrue(set(p.scripts+p.styles) <= set(release.WEB_FILES))
    def test_every_page_includes_common_theme_and_navigation(self):
        for name in release.WEB_FILES:
            if name.endswith(".html"):
                p = Page(name)
                self.assertIn("common.js", p.scripts, name)
                self.assertIn("common.css", p.styles, name)
    def test_optional_names_and_simplified_home(self):
        for file, field in (("create.html","card-name"),("challenge.html","challenge-name"),("selection.html","selection-name")):
            tag=re.search(r'<input[^>]+id="'+field+r'"[^>]*>', source(file)).group()
            self.assertNotIn("required",tag)
            self.assertIn("空欄なら",tag)
        p=Page("index.html")
        self.assertIn("pool-count",p.ids)
        self.assertNotIn("music-count",p.ids)
        self.assertNotIn("関連サイト",source("index.html"))
        self.assertIn("updated",p.ids)
        self.assertIn('data-release-note="announcement"',source("index.html"))
    def test_pair_dialog_wiring(self):
        p=Page("selection-edit.html")
        for key in ("final-pair","pair-dialog","pair-grid","pair-undo","pair-apply","pair-close","pair-discard"):
            self.assertIn(key,p.ids)
        needed=set(re.findall(r'\$\("([\w-]+)"\)',source("selection-edit.js")))
        self.assertTrue(needed<=set(p.ids),needed-set(p.ids))
        self.assertIn("node tests/selection-pair-smoke.cjs",source(".github/workflows/bingo-ci.yml"))
    def test_dock_offsets_and_motion_setting(self):
        for name in ("common.css", "challenge.css", "selection.css", "play.css"):
            self.assertIn("--site-nav-offset", source(name), name)
        self.assertRegex(source("common.css"), r"prefers-reduced-motion\s*:\s*reduce")
    def test_share_receipt_and_release_notes(self):
        for key, receiver in (("prosekaChallengeIncomingV1", "challenge-share.js"),
                              ("prosekaSelectionIncomingV1", "selection-share.js")):
            self.assertIn('setItem("'+key+'"', source("index.js"))
            self.assertIn('getItem("'+key+'"', source(receiver))
            self.assertIn('removeItem("'+key+'"', source(receiver))
        self.assertIn("v1.1.2：推し曲の絞り込み改善", source("index.html"))
        self.assertIn("v1.0.0 全曲チャレンジ追加", source("updates.html"))
        self.assertIn("node tests/home-ui-smoke.cjs", source(".github/workflows/bingo-ci.yml"))

if __name__ == "__main__":
    unittest.main()
