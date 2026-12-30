"""Offline wiring checks for the selection feature."""
import re
import unittest
from pathlib import Path
from html.parser import HTMLParser
import prepare_release as release

ROOT = Path(__file__).resolve().parents[1]

class Page(HTMLParser):
    def __init__(self, name):
        super().__init__()
        self.ids = set()
        self.scripts = []
        self.feed((ROOT / name).read_text(encoding="utf-8-sig"))
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.add(attrs["id"])
        if tag == "script":
            self.scripts.append(attrs.get("src"))

def source(name):
    return (ROOT / name).read_text(encoding="utf-8-sig")

class SelectionReleaseTests(unittest.TestCase):
    def test_page_id_wiring(self):
        for page, script in [("index.html", "selection-home.js"), ("selection.html", "selection-manager.js"), ("selection-edit.html", "selection-edit.js"), ("selection-result.html", "selection-result.js"), ("selection-compare.html", "selection-compare.js"), ("selection-export.html", "selection-export.js"), ("selection-share.html", "selection-share.js"), ("selection-backup.html", "selection-backup.js")]:
            required = set(re.findall(r'\$\("([a-zA-Z0-9_-]+)"\)', source(script)))
            self.assertTrue(required <= Page(page).ids, (page, required - Page(page).ids))

    def test_script_order_and_release_files(self):
        for page, last in [("index.html", "selection-home.js"), ("selection.html", "selection-manager.js"), ("selection-edit.html", "selection-edit.js"), ("selection-result.html", "selection-result.js"), ("selection-compare.html", "selection-compare.js"), ("selection-export.html", "selection-export.js"), ("selection-share.html", "selection-share.js"), ("selection-backup.html", "selection-backup.js")]:
            scripts = Page(page).scripts
            chain = ["music.js", "challenge-state.js", "selection-state.js", "selection-storage.js", last]
            self.assertEqual(sorted(chain, key=scripts.index), chain)
            self.assertTrue(set(chain) <= set(release.WEB_FILES))
            if page != "index.html":
                self.assertLess(scripts.index("selection-catalog.js"), scripts.index(last))
                self.assertLess(scripts.index("selection-core.js"), scripts.index(last))
            if page in ("selection-result.html", "selection-compare.html"):
                self.assertLess(scripts.index("selection-result-ui.js"), scripts.index(last))
                self.assertIn(page, release.WEB_FILES)
                self.assertIn("selection-result-ui.js", release.WEB_FILES)
        self.assertIn("selection.css", release.WEB_FILES)

    def test_transfer_dependencies_and_assets(self):
        for page, last in [("selection-export.html", "selection-export.js"), ("selection-share.html", "selection-share.js"), ("selection-backup.html", "selection-backup.js")]:
            scripts = Page(page).scripts
            chain = ["selection-state.js", "selection-image.js", "selection-transfer.js", "selection-storage.js", "selection-core.js", "selection-result-ui.js", "challenge-export-ui.js", last]
            self.assertEqual(sorted(chain, key=scripts.index), chain)
            self.assertTrue(set([page, *chain, "selection-export.css"]) <= set(release.WEB_FILES))
            if page == "selection-export.html":
                self.assertLess(scripts.index("selection-render.js"), scripts.index(last))
                self.assertIn("selection-render.js", release.WEB_FILES)

    def test_home_routes_selection_and_existing_types(self):
        js = source("index.js")
        for marker in ['code.startsWith("PS1.")', 'code.startsWith("PC1.")', "BingoShare.decode(input)"]:
            self.assertIn(marker, js)
        self.assertIn('location.href="selection-share.html#"+code', js)
        self.assertIn('sessionStorage.setItem("prosekaSelectionIncomingV1",code)', js)
        self.assertIn('sessionStorage.removeItem("prosekaSelectionIncomingV1")', source("selection-share.js"))
        self.assertIn('location.href="challenge-share.html#"+code', js)


    def test_database_isolation(self):
        self.assertIn('DB_NAME="prosekaSelectionV1"', source("selection-storage.js"))
        for f in ["storage.js", "challenge-storage.js"]:
            self.assertNotIn("prosekaSelectionV1", source(f))
        self.assertNotIn("localStorage.clear", source("selection-storage.js"))

    def test_feature_branch_is_tested_and_release_gated(self):
        workflow = source(".github/workflows/bingo-ci.yml")
        self.assertIn("branches: [main, feature/music-selection, fix/selection-usability, fix/selection-flow, fix/catalog-placeholder]", workflow)
        self.assertIn("python update_data.py --apply --placeholder-missing", workflow)
        self.assertNotIn("JACKET_URL_TEMPLATE", workflow)
        self.assertIn("node tests/selection-smoke.cjs", workflow)
        self.assertIn("node tests/selection-storage-smoke.cjs", workflow)
        self.assertIn("node tests/selection-action-smoke.cjs", workflow)
        self.assertIn("node tests/selection-round-smoke.cjs", workflow)
        self.assertIn("node tests/selection-result-smoke.cjs", workflow)
        self.assertIn("node tests/selection-transfer-smoke.cjs", workflow)
        for job in ["update", "build", "deploy"]:
            section = workflow.split("\n  " + job + ":\n", 1)[1]
            section = re.split(r"\n  \w+:\n", section)[0]
            self.assertIn("github.ref == format('refs/heads/{0}', github.event.repository.default_branch)", section)

if __name__ == "__main__":
    unittest.main()
