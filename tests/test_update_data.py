import copy
import json
import struct
import tempfile
import unittest
import zlib
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

import update_data as u
from set_music_status import set_status

NOW = datetime(2026, 12, 17, 12, 0, tzinfo=u.JST)

def raw(mid, title=None, dt=NOW, **kw):
    return dict(id=mid,title=title or f"架空曲{mid}",pronunciation=f"かくうきょく{mid}",
                seq=1100101,lyricist="架空",composer="架空",arranger="",
                isNewlyWrittenMusic=False,publishedAt=int(dt.timestamp()*1000),
                releasedAt=None,assetbundleName=f"jacket_s_{mid:03}", **kw)

def row(mid, *, eligible=None, available=True):
    return dict(id=mid,title=f"架空曲{mid}",reading=f"かくうきょく{mid}",unit="バーチャル・シンガー",
                lyricist="架空",composer="架空",arranger="",isOriginal=False,
                publishedDate=NOW.date().isoformat(),sourcePublishedDate=NOW.date().isoformat(),
                releasedDate=None,jacket=f"jacket_s_{mid:03}",isAvailable=available,
                isCheerfulEligible=eligible,cheerfulExclusionReason=None)

def chunk(kind, data):
    return struct.pack(">I",len(data))+kind+data+struct.pack(">I",zlib.crc32(kind+data)&0xffffffff)

def png():
    return u.PNG_SIG+chunk(b"IHDR",struct.pack(">IIBBBBB",1,1,8,2,0,0,0))+chunk(b"IDAT",zlib.compress(b"\0\xff\xff\xff"))+chunk(b"IEND",b"")

class UpdateTest(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name)
        (self.root/"data").mkdir()
        (self.root/"jackets").mkdir()
        self.music=self.root/"data"/"musics.json"
        self.meta=self.root/"data"/"metadata.json"
        self.source=self.root/"source.json"
        self.old=[row(1,eligible=True),row(2,eligible=False)]
        self.old[1]["cheerfulExclusionReason"]="テスト理由"
        self.music.write_bytes(u.json_bytes(self.old))
        self.meta.write_bytes(u.json_bytes({"updatedAt":"2026-12-16T10:00:00+09:00"}))
        for m in self.old:
            self.image(m["id"])
        self.before=self.music.read_bytes()
        self.before_meta=self.meta.read_bytes()
    def image(self,mid):
        (self.root/"jackets"/f"jacket_s_{mid:03}.png").write_bytes(png())
    def set_source(self,rows):
        self.source.write_bytes(u.json_bytes(rows))
    def update(self,mode="apply",**kw):
        return u.run_update(self.root,mode,source_file=self.source,now=NOW,**kw)
    def unchanged(self):
        self.assertEqual(self.music.read_bytes(),self.before)
        self.assertEqual(self.meta.read_bytes(),self.before_meta)

    def test_01_existing_check(self):
        u.run_update(self.root,"check",now=NOW)
        self.unchanged()

    def test_02_new_song_and_metadata(self):
        self.set_source([raw(1),raw(2),raw(3)])
        self.image(3)
        self.assertTrue(self.update())
        rows=json.loads(self.music.read_text())
        self.assertEqual(len(rows),3)
        self.assertIsNone(rows[-1]["isCheerfulEligible"])
        meta=json.loads(self.meta.read_text())
        self.assertEqual(meta["musicCount"],3)
        self.assertEqual(meta["sha256"],u.hashlib.sha256(self.music.read_bytes()).hexdigest())

    def test_03_existing_flags_preserved(self):
        rows,_=u.build_candidate(self.old,[raw(1,title="更新タイトル"),raw(2)],NOW)
        self.assertEqual(rows[0]["title"],"更新タイトル")
        self.assertIs(rows[0]["isCheerfulEligible"],True)
        self.assertIs(rows[1]["isCheerfulEligible"],False)
        self.assertEqual(rows[1]["cheerfulExclusionReason"],"テスト理由")

    def test_04_future_and_removed_ids_excluded(self):
        rows,future=u.build_candidate(self.old,[raw(1),raw(2),raw(241),raw(290),raw(3,dt=NOW+u.timedelta(days=1))],NOW)
        self.assertEqual([m["id"] for m in rows],[1,2])
        self.assertEqual(future,1)

    def test_05_preview_no_writes(self):
        self.set_source([raw(1),raw(2),raw(3)])
        self.update("preview")
        self.unchanged()
        self.assertFalse((self.root/"backups").exists())

    def test_06_missing_existing_blocks(self):
        self.set_source([raw(1)])
        with self.assertRaises(u.UpdateError): self.update()
        self.unchanged()

    def test_07_inactive_record_retained(self):
        self.old[1]["isAvailable"]=False
        rows,_=u.build_candidate(self.old,[raw(1)],NOW)
        self.assertEqual(rows[1],self.old[1])

    def test_08_duplicate_ids_block(self):
        self.set_source([raw(1),raw(1),raw(2)])
        with self.assertRaises(u.UpdateError): self.update()
        self.unchanged()

    def test_09_bad_json_block(self):
        self.source.write_text("not JSON")
        with self.assertRaises(u.UpdateError): self.update()
        self.unchanged()

    def test_10_missing_image_without_permission_blocks(self):
        self.set_source([raw(1),raw(2),raw(3)])
        with self.assertRaises(u.UpdateError): self.update()
        self.unchanged()
        self.assertFalse((self.root/"jackets"/"jacket_s_003.png").exists())

    def test_11_download_success(self):
        self.set_source([raw(1),raw(2),raw(3)])
        with patch.object(u,"fetch_bytes",return_value=png()),patch.object(u.time,"sleep"):
            self.update(jacket_template="https://example.test/{jacket}.png")
        self.assertEqual((self.root/"jackets"/"jacket_s_003.png").read_bytes(),png())

    def test_12_partial_download_failure_no_changes(self):
        self.set_source([raw(1),raw(2),raw(3),raw(4)])
        with patch.object(u,"fetch_bytes",side_effect=[png(),u.UpdateError("HTTP 403")]),patch.object(u.time,"sleep"):
            with self.assertRaises(u.UpdateError): self.update(jacket_template="https://example.test/{jacket}.png")
        self.unchanged()
        self.assertEqual(len(list((self.root/"jackets").glob("*.png"))),2)

    def test_13_corrupt_png_rejected(self):
        self.set_source([raw(1),raw(2),raw(3)])
        (self.root/"jackets"/"jacket_s_003.png").write_bytes(png()[:-1])
        with self.assertRaises(u.UpdateError): self.update()
        self.unchanged()

    def test_14_unchanged_no_commit(self):
        self.set_source([raw(1),raw(2)])
        self.assertFalse(self.update())
        self.unchanged()

    def test_15_backup_created(self):
        self.set_source([raw(1,title="変更"),raw(2)])
        self.update()
        b=next((self.root/"backups").iterdir())
        self.assertEqual((b/"musics.json").read_bytes(),self.before)
        self.assertEqual((b/"metadata.json").read_bytes(),self.before_meta)

    def test_16_metadata_write_failure_rolls_back(self):
        self.set_source([raw(1),raw(2),raw(3)])
        real=u.atomic_write
        def error(path,data):
            if path == self.meta: raise OSError("simulated disk failure")
            real(path,data)
        with patch.object(u,"fetch_bytes",return_value=png()),patch.object(u.time,"sleep"),patch.object(u,"atomic_write",side_effect=error):
            with self.assertRaises(OSError): self.update(jacket_template="https://example.test/{jacket}.png")
        self.unchanged()
        self.assertFalse((self.root/"jackets"/"jacket_s_003.png").exists())

    def test_17_lock_prevents_parallel_update(self):
        self.set_source([raw(1),raw(2)])
        (self.root/"data"/".update.lock").write_text("another process")
        with self.assertRaises(u.UpdateError): self.update()
        self.unchanged()

    def test_18_manual_status_preview_and_apply(self):
        set_status(self.root,1,eligible="no",reason="架空確認",now=NOW)
        self.unchanged()
        set_status(self.root,1,eligible="no",reason="架空確認",apply=True,now=NOW)
        m=json.loads(self.music.read_text())[0]
        self.assertIs(m["isCheerfulEligible"],False)
        self.assertEqual(m["cheerfulExclusionReason"],"架空確認")

    def test_19_bad_jacket_path(self):
        r=raw(3);r["assetbundleName"]="../outside"
        self.set_source([raw(1),raw(2),r])
        with self.assertRaises(u.UpdateError): self.update()
        self.unchanged()

    def test_20_invalid_download_rejected(self):
        self.set_source([raw(1),raw(2),raw(3)])
        with patch.object(u,"fetch_bytes",return_value=b"html error"):
            with self.assertRaises(u.UpdateError): self.update(jacket_template="https://example.test/{jacket}.png")
        self.unchanged()

    def test_21_source_date_clamped(self):
        olddate=datetime(2019,6,10,tzinfo=u.JST)
        rows,_=u.build_candidate(self.old,[raw(1,dt=olddate),raw(2)],NOW)
        self.assertEqual(rows[0]["sourcePublishedDate"],"2019-06-10")
        self.assertEqual(rows[0]["publishedDate"],"2020-09-30")

    def test_22_availability_is_not_overwritten(self):
        self.old[0]["isAvailable"]=False
        rows,_=u.build_candidate(self.old,[raw(1),raw(2)],NOW)
        self.assertIs(rows[0]["isAvailable"],False)

    def test_23_new_missing_images_are_placeholders_without_network(self):
        self.set_source([raw(i) for i in range(1,6)])
        with patch.object(u,"fetch_bytes",side_effect=AssertionError("Must not contact image server")):
            self.assertTrue(self.update(placeholder_missing=True,jacket_template="https://example.test/{jacket}.png"))
        self.assertEqual((self.root/"jackets/jacket_s_001.png").read_bytes(),png())
        rows=json.loads(self.music.read_text(encoding="utf-8"))
        meta=json.loads(self.meta.read_text(encoding="utf-8"))
        self.assertEqual(len(rows),5)
        self.assertEqual(meta["placeholderJackets"],[f"jacket_s_{i:03}.png" for i in range(3,6)])
        self.assertEqual(meta["sha256"],u.hashlib.sha256(self.music.read_bytes()).hexdigest())
        self.assertIs(rows[1]["isCheerfulEligible"],False)
        self.assertEqual(rows[1]["cheerfulExclusionReason"],"テスト理由")
        for i in range(3,6):
            self.assertIsNone(rows[i-1]["isCheerfulEligible"])
            self.assertEqual((self.root/"jackets"/f"jacket_s_{i:03}.png").read_bytes(),u.placeholder_bytes())
        u.run_update(self.root,"check",now=NOW)
        before=(self.music.read_bytes(),self.meta.read_bytes())
        with patch.object(u,"fetch_bytes",side_effect=AssertionError("No network")):
            self.assertFalse(self.update(placeholder_missing=True))
        self.assertEqual(before,(self.music.read_bytes(),self.meta.read_bytes()))

    def test_24_offline_real_image_replacement(self):
        self.set_source([raw(1),raw(2),raw(3)])
        self.update(placeholder_missing=True)
        before=self.music.read_bytes()
        self.image(3)
        with self.assertRaises(u.UpdateError):
            u.run_update(self.root,"check",now=NOW)
        with patch.object(u,"fetch_bytes",side_effect=AssertionError("No network")):
            self.assertTrue(u.run_update(self.root,"refresh-jackets",now=NOW+u.timedelta(seconds=1)))
            self.assertFalse(u.run_update(self.root,"refresh-jackets",now=NOW+u.timedelta(seconds=2)))
        self.assertEqual(self.music.read_bytes(),before)
        self.assertEqual(json.loads(self.meta.read_text(encoding="utf-8"))["placeholderJackets"],[])
        u.run_update(self.root,"check",now=NOW)
        self.assertFalse(self.update(placeholder_missing=True))
        self.assertEqual((self.root/"jackets/jacket_s_003.png").read_bytes(),png())

    def test_25_missing_old_image_blocks_placeholder_mode(self):
        self.set_source([raw(1),raw(2),raw(3)])
        (self.root/"jackets/jacket_s_001.png").unlink()
        with self.assertRaises(u.UpdateError): self.update(placeholder_missing=True)
        self.unchanged()
        self.assertFalse((self.root/"jackets/jacket_s_003.png").exists())

    def test_26_corrupt_old_image_blocks_placeholder_mode(self):
        self.set_source([raw(1),raw(2),raw(3)])
        (self.root/"jackets/jacket_s_001.png").write_bytes(b"bad")
        with self.assertRaises(u.UpdateError): self.update(placeholder_missing=True)
        self.unchanged()

    def test_27_undeclared_placeholder_rejected(self):
        self.set_source([raw(1),raw(2),raw(3)])
        (self.root/"jackets/jacket_s_001.png").write_bytes(u.placeholder_bytes())
        with self.assertRaises(u.UpdateError): self.update(placeholder_missing=True)
        with self.assertRaises(u.UpdateError): u.run_update(self.root,"refresh-jackets",now=NOW)
        self.unchanged()

    def test_28_placeholder_transaction_rolls_back(self):
        self.set_source([raw(i) for i in range(1,6)])
        real=u.atomic_write
        def error(path,data):
            if path == self.meta: raise OSError("simulated failure")
            real(path,data)
        with patch.object(u,"atomic_write",side_effect=error):
            with self.assertRaises(OSError): self.update(placeholder_missing=True)
        self.unchanged()
        self.assertEqual(len(list((self.root/"jackets").glob("*.png"))),2)

    def test_29_preview_never_generates_images(self):
        self.set_source([raw(1),raw(2),raw(3)])
        with patch.object(u,"fetch_bytes",side_effect=AssertionError("No network")):
            self.assertFalse(self.update("preview",placeholder_missing=True))
        self.unchanged()
        self.assertFalse((self.root/"jackets/jacket_s_003.png").exists())

if __name__ == "__main__":
    unittest.main()
