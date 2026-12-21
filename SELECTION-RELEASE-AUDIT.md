# v1.1.0 要件突合・品質確認記録
2026-12-21 / Phase 10-8A
対象：Phase 10-7までにユーザーが動作確認した開発版＋Phase 10-8Aの差分。
確認基準：要件定義書 SELECTION-REQUIREMENTS.md (Q1〜Q8)、SELECTION-PROGRESS.md、実装ソース・テスト。
ステータス「実装あり」は機能・テストの存在を確認した意味であり、すべての端末・全組合せの実動作保証ではない。

| 確定仕様 | 主な実装・確認根拠 | 状態 |
|---|---|---|
| Q1 目的、2モード、目標自由指定、順位なし、対象範囲、複数保存 | selection-state.js / selection-manager.js / selection-storage.js、selection-smoke、Phase10-1 | 実装あり・対象範囲は暫定方針維持 |
| Q2 9曲、3出題順、3状態、保留引継ぎ、固定、2倍条件、敗者復活、進行停止時移行、途中終了、モード切替 | selection-state.js / selection-edit.js、selection-round-smoke、Phase10-3 | 実装あり |
| Q3 作成名/対象数/ユニット・種類・年、検索・読み・作詞作曲、一覧・段階表示・lazy load、表示順、選択一覧・一括操作・進捗、UNDO/REDO、キーボード・確認、保存、プリロード | selection-manager.js / selection-edit.js / selection-state.js、selection-action / round / storage-smoke、Phase10-2/3 | 実装あり、実画面は既往チェック＋最終手動 |
| Q4 最終選曲、目標変更、ランダム、固定、結果内訳・コピー・再編集、ビンゴ候補の抽選/手動/不足補完、現在対象外の区別、元結果独立 | selection-state.js / selection-result.js / selection-link.js / create.js、selection-result / link-smoke、Phase10-4/6 | 実装あり |
| Q5 4画像形式、各種テーマ/グラデ/自由色、各表示フラグ、表示順・タイトル、PNG・分割・比率・プレビュー・設定保存、標準共有/X/コピー/タグ、完成のみの共有URL・PS1、巨大コード/JSON、受取・閲覧・別件保存・ビンゴ | selection-image.js / selection-render.js / selection-export.js / selection-transfer.js / selection-share.js、selection-transfer-smoke、Phase10-5/6 | 実装あり、Canvasテストダブル・実機PNG確認を区別 |
| Q6 自動保存、ラウンド/履歴/条件・時刻、新曲確認、50件、管理検索/複製/削除/お気に入り/並べ替え、完成上書き/別名、対象外保存、全/個別JSON、既存維持、版検証、同期なし | selection-storage.js / selection-manager.js / selection-backup.js / selection-state.js / selection-transfer.js、selection-storage / transfer-smoke、Phase10-1〜5 | 実装あり、容量は端末依存 |
| Q7 全画面（同ページ統合可）、トップ3並列、4ナビ、共通テーマ・軽減・片手操作・固定操作・記念演出、3モード分離と相互連携、比較の共通/差分/Jaccard/内訳/画像/テキスト | common.js/css / index.html/js / selection-* / challenge-link.js / create.js / play.js、home-ui / selection-link / result / transfer-smoke、Phase10-4〜7 | 実装あり、PC・スマホ実画面は最終手動 |
| Q8 公開・運用（GitHub Pages、既存フォーム、無料/広告なし/解析なし）、サポート、更新、許諾、テスト、バックアップ・復旧・公開 | 今回のguide/faq/about/privacy/updates/index修正、prepare_release.py / update_data.py / bingo-ci.yml | サポート・自動テスト済み。実データ・実機・許諾・GitHub Actions・公開は別途確認 |

## 検証の結果
- Phase 10-1〜7の手動確認：ユーザー報告で延べ211項目成功（重複報告は一度だけ算入）。
- 今回 Python 54件、JavaScript 372件＝426件。従来422件にリリース全体のリンク・案内・実ファイルによる架空760曲のビルド3件、50件×760曲のDB契約テスト1件追加。
- 架空760曲×50件＝38,000対象曲項目。50件一括復元、全件エクスポート、再読込、ラウンド操作、51件目拒否、別件編集の独立を確認。JSON約11.8MB（今回の架空データ）。大きな履歴・長名・端末の容量によってはもっと大きくなる。64MiBを超えるバックアップは個別保存する。
- 既存テスト：750曲超ラウンド・全保留/選択/除外・停滞・履歴上限、対象外/新曲、固定保護、画像分割、異常入力、圧縮共有データ上限、保存容量不足の注入、同一revision同時更新の拒否、PB1/PC1との独立、10,000プレイイベント等。
- 架空760曲のGitHub Pages用ビルド：848ファイル＋.nojekyll、許可リストだけコピー、アプリの実HTML/JS/CSSとリソース参照確認。
- Python/Nodeテストに実データ・ネットワーク接続は不要。IndexedDB・Canvasはテストダブル。ブラウザ本体がこの作業環境に存在しないため、実際のIndexedDBの動作・描画速度・OS/ブラウザごとの画像、共有、タップは今回再検証していない。Phase 10-8Aの手動確認と可能な範囲の実機で確認する。
- 既存の権利利用許諾が追加機能（推し曲一覧、PNG、共有、公開配布）まで対象かはユーザーが確認する。ここから許諾範囲や自動取得可否を推定しない。選曲対象は暫定のまま。site-config.js、データ、画像、フォームのURL、更新設定を変更しない。
- v1.0.0へ戻す場合、v1.1.0で新たに保存した候補制約付きビンゴの編集・復元は旧版で非対応の可能性がある。新DBは旧版で画面がないが、消さないこと。公開前後に各モードを個別JSON保存し、必要なら互換性修正による前進復旧を優先する。
- 初期要件にないPWA・ログイン・自動同期・広告・解析・試聴・順位・二曲比較は追加しない。

## 公開前の未確認項目（ブロッカー）
1. 開発版をローカル環境に適用し、現行の実楽曲JSON/ジャケットの検証。
2. PC主要ブラウザと実スマートフォンで可能な範囲の確認。未確認ブラウザを明記。
3. 現行フォーム・権利表記・利用許諾範囲、サイトの公開設定/自動更新フラグ維持。
4. feature/music-selectionのGitHub Actionsテスト成功。update/build/deployは実行しない。
5. 本番版の3機能のうち既に存在する2機能のJSON、開発版3機能のJSONをバックアップ。公開版直前コミットの保持、差分確認、安全な統合・復旧手順。
6. Phase 10-8Bでユーザーが本番公開を了承してからmainを統合。公開を実施していない段階で「公開済み」と扱わない。
