"""Safe Project Sekai bingo data update (Python standard library only)."""
from __future__ import annotations

import argparse
import binascii
import hashlib
import json
import os
import re
import shutil
import struct
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
JST = timezone(timedelta(hours=9))
LAUNCH = date(2020, 9, 30)
DEFAULT_SOURCE = "https://raw.githubusercontent.com/Sekai-World/sekai-master-db-diff/main/musics.json"
EXCLUDED_IDS = {241, 290}
UNITS = {1: "バーチャル・シンガー", 2: "Leo/need", 3: "MORE MORE JUMP！", 4: "Vivid BAD SQUAD", 5: "ワンダーランズ×ショウタイム", 6: "25時、ナイトコードで。"}
MANAGED = ("isAvailable", "isCheerfulEligible", "cheerfulExclusionReason")
NAME = re.compile(r"[A-Za-z0-9_-]{1,200}\Z")
PNG_SIG = b"\x89PNG\r\n\x1a\n"
MAX_IMAGE = 20 * 1024 * 1024
MAX_JSON = 32 * 1024 * 1024


class UpdateError(Exception):
    pass


def require(ok, message):
    if not ok:
        raise UpdateError(message)


def json_bytes(value):
    return (json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n").encode("utf-8")


def parse_json(data, label):
    try:
        return json.loads(data.decode("utf-8-sig"))
    except (ValueError, UnicodeError) as exc:
        raise UpdateError(f"{label}: JSON形式が不正です") from exc


def read_bytes(path, limit=MAX_JSON):
    with path.open("rb") as f:
        data = f.read(limit + 1)
    require(len(data) <= limit, f"ファイルが大きすぎます: {path.name}")
    return data


def index_rows(rows, label):
    require(isinstance(rows, list) and bool(rows), f"{label}: データが空または配列ではありません")
    result = {}
    for row in rows:
        require(isinstance(row, dict), f"{label}: 楽曲形式が不正です")
        mid = row.get("id")
        require(type(mid) is int and mid > 0, f"{label}: 不正なID")
        require(mid not in result, f"{label}: 重複ID {mid}")
        result[mid] = row
    return result


def check_date(v, label, *, optional=False):
    if optional and v is None:
        return None
    require(isinstance(v, str), f"{label}: 日付形式不正")
    try:
        d = date.fromisoformat(v)
    except ValueError as exc:
        raise UpdateError(f"{label}: 日付形式不正") from exc
    require(d.isoformat() == v, f"{label}: 日付形式不正")
    return d


def validate_rows(rows, today):
    indexed = index_rows(rows, "楽曲データ")
    for mid, m in indexed.items():
        label = f"ID {mid}"
        for k in ("title", "reading", "unit", "lyricist", "composer", "arranger", "isOriginal", "publishedDate", "sourcePublishedDate", "releasedDate", "jacket", *MANAGED):
            require(k in m, f"{label}: {k} がありません")
        for k in ("title", "reading"):
            require(isinstance(m[k], str) and bool(m[k].strip()), f"{label}: {k} が空または不正です")
        for k in ("lyricist", "composer", "arranger"):
            require(isinstance(m[k], str), f"{label}: {k} が不正です")
        require(m["unit"] in (*UNITS.values(), "その他"), f"{label}: ユニット不正")
        for k in ("isOriginal", "isAvailable"):
            require(type(m[k]) is bool, f"{label}: {k} が真偽値ではありません")
        require(m["isCheerfulEligible"] is None or type(m["isCheerfulEligible"]) is bool, f"{label}: 選曲情報不正")
        require(m["cheerfulExclusionReason"] is None or isinstance(m["cheerfulExclusionReason"], str), f"{label}: 選曲理由不正")
        d = check_date(m["publishedDate"], label)
        require(LAUNCH <= d <= today, f"{label}: 公開日が対象外")
        check_date(m["sourcePublishedDate"], label)
        check_date(m["releasedDate"], label, optional=True)
        require(isinstance(m["jacket"], str) and bool(NAME.fullmatch(m["jacket"])), f"{label}: 画像名不正")
    return indexed


def timestamp_date(ts, label, optional=False):
    if optional and (ts is None or ts == 0):
        return None
    require(type(ts) is int and ts > 0, f"{label}: 時刻不正")
    try:
        return datetime.fromtimestamp(ts / 1000, JST).date()
    except (ValueError, OverflowError, OSError) as exc:
        raise UpdateError(f"{label}: 時刻範囲不正") from exc


def build_candidate(old, raw, now):
    old_by = validate_rows(old, now.date())
    raw_by = index_rows(raw, "取得元")
    result = {}
    future = 0
    for mid, m in raw_by.items():
        if mid in EXCLUDED_IDS:
            continue
        ts = m.get("publishedAt")
        d = timestamp_date(ts, f"ID {mid} publishedAt")
        if ts > int(now.timestamp() * 1000):
            future += 1
            continue
        label = f"ID {mid}"
        require(type(m.get("isNewlyWrittenMusic")) is bool, f"{label}: 楽曲種類不正")
        for k in ("title", "pronunciation", "assetbundleName"):
            require(isinstance(m.get(k), str) and bool(m[k].strip()), f"{label}: {k} 不正")
        for k in ("lyricist", "composer", "arranger"):
            require(m.get(k) is None or isinstance(m[k], str), f"{label}: {k} 不正")
        prev = old_by.get(mid)
        seq = str(m.get("seq", ""))
        unit = UNITS.get(int(seq[1]), "その他") if len(seq) == 7 and seq.isascii() and seq.isdigit() else "その他"
        released = timestamp_date(m.get("releasedAt"), f"{label} releasedAt", optional=True)
        row = dict(prev or {})
        row.update(id=mid, title=m["title"], reading=m["pronunciation"], unit=unit,
                   lyricist=m.get("lyricist") or "", composer=m.get("composer") or "", arranger=m.get("arranger") or "",
                   isOriginal=m["isNewlyWrittenMusic"], publishedDate=max(LAUNCH, d).isoformat(),
                   sourcePublishedDate=d.isoformat(), releasedDate=released.isoformat() if released else None,
                   jacket=m["assetbundleName"])
        if prev is None:
            row.update(isAvailable=True, isCheerfulEligible=None, cheerfulExclusionReason=None)
        result[mid] = row
    require(bool(result), "取得元に公開済み対象曲がありません")
    missing = []
    for mid, prev in old_by.items():
        if mid not in result:
            if prev["isAvailable"]:
                missing.append(mid)
            else:
                result[mid] = prev  # 配信終了確認済みの記録は残す
    require(not missing, "既存の配信中楽曲が取得元から消失しました。自動変更せず要確認: " + ", ".join(map(str, missing)))
    candidate = sorted(result.values(), key=lambda m: m["id"])
    validate_rows(candidate, now.date())
    for mid, prev in old_by.items():
        require(all(type(result[mid][k]) is type(prev[k]) and result[mid][k] == prev[k] for k in MANAGED), f"ID {mid}: 管理情報の意図しない変更")
    return candidate, future


def validate_png(data, label):
    # Validate structure and CRC; this is not a full pixel decoder.
    require(data.startswith(PNG_SIG), f"{label}: PNG署名不正")
    pos = 8
    first = True
    idat = 0
    while pos + 12 <= len(data):
        length = struct.unpack_from(">I", data, pos)[0]
        end = pos + 12 + length
        require(end <= len(data), f"{label}: PNGが途中で切れています")
        kind = data[pos + 4:pos + 8]
        payload = data[pos + 8:pos + 8 + length]
        crc = struct.unpack_from(">I", data, end - 4)[0]
        require(binascii.crc32(kind + payload) & 0xffffffff == crc, f"{label}: PNG CRC不正")
        if first:
            require(kind == b"IHDR" and length == 13, f"{label}: IHDR不正")
            w, h = struct.unpack_from(">II", payload)
            require(0 < w <= 8192 and 0 < h <= 8192, f"{label}: 画像寸法不正")
            first = False
        elif kind == b"IHDR":
            raise UpdateError(f"{label}: IHDR重複")
        if kind == b"IDAT":
            idat += length
        if kind == b"IEND":
            require(length == 0 and idat > 0 and end == len(data), f"{label}: PNG終端不正")
            return
        pos = end
    raise UpdateError(f"{label}: PNG終端なし")


def placeholder_bytes():
    data = read_bytes(ROOT / "jacket-placeholder.png", MAX_IMAGE)
    require(hashlib.sha256(data).hexdigest() == "b56ec635dca36de9e90ddc93d875725edb76b67189d1d0e0f3d073695655d07f",
            "仮画像テンプレートが変更されています。元のファイルを復元してください")
    validate_png(data, "仮画像テンプレート")
    return data


def jacket_inventory(root, rows, staged=None):
    """Validate every referenced image; distinguish the exact bundled placeholder."""
    pending = {}
    placeholders = []
    seen = set()
    placeholder = placeholder_bytes()
    for m in rows:
        name = m["jacket"] + ".png"
        if name in seen:
            continue
        seen.add(name)
        path = root / "jackets" / name
        staged_path = staged / name if staged is not None else None
        if path.exists() or path.is_symlink():
            require(path.is_file() and not path.is_symlink(), f"{name}: 通常ファイルではありません")
            data = read_bytes(path, MAX_IMAGE)
        elif staged_path is not None and staged_path.is_file():
            require(not staged_path.is_symlink(), f"{name}: 通常ファイルではありません")
            data = read_bytes(staged_path, MAX_IMAGE)
        else:
            pending[name] = (m["id"], m["title"])
            continue
        validate_png(data, name)
        if data == placeholder:
            placeholders.append(name)
    return pending, sorted(placeholders)


def missing_images(root, rows, staged=None):
    return jacket_inventory(root, rows, staged)[0]


def declared_placeholders(meta):
    require(isinstance(meta, dict), "メタデータが不正です")
    names = meta.get("placeholderJackets", [])
    require(isinstance(names, list) and all(
        isinstance(n, str) and n.endswith(".png") and NAME.fullmatch(n[:-4])
        for n in names), "仮画像一覧が不正です")
    require(names == sorted(set(names)), "仮画像一覧に重複または順序不正があります")
    return names


def validate_jacket_metadata(meta, placeholders):
    require(declared_placeholders(meta) == placeholders,
            "仮画像一覧が一致しません。正式画像への差し替え後は --refresh-jackets を実行してください。")


def stage_placeholders(pending, staged):
    data = placeholder_bytes()
    for name in pending:
        (staged / name).write_bytes(data)
    print(f"仮画像を用意: {len(pending)}枚（画像取得先への通信なし）")


def https_url(url):
    p = urllib.parse.urlsplit(url)
    require(p.scheme == "https" and bool(p.hostname) and not p.username and not p.password and not p.fragment, "取得先は認証情報やフラグメントを含まないHTTPS URLにしてください")
    return url


class HTTPSRedirect(urllib.request.HTTPRedirectHandler):
    """Do not switch schemes or hosts silently."""
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        https_url(newurl)
        require(urllib.parse.urlsplit(req.full_url).netloc == urllib.parse.urlsplit(newurl).netloc,
                "別ホストへのリダイレクトを中止しました")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch_bytes(url, limit):
    https_url(url)
    req = urllib.request.Request(url, headers={"User-Agent": "ProsekaBingo/0.7.2"})
    try:
        with urllib.request.build_opener(HTTPSRedirect()).open(req, timeout=45) as response:
            data = response.read(limit + 1)
    except urllib.error.HTTPError as exc:
        if exc.code in (403, 429):
            raise UpdateError(f"HTTP {exc.code}: アクセス制限のため中止しました（再試行・回避しません）") from exc
        raise UpdateError(f"取得失敗: HTTP {exc.code}") from exc
    except (urllib.error.URLError, TimeoutError) as exc:
        raise UpdateError("通信失敗: 取得処理を中止しました") from exc
    require(len(data) <= limit, "取得データが大きすぎます")
    return data


def download_missing(pending, staged, template):
    require(template and "{jacket}" in template, "画像取得先が未設定です。許可された取得先に限り --jacket-url-template を指定してください。")
    require(not re.search(r"\{(?!jacket\})", template) and "}" not in template.replace("{jacket}", ""), "画像URLの置換は {jacket} のみです")
    for i, name in enumerate(pending, 1):
        url = template.replace("{jacket}", name[:-4])
        image = fetch_bytes(url, MAX_IMAGE)
        validate_png(image, name)
        (staged / name).write_bytes(image)
        print(f"画像取得 {i}/{len(pending)}: {name}")
        time.sleep(0.5)


@contextmanager
def update_lock(root):
    lock = root / "data" / ".update.lock"
    try:
        fd = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
    except FileExistsError as exc:
        raise UpdateError("更新ロックがあります。別の更新が終了するまで待ってください。") from exc
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(str(os.getpid()))
        yield
    finally:
        lock.unlink(missing_ok=True)


def atomic_write(path, data):
    fd, tmp = tempfile.mkstemp(prefix=f".{path.name}.", suffix=".tmp", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    finally:
        Path(tmp).unlink(missing_ok=True)


def backup_and_commit(root, old_bytes, old_metadata, candidate, staged, now, *, status_edit=False):
    path = root / "data" / "musics.json"
    meta = root / "data" / "metadata.json"
    require(path.read_bytes() == old_bytes and (meta.read_bytes() if meta.exists() else None) == old_metadata,
            "処理中に正式データが変更されました。更新を中止します")
    new_data = json_bytes(candidate)
    old_rows = parse_json(old_bytes, "既存データ")
    same = old_rows == candidate
    old_meta = parse_json(old_metadata, "既存メタデータ") if old_metadata is not None else {}
    require(isinstance(old_meta, dict), "既存メタデータが不正です")
    pending, placeholders = jacket_inventory(root, candidate, staged)
    require(not pending, "不足画像があるため更新を中止します")
    previous_placeholders = declared_placeholders(old_meta)
    # Do not churn the repository daily when nothing changes.
    if same and old_meta.get("updatedAt") and not list(staged.glob("*.png")) and previous_placeholders == placeholders:
        print("変更なし。正式データ・最終更新日時はそのままです。")
        return False
    new_meta = dict(old_meta)
    new_meta.update(updatedAt=now.isoformat(timespec="seconds"), musicCount=len(candidate),
                    availableCount=sum(m["isAvailable"] for m in candidate),
                    confirmedCount=sum(m["isAvailable"] and m["isCheerfulEligible"] is True for m in candidate),
                    unknownCount=sum(m["isAvailable"] and m["isCheerfulEligible"] is None for m in candidate),
                    placeholderJackets=placeholders,
                    sha256=hashlib.sha256(new_data if not same else old_bytes).hexdigest())
    backup = root / "backups" / now.strftime("update_%Y%m%d_%H%M%S_%f")
    backup.mkdir(parents=True, exist_ok=False)
    (backup / "musics.json").write_bytes(old_bytes)
    if old_metadata is not None:
        (backup / "metadata.json").write_bytes(old_metadata)
    (backup / "manifest.json").write_bytes(json_bytes({"metadataExisted": old_metadata is not None, "operation": "status" if status_edit else "update"}))
    installed = []
    music_written = False
    meta_written = False
    try:
        for p in sorted(staged.glob("*.png")):
            target = root / "jackets" / p.name
            require(not target.exists(), f"画像が処理中に追加されました: {p.name}")
            # Exclusive creation: never overwrite a pre-existing image.
            with target.open("xb") as f:
                installed.append(target)
                with p.open("rb") as src:
                    shutil.copyfileobj(src, f)
        if not same:
            atomic_write(path, new_data)
            music_written = True
        atomic_write(meta, json_bytes(new_meta))
        meta_written = True
    except BaseException as error:
        try:
            if meta_written:
                if old_metadata is None:
                    meta.unlink(missing_ok=True)
                else:
                    atomic_write(meta, old_metadata)
            if music_written:
                atomic_write(path, old_bytes)
            for p in installed:
                p.unlink(missing_ok=True)
        except OSError as rollback_error:
            raise UpdateError(f"復旧に失敗しました。バックアップを確認してください: {backup}") from rollback_error
        raise error
    print(f"バックアップ: {backup}")
    print(f"正式データ・最終更新日時を保存しました。仮画像: {len(placeholders)}枚")
    return True


def run_update(root, mode, *, source_file=None, source_url=DEFAULT_SOURCE, jacket_template="", placeholder_missing=False, now=None):
    now = now or datetime.now(JST)
    path = root / "data" / "musics.json"
    meta = root / "data" / "metadata.json"
    old_bytes = read_bytes(path)
    old = parse_json(old_bytes, "既存データ")
    validate_rows(old, now.date())
    if mode == "check":
        pending, placeholders = jacket_inventory(root, old)
        require(not pending, "正式データに不足画像があります: " + ", ".join(pending))
        old_meta = parse_json(read_bytes(meta), "既存メタデータ") if meta.exists() else {}
        validate_jacket_metadata(old_meta, placeholders)
        print(f"正式データ検証成功: {len(old)}曲 / ファイル不足0件 / 仮画像{len(placeholders)}枚")
        return False
    if mode == "refresh-jackets":
        # Offline reconciliation after a manually supplied real jacket replaces a placeholder.
        with update_lock(root):
            require(path.read_bytes() == old_bytes, "処理前に正式データが変更されました")
            old_metadata = read_bytes(meta)
            old_meta = parse_json(old_metadata, "既存メタデータ")
            previous = declared_placeholders(old_meta)
            if "musicCount" in old_meta:
                require(old_meta["musicCount"] == len(old), "楽曲数不一致")
            if "sha256" in old_meta:
                require(old_meta["sha256"] == hashlib.sha256(old_bytes).hexdigest(), "楽曲データのチェックサム不一致")
            pending, placeholders = jacket_inventory(root, old)
            require(not pending, "正式データに不足画像があります: " + ", ".join(pending))
            require(set(placeholders) <= set(previous), "未登録の仮画像があります")
            with tempfile.TemporaryDirectory(prefix="bingo-jackets-") as temp:
                return backup_and_commit(root, old_bytes, old_metadata, old, Path(temp), now)
    require(mode in ("preview", "apply"), "処理モード不正")
    def process():
        old_metadata = read_bytes(meta) if meta.exists() else None
        require(path.read_bytes() == old_bytes, "処理前に正式データが変更されました")
        if placeholder_missing:
            # Never silently replace a missing/corrupt previously published jacket.
            old_missing, old_placeholders = jacket_inventory(root, old)
            require(not old_missing, "既存の公開画像が不足しています。復旧してください: " + ", ".join(old_missing))
            old_meta = parse_json(old_metadata, "既存メタデータ") if old_metadata is not None else {}
            validate_jacket_metadata(old_meta, old_placeholders)
        raw = parse_json(read_bytes(source_file) if source_file is not None else fetch_bytes(source_url, MAX_JSON), "取得元")
        candidate, future = build_candidate(old, raw, now)
        old_by = {m["id"]: m for m in old}
        added = [m for m in candidate if m["id"] not in old_by]
        changed = [m for m in candidate if m["id"] in old_by and m != old_by[m["id"]]]
        pending = missing_images(root, candidate)
        print(f"既存: {len(old)}曲 / 更新候補: {len(candidate)}曲")
        print(f"新規: {len(added)}曲 / 更新: {len(changed)}曲 / 未公開除外: {future}曲")
        for m in added:
            print(f"+ {m['id']} {m['title']}")
        print(f"画像不足: {len(pending)}枚")
        for image, (mid, title) in pending.items():
            print(f"- {mid} {title} ({image})")
        print(f"選曲未確認（配信中）: {sum(m['isAvailable'] and m['isCheerfulEligible'] is None for m in candidate)}曲")
        if mode == "preview":
            print("プレビュー完了。正式データ・画像・日時は変更していません。")
            return False
        require((root / "jackets").is_dir(), "jackets フォルダがありません")
        with tempfile.TemporaryDirectory(prefix="bingo-update-") as temp:
            staged = Path(temp)
            if pending:
                if placeholder_missing:
                    # This branch does not contact ANY image server, even when a template is configured.
                    stage_placeholders(pending, staged)
                else:
                    download_missing(pending, staged, jacket_template)
            require(not missing_images(root, candidate, staged), "不足画像があるため更新を中止します")
            return backup_and_commit(root, old_bytes, old_metadata, candidate, staged, now)
    if mode == "preview":
        return process()
    with update_lock(root):
        return process()


def main():
    parser = argparse.ArgumentParser(description="楽曲データ安全更新")
    modes = parser.add_mutually_exclusive_group(required=True)
    for name, help_text in (("check", "現在の正式データを検証（通信なし）"), ("preview", "最新情報との差分確認（保存なし）"), ("apply", "すべて検証後に正式反映"), ("refresh-jackets", "手動差し替え後の仮画像一覧を更新（通信なし）")):
        modes.add_argument("--" + name, action="store_const", dest="mode", const=name, help=help_text)
    sources = parser.add_mutually_exclusive_group()
    sources.add_argument("--source-file", type=Path, help="取得元のJSONをローカルから読む")
    sources.add_argument("--source-url", help="許可された取得元のHTTPS URL")
    parser.add_argument("--jacket-url-template", help="許可されたジャケット取得先のみ（{jacket}を画像名に置換）")
    parser.add_argument("--placeholder-missing", action="store_true", help="不足する新規画像は仮画像で補完（画像サーバーに接続しない）")
    args = parser.parse_args()
    if args.placeholder_missing and args.mode not in ("apply", "preview"):
        parser.error("--placeholder-missing は --apply または --preview と併用してください")
    try:
        run_update(ROOT, args.mode, source_file=args.source_file,
                   source_url=args.source_url or os.getenv("MUSIC_SOURCE_URL") or DEFAULT_SOURCE,
                   jacket_template=args.jacket_url_template or os.getenv("JACKET_URL_TEMPLATE") or "",
                   placeholder_missing=args.placeholder_missing)
    except (UpdateError, OSError, ValueError) as exc:
        print(f"更新失敗: {exc}", file=sys.stderr)
        print("正式データは未反映、またはバックアップからの復旧対象です。エラーを確認してください。", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
