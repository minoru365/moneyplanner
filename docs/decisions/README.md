# 意思決定ログ

重要な設計判断、方針転換、採用/不採用理由を記録する場所です。

## 一覧

- [使用ポイントと旧版互換](transaction-points.md)

- [Apple Watchの支出保存と再送](watch-expense.md)

- [Cloud Firestore移行](firestore-migration.md)
- [計画タブ廃止](plan-feature-retirement.md)
- [招待コード参加の総当たり対策](invite-join-bruteforce-mitigation.md)
- [口座残高の増分維持方針（自動reconcile廃止）](account-balance-incremental-only.md)
- [CSVインポートの未知口座はnull紐付け](import-unknown-account-nullable.md)
- [世帯削除フローの恒久方針](household-deletion-flow.md)
- [取引のソフトデリート採用](transaction-soft-delete.md)
- [お店候補は取引スナップショットから生成](store-candidates-from-transactions.md)
- [CSVインポートIAPは初期リリースでFamily Sharingを無効化](csv-import-iap-family-sharing.md)
- [アカウント削除のApp Store対応](account-deletion-store-compliance.md)
- [設定画面「アカウント」セクションのデフォルト再び閉じる](account-section-default-collapsed.md)
- [初回表示レイテンシと版チェックのサーバー往復](initial-render-latency-version-check.md)
- [一括コピーはカテゴリが現存しなくても成立させる](copy-tolerates-missing-category.md)
- [履歴一覧は既定で当日までを表示する](history-hides-future-by-default.md)
- [起動時の世帯確認キャッシュ先出しとキャッシュ無し案内UI](startup-cache-first-household.md)
- [iOS 27 / Xcode 27 対応に向けた Expo SDK 58・RNFirebase v27・expo-file-system 新 API 移行](expo-sdk-58-ios27-migration.md)
- [iOS 27 標準寄せ UI 刷新・未使用依存削減・ローカルデモプレビュー整備](ios27-native-ui-refresh.md)

新しい重要判断を追加した場合は、この一覧と [開発者向けドキュメント](../development.md) の更新要否も確認します。
