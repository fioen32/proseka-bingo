"""Release-wide static wiring and real allowlisted build using synthetic resources only."""
from html.parser import HTMLParser
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit, unquote
import shutil
import unittest
import prepare_release as release
import update_data as u
from test_update_data import NOW, row, png

ROOT=Path(__file__).resolve().parents[1]
def text(name):
    return (ROOT/name).read_text(encoding="utf-8-sig")

class Page(HTMLParser):
    def __init__(self, name):
        super().__init__()
        self.ids=[]
        self.resources=[]
        self.feed(text(name))
    def handle_starttag(self, tag, attrs):
        a=dict(attrs)
        if a.get("id"): self.ids.append(a["id"])
        for attr in ("href","src"):
            if tag in ("a","script","link","img") and a.get(attr):
                self.resources.append(a[attr])

class FinalReleaseTests(unittest.TestCase):
    def test_all_local_pages_and_resources_exist_in_release(self):
        pages={name:Page(name) for name in release.WEB_FILES if name.endswith(".html")}
        for name,page in pages.items():
            self.assertEqual(len(page.ids),len(set(page.ids)),name)
            for resource in page.resources:
                url=urlsplit(resource)
                if url.scheme or url.netloc: continue
                linked=unquote(url.path).removeprefix("./") or name
                self.assertIn(linked,release.WEB_FILES,(name,resource))
                self.assertTrue((ROOT/linked).is_file(),(name,resource))
                if url.fragment and linked in pages:
                    self.assertIn(unquote(url.fragment),pages[linked].ids,(name,resource))

    def test_release_notes_and_support_content(self):
        self.assertIn("v1.1.3",text("index.html"))
        self.assertIn("v1.1.0",text("updates.html"))
        self.assertNotIn("現在は開発中",text("selection.html"))
        for name in ["guide.html","faq.html","about.html","privacy.html","updates.html"]:
            self.assertIn("推し曲セレクション",text(name),name)
        for marker in ["keyboard-guide","Ctrl+Z","1〜9","selection-backup.html","challenge-backup.html","history.html"]:
            self.assertIn(marker,text("guide.html"))
        for marker in ["Googleフォーム","90日","IndexedDB","PS1","暗号化","sessionStorage"]:
            self.assertIn(marker,text("privacy.html"))
        self.assertIn("各権利者に帰属",text("about.html"))
        self.assertIn("許諾を意味しません",text("about.html"))
        self.assertIn('data-config-link="contactUrl"',text("contact.html"))
        self.assertIn('data-release-note="faq"',text("faq.html"))

    def test_full_release_build_with_760_synthetic_tracks(self):
        with TemporaryDirectory() as tmp:
            base=Path(tmp)/"input";base.mkdir()
            for name in release.WEB_FILES:
                shutil.copyfile(ROOT/name,base/name)
            (base/"site-config.js").write_text('window.BingoConfig=Object.freeze({\n eligibility: "provisional",\n contactUrl:"",\n rankingUrl:""\n});',encoding="utf-8")
            (base/"data").mkdir();(base/"jackets").mkdir()
            songs=[row(i,eligible=None if i>7 else False) for i in range(1,761)]
            raw=u.json_bytes(songs)
            (base/"data/musics.json").write_bytes(raw)
            (base/"data/metadata.json").write_bytes(u.json_bytes({"updatedAt":NOW.isoformat(),"musicCount":760,"sha256":u.hashlib.sha256(raw).hexdigest(),"placeholderJackets":["jacket_s_758.png","jacket_s_759.png","jacket_s_760.png"]}))
            for song in songs:
                (base/"jackets"/(song["jacket"]+".png")).write_bytes(u.placeholder_bytes() if song["id"]>=758 else png())
            (base/"private.txt").write_text("do not include")
            (base/"data/candidate.json").write_text("do not include")
            out=Path(tmp)/"site"
            release.build(base,out,mode="provisional",now=NOW)
            expected=set(release.WEB_FILES)|{"data/musics.json","data/metadata.json",".nojekyll"}|{"jackets/"+r["jacket"]+".png" for r in songs}
            actual={f.relative_to(out).as_posix() for f in out.rglob("*") if f.is_file()}
            self.assertEqual(actual,expected)
            for name in release.WEB_FILES:
                self.assertEqual((base/name).read_bytes(),(out/name).read_bytes(),name)
            self.assertFalse((out/"tests").exists())
            for n in (758,759,760):
                self.assertEqual((out/"jackets"/f"jacket_s_{n:03}.png").read_bytes(),u.placeholder_bytes())

if __name__=="__main__":
    unittest.main()
