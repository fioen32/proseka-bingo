"""Offline page wiring and release checks for Phase 10-6."""
import re
import unittest
from pathlib import Path
from html.parser import HTMLParser
import prepare_release as release

ROOT = Path(__file__).resolve().parents[1]

def source(name):
    return (ROOT / name).read_text(encoding="utf-8-sig")

class Page(HTMLParser):
    def __init__(self, name):
        super().__init__()
        self.ids = []
        self.scripts = []
        self.feed(source(name))
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get("id"):
            self.ids.append(attrs["id"])
        if tag == "script":
            self.scripts.append(attrs.get("src"))

class SelectionLinkReleaseTests(unittest.TestCase):
    def test_new_and_existing_page_ids(self):
        for page, js in [("create.html","create.js"),("selection.html","selection-manager.js"),("challenge-play.html","challenge-play.js"),("play.html","play.js"),("selection-result.html","selection-result.js"),("selection-share.html","selection-share.js")]:
            p = Page(page)
            self.assertEqual(len(p.ids),len(set(p.ids)),page)
            needed = set(re.findall(r'\$\("([\w-]+)"\)',source(js)))
            self.assertTrue(needed <= set(p.ids),(page,needed-set(p.ids)))

    def test_link_scripts_and_dependencies(self):
        for page,js in [("create.html","create.js"),("selection.html","selection-manager.js"),("challenge-play.html","challenge-play.js"),("selection-result.html","selection-result.js"),("selection-share.html","selection-share.js")]:
            p = Page(page)
            chain = ["music.js","challenge-state.js","selection-state.js","selection-storage.js","selection-link.js",js]
            self.assertEqual(sorted(chain,key=p.scripts.index),chain)
            self.assertTrue(set(p.scripts) <= set(release.WEB_FILES),(page,set(p.scripts)-set(release.WEB_FILES)))

    def test_existing_share_formats_preserved_and_workflow_tested(self):
        self.assertIn("node tests/selection-link-smoke.cjs",source(".github/workflows/bingo-ci.yml"))
        for f in ["share.js","challenge-transfer.js","selection-transfer.js"]:
            self.assertIn({"share.js":"PB1","challenge-transfer.js":"PC1","selection-transfer.js":"PS1"}[f],source(f))

if __name__ == "__main__":
    unittest.main()
