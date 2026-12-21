# Phase 10-8A：v1.1.0 総合検証・公開準備
2026-12-21 / feature/music-selection（mainへのマージはまだしない）

## 更新内容
- 使い方（3機能、選曲・連携・画像/共有・保存・ショートカット）、FAQ、サイトについて、プライバシー、更新履歴、お知らせを更新。選曲対象の暫定表示・権利表記・既存フォームの説明を維持。
- v1.1.0の表示を公開向けに整理。開発ブランチでの候補版であり、本番公開は未実施。
- 最終要件突合：SELECTION-RELEASE-AUDIT.md。Python54件+JS372件成功。750曲以上×50件の負荷と全サイトの許可リスト/リンクを追加検証。
- 既存のsite-config.js・contact.html・data/・jackets/・更新処理・既存保存データは変更しない。個別にサポート文面を編集済みの場合は上書き前後の差分を確認。

## 適用と確認
1. proseka-bingo-publish を開き、git branch --show-current が feature/music-selection であること、git status --short を確認。必要なら開発作業のコピーを取り、実際の公開サイトのマイビンゴ・マイチャレンジのJSONと、ローカルの3モードのJSONをダウンロード。localhostと公開URLは別の保存領域。
2. PowerShell で Expand-Archive -Path "$env:USERPROFILE\Downloads\bingo-phase10-8a.zip" -DestinationPath . -Force
3. python -m unittest discover -s tests -p "test_*.py" -v（54件）。
4. Node.jsがある場合、PowerShellで次を実行（372件）：
   Get-ChildItem tests -Filter "*smoke.cjs" | ForEach-Object { node $_.FullName; if ($LASTEXITCODE -ne 0) { throw "Test failed: $($_.Name)" } }
5. python update_data.py --check
6. python prepare_release.py --mode provisional
   既存の選曲対象設定が confirmed の場合のみ --mode confirmed を使用。実際のsite-config.jsを勝手に変更しない。URLは表示・共有しない。エラー時は公開せず原因確認。
7. 前回と同じ localhost を起動して以下の確認項目を確認。サーバー実行中は別ターミナル。実機試験用のデータを使い、大事な記録を消さない。
8. git status --short、git diff --stat、git diff -- privacy.html などで差分確認。feature/music-selection のみコミット・push。ファイル一覧を確認し、秘密情報・バックアップ・実データの意図しない更新・個人URLをステージしない。未コミットの10-1〜10-7の変更も必要なら含める。mainへのマージ、update/deployの手動実行、更新フラグ変更はまだ行わない。
9. Actionsで feature/music-selection ブランチの新しいコミットに対するtest成功を確認。update/build/deployはスキップが正常。実行されない場合は「Run workflow」でブランチをfeature/music-selection・mode=testに指定。古いmainの実行をRe-runしない。
10. 素材許諾が新しい推し曲選出、ジャケット付き一覧/画像生成/共有用途をカバーすることを確認する。判断できなければ保留。利用許諾書や個人情報はここに添付する必要はない。

## 手動・運用確認 20項目
- [ ] 1. ホームのお知らせと更新履歴にv1.1.0が表示。暫定対象の注意が残る。
- [ ] 2. 使い方に3モード・相互連携・保存・ショートカットの説明がある。
- [ ] 3. FAQに保留/固定/敗者復活、目標不足、共有、保存上限の説明がある。
- [ ] 4. サイトについてに3機能と非公式・権利表記がある。
- [ ] 5. プライバシーに推し曲保存・共有と既存Googleフォームの説明がある。
- [ ] 6. お問い合わせリンクが以前と同じフォームを開く（送信不要）。
- [ ] 7. PCで既存のビンゴの新規作成、既存カード再開、達成登録、PNG保存が正常。
- [ ] 8. PCで全曲チャレンジの再開、回数、達成、統計、履歴が正常。
- [ ] 9. 推し曲かんたんで検索、選曲・解除・保留、保存、再開。
- [ ] 10. 推し曲じっくりで9曲、前後ページ、ラウンド、固定、敗者復活、完成。
- [ ] 11. 画像作成、共有コード、受取、比較結果が正しい。
- [ ] 12. 3モード間連携が正常で元のデータを壊さない。
- [ ] 13. 既存・新規3モードのJSONバックアップを作成。復元はテスト専用データで確認。
- [ ] 14. 同じテスト用セレクションを別タブで更新し古い側の操作が警告/拒否される。
- [ ] 15. スマホで3モードを開け、固定ナビと操作バーが重ならない。
- [ ] 16. 利用可能な他ブラウザで新規作成・再開・PNG・共有を確認し未確認ブラウザを記録。
- [ ] 17. Python54件およびJS372件のテスト成功（ローカルNode未導入ならGitHub Actionsの実結果で確認）。
- [ ] 18. 実データの update_data.py --check と prepare_release.py の成功。
- [ ] 19. feature/music-selection のActionsでtest成功、update/build/deployスキップ。
- [ ] 20. 本番版の既存2モード・開発版3モードのバックアップ保管、素材利用条件・現行公開設定を確認。

※ 20項目のうち、未確認の実機/権利範囲/Actionsは成功とせず明記。Phase 10-8Bで公開可否を決める。素材利用許諾未確認時は公開を保留する。
