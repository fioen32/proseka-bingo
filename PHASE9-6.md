# Phase 9-6A：全曲チャレンジ v1.0.0 公開前の総合確認

対象：Phase 9-5まで反映済みの `proseka-bingo-publish`、開発ブランチ `feature/all-song-challenge`。
今回のパッチは案内・公開準備用。楽曲データ、ジャケット、抽選条件、GoogleフォームURL、既存の保存データ、公開フラグ、更新ワークフローは書き換えない。
privacy.htmlは提供済みソースの問い合わせ項目・90日以内を目安とする削除方針・問い合わせ先を維持して追記。後から独自に変更した場合は差分を確認して反映する。

## 1. バックアップと展開
公開サイトとlocalhostは別の保存領域。大切なビンゴ・チャレンジは各サイトの管理画面でJSONを保存する。作業用のテストデータと混同しない。
PowerShellで:

    git branch --show-current
    git status --short

feature/all-song-challenge であることを確認（mainでは展開しない）。既存の作業変更がある場合はバックアップして意図した変更か確認。
DownloadsにZIPを保存して:

    Expand-Archive -Path "$env:USERPROFILE\Downloads\bingo-phase9-6.zip" -DestinationPath . -Force

既存のローカルサーバーを使う。起動していなければ別ターミナルで:

    python -m http.server 8000

http://localhost:8000/ を Ctrl+F5 で再読み込み。

## 2. 自動テストと公開前検証
サーバーを起動していない別ターミナルで:

    $env:PYTHONUTF8 = "1"
    python -m unittest discover -s tests -p "test_*.py" -v
    node tests/smoke.cjs
    node tests/challenge-smoke.cjs
    node tests/challenge-storage-smoke.cjs
    node tests/challenge-transfer-smoke.cjs
    node tests/challenge-link-smoke.cjs
    python update_data.py --check
    python prepare_release.py --mode provisional

こちらの実行結果：Python37・通常JS61・ドメイン58・保存31・共有9・連携11、合計207件成功。実データではなくテスト用データで750曲・1万イベント・公開ファイル生成を検証。IndexedDBの保存テストはテストダブル。実機・実ブラウザの確認は以下で行う。
Node.jsが未導入の場合はローカルのNodeテストのみ省略可能。GitHub Actionsのtestジョブで全テストを確認する。
実際の選曲対象がまだ暫定なので provisional を使用する。正式対象が確認されるまでは confirmed に変更しない。
実データ更新を始めるコマンドは今回不要。

## 3. 総合確認（20項目）
テスト用ビンゴ・チャレンジで試す。大切な記録を削除・リセットしない。
1. トップにv1.0.0のお知らせと全曲チャレンジへのリンク。
2. 使い方、FAQ、サイトについて、更新履歴、プライバシーポリシーが更新され、問い合わせリンク・従来の方針が維持される。
3. トップとマイチャレンジの暫定選曲対象に関する表示が適切。
4. 既存ビンゴが読み込める。旧PB1/JSONをテスト用に復元できる。
5. 通常ビンゴの3×3・4×4・5×5、FREE・抽選・編集・再挑戦・進捗・画像保存が動く。
6. 通常ビンゴの保存・再開、共有、連携OFFの操作が従来通り。
7. 全曲チャレンジの新規作成・複数保存・再開・検索・並べ替え・管理。
8. 初達成・再出現・対象外登録・解除・取り消しで集計が正しい。
9. 詳細統計、履歴訂正、バッジ、対象曲管理、過去比較が表示される。
10. 終了・再開・再挑戦で元の記録が保持される。
11. 進捗画像・全曲分割・カスタマイズ・PNG保存が動く。
12. PC1共有の閲覧・引継ぎ・JSONの全件/個別復元が動く。壊れたデータは拒否。
13. 未達成曲・達成済み曲からビンゴの作成と連携、OFF切替・取り消しが動く。
14. 連続記録や別タブで同じチャレンジを開いた際、二重送信・古い状態からの上書きがない。
15. リロードおよびブラウザ再起動後も記録が残る。
16. スマホ幅で下部ナビ、検索、操作ドック、ライト/ダークが動く。可能な範囲で実スマホでも確認。
17. キーボード操作、フォーカス、動きの軽減、表示欠けを確認。
18. デベロッパーツールで画像・JSの読み込み失敗や新規エラーがない。50件制限、容量失敗、長い共有コード、大量履歴は自動テストでも確認。
19. Pythonテストと、Nodeが導入済みの場合はJS5本すべて成功。
20. update_data.py --check と prepare_release.py --mode provisional が成功。

## 4. 開発ブランチをGitHubへ送りテスト
ローカル確認後。mainにpushしない。まず git status --short と git diff --check を確認。
差分に個人メモ、認証情報、バックアップ、本番の楽曲データ更新が含まれないことを確認する。

    git branch --show-current
    git diff --check
    $files = @(Get-Content PHASE9-6-files.txt)
    git add -- $files
    git diff --cached --name-only
    git diff --cached --stat

リストはPhase 9-1〜9-6の既知の変更ファイルだけで、site-config.js、data/、jackets/、backups/、.gitignore は含めない。既にステージされた別の変更があればコミット前に確認する。意図しない変更はそこで止める。
確認したら:

    git commit -m "Finish all-song challenge v1.0.0 release preparation"
    git push -u origin feature/all-song-challenge

GitHubリポジトリのActions → ビンゴ テスト・更新・公開 → Run workflow。
Branch: feature/all-song-challenge、mode: test を選択し実行。pushイベント自体はmainのみなので、この手動テストが必要。
testが成功、update/build/deployはスキップが正しい。まだ公開されていない。
GitHubのCompare changesでbase: main、compare: feature/all-song-challengeを確認する。コンフリクトがあっても強制pushしない。

## 5. 次のPhase 9-6Bで行うこと
- 利用許可が新機能の公開範囲にも適用されることを確認。
- PAGES_RELEASE_MODE=provisional と PAGES_RELEASE_ENABLED の現状を確認。楽曲自動取得の権限が確認されるまでは MUSIC_UPDATE_ENABLED を変更しない。
- featureの検証結果とmainとの差分を確認し、リリース直前のmainのコミットを控える。
- 公開することの明示確認後、mainにマージし、test/build/deployの成功を確認する。
- 公開URLを実機で検証。以前のビンゴのデータ、共有URL、全曲チャレンジの新規作成・記録・共有を確認。
- 公開確認後、v1.0.0のタグを作る。重大不具合時はmainへの修正コミットまたはrevertし、強制pushや利用者の保存領域の消去はしない。

ここまで完了したら「Phase 9-6A 動作確認20項目成功・GitHub Actions test成功」と報告してください。
