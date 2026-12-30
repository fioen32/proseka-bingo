import json
import tempfile
import unittest
from pathlib import Path
import prepare_release as p
import update_data as u
from test_update_data import NOW, row, png

class ReleaseTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        for name in p.WEB_FILES:
            (self.root / name).write_text("", encoding="utf-8")
        (self.root / "site-config.js").write_text('window.BingoConfig = {\n    eligibility: "confirmed",\n};', encoding="utf-8")
        (self.root / "data").mkdir()
        (self.root / "jackets").mkdir()
        self.rows = [row(i, eligible=True) for i in range(1, 26)]
        for m in self.rows:
            (self.root / "jackets" / (m["jacket"] + ".png")).write_bytes(png())
        self.write_data()
        self.out = self.root / "_site"
    def write_data(self):
        raw = u.json_bytes(self.rows)
        (self.root / "data/musics.json").write_bytes(raw)
        (self.root / "data/metadata.json").write_bytes(u.json_bytes(
            {"updatedAt": NOW.isoformat(), "musicCount": len(self.rows),
             "sha256": u.hashlib.sha256(raw).hexdigest()}))
    def validate(self):
        return p.manifest(self.root, now=NOW)
    def test_build_allowlist(self):
        (self.root / "private.txt").write_text("DO NOT COPY")
        (self.root / "data/candidate.json").write_text("DO NOT COPY")
        (self.root / "jackets/unused.png").write_bytes(png())
        p.build(self.root, self.out, now=NOW)
        self.assertEqual(
            {x.relative_to(self.out).as_posix() for x in self.out.rglob("*") if x.is_file()},
            set(self.validate()) | {".nojekyll"})
    def test_development_mode_blocked(self):
        (self.root / "site-config.js").write_text('eligibility: "development"')
        with self.assertRaises(u.UpdateError):
            self.validate()
    def test_insufficient_confirmed_blocked(self):
        self.rows[0]["isCheerfulEligible"] = None
        self.write_data()
        with self.assertRaises(u.UpdateError):
            self.validate()
    def test_unavailable_not_counted(self):
        self.rows[0]["isAvailable"] = False
        self.write_data()
        with self.assertRaises(u.UpdateError):
            self.validate()
    def test_missing_image_blocked(self):
        (self.root / "jackets/jacket_s_001.png").unlink()
        with self.assertRaises(u.UpdateError):
            self.validate()
    def test_checksum_mismatch_blocked(self):
        meta = self.root / "data/metadata.json"
        meta.write_bytes(u.json_bytes({"updatedAt": NOW.isoformat(), "sha256": "bad"}))
        with self.assertRaises(u.UpdateError):
            self.validate()
    def test_existing_output_not_overwritten(self):
        self.out.mkdir()
        with self.assertRaises(FileExistsError):
            p.build(self.root, self.out, now=NOW)
        self.assertTrue(self.out.is_dir())

    def test_provisional_allows_unknown_not_excluded(self):
        (self.root / "site-config.js").write_text('window.BingoConfig = {\n    eligibility: "provisional",\n};')
        self.rows[0]["isCheerfulEligible"] = None
        self.write_data()
        p.manifest(self.root, mode="provisional", now=NOW)
        with self.assertRaises(u.UpdateError):
            p.manifest(self.root, mode="confirmed", now=NOW)
        self.rows[0]["isCheerfulEligible"] = False
        self.write_data()
        with self.assertRaises(u.UpdateError):
            p.manifest(self.root, mode="provisional", now=NOW)
    def test_development_never_allowed(self):
        (self.root / "site-config.js").write_text('eligibility: "development"')
        for mode in ("development", "provisional", "confirmed"):
            with self.assertRaises(u.UpdateError):
                p.manifest(self.root, mode=mode, now=NOW)

    def test_declared_placeholder_allowed_but_mismatch_blocked(self):
        image=self.root/"jackets/jacket_s_001.png"
        image.write_bytes(u.placeholder_bytes())
        with self.assertRaises(u.UpdateError):
            self.validate()
        meta=self.root/"data/metadata.json"
        value=json.loads(meta.read_text(encoding="utf-8"))
        value["placeholderJackets"]=[image.name]
        meta.write_bytes(u.json_bytes(value))
        p.build(self.root,self.out,now=NOW)
        self.assertEqual((self.out/"jackets"/image.name).read_bytes(),u.placeholder_bytes())
        image.write_bytes(png())
        with self.assertRaises(u.UpdateError):
            self.validate()
        image.unlink()
        with self.assertRaises(u.UpdateError):
            self.validate()

if __name__ == "__main__":
    unittest.main()
