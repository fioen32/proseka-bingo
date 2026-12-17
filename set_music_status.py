"""Manually record confirmed availability and/or Cheerful Live eligibility."""
import argparse
import sys
import tempfile
from datetime import datetime
from pathlib import Path

from update_data import (ROOT, JST, UpdateError, require, read_bytes, parse_json,
                         validate_rows, missing_images, backup_and_commit, update_lock)


def set_status(root, mid, *, available=None, eligible=None, reason, apply=False, now=None):
    now = now or datetime.now(JST)
    require(available in (None, "yes", "no") and eligible in (None, "yes", "no", "unknown"), "設定値が不正です")
    require(available is not None or eligible is not None, "変更する項目を指定してください")
    require(isinstance(reason, str) and bool(reason.strip()) and len(reason) <= 1000, "確認根拠を1〜1000文字で入力してください")
    def process():
        path = root / "data" / "musics.json"
        meta = root / "data" / "metadata.json"
        old = read_bytes(path)
        old_meta = read_bytes(meta) if meta.exists() else None
        rows = parse_json(old, "既存データ")
        indexed = validate_rows(rows, now.date())
        require(mid in indexed, f"楽曲ID {mid} がありません")
        m = indexed[mid]
        print(f"{mid} {m['title']}")
        before = {key: m[key] for key in ("isAvailable", "isCheerfulEligible", "cheerfulExclusionReason")}
        if available is not None:
            m["isAvailable"] = available == "yes"
        if eligible is not None:
            m["isCheerfulEligible"] = {"yes": True, "no": False, "unknown": None}[eligible]
            m["cheerfulExclusionReason"] = reason.strip() if eligible == "no" else None
        require(not (m["isAvailable"] is False and eligible == "yes"), "配信終了楽曲を選曲対象として登録できません")
        after = {key: m[key] for key in before}
        print(f"変更前: {before}")
        print(f"変更後: {after}")
        print(f"確認根拠: {reason}")
        if not apply:
            print("プレビューのみ。正式データは変更していません。")
            return False
        m["statusReviewNote"] = reason.strip()
        m["statusReviewedAt"] = now.isoformat(timespec="seconds")
        validate_rows(rows, now.date())
        require(not missing_images(root, rows), "正式データに不足画像があります")
        with tempfile.TemporaryDirectory(prefix="bingo-status-") as tmp:
            return backup_and_commit(root, old, old_meta, rows, Path(tmp), now, status_edit=True)
    if apply:
        with update_lock(root):
            return process()
    return process()


def main():
    p = argparse.ArgumentParser(description="確認できた選曲・配信状態のみを手動で変更する")
    p.add_argument("id", type=int)
    p.add_argument("--available", choices=["yes", "no"])
    p.add_argument("--eligible", choices=["yes", "no", "unknown"])
    p.add_argument("--reason", required=True, help="公式情報や実際に確認した根拠")
    p.add_argument("--apply", action="store_true", help="これを指定した場合のみ正式反映")
    args = p.parse_args()
    try:
        set_status(ROOT, args.id, available=args.available, eligible=args.eligible,
                   reason=args.reason, apply=args.apply)
    except (UpdateError, OSError, ValueError) as e:
        print(f"変更失敗: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
