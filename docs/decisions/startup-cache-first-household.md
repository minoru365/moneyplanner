# 起動時の世帯確認キャッシュ先出しとキャッシュ無し案内UI（2026-12-11）

## 背景

[初回表示レイテンシと版チェックのサーバー往復](initial-render-latency-version-check.md) で未使用フォント待機を除去した後も、ログイン済み・世帯参加済みのコールドスタートで `<Stack>` 描画前に直列5回のサーバー優先 Firestore 読み取りが発生していた。

1. `app/_layout.tsx` が `lib/household.ts` の `getHouseholdId()` を直接呼び、直後の `initFirestore()` 内で `_cachedHouseholdId` が未設定のため `getHouseholdId()` が再度実行されていた（2往復 × 2回 = 4往復）。
2. `initFirestore()` の `getDocs(categories, limit(1))` が毎回サーバー優先で実行されていた（+1往復）。
3. `getHouseholdId()` 自体がオンライン時にサーバー優先（`getDoc`）のため、弱電波や初回接続（App Check トークン取得含む）で起動が待たされていた。
4. キャッシュが無い状態でサーバー待ち・再試行している間、`app/_layout.tsx` が `return null` を返し無地画面になっていた。

## 決定

1. **重複読み解消と `initFirestore` キャッシュ先見**
   - `lib/firestore.ts` に `getCachedHouseholdIdSync` / `setCachedHouseholdId` を追加し、`app/_layout.tsx` で解決した `householdId` を共有して `initFirestore(householdId)` へ渡す。
   - `initFirestore()` は先に `getDocsFromCache` を確認し、カテゴリが1件以上キャッシュにあればサーバー読みを省略する。
   - `useHouseholdId()` の初期値を `getCachedHouseholdIdSync()` で同期初期化する。
2. **起動時の世帯確認をキャッシュ先出し＋バックグラウンドサーバー再検証**
   - `lib/household.ts` に `getCachedHouseholdId()`（`getDocFromCache` のみ使用）を追加し、起動制御を `lib/startupFlow.ts` へ切り出す。
   - キャッシュ上に active member が揃っていれば即座に `<Stack>` を描画し、裏で `getHouseholdId()` を実行して他端末での世帯解除を検知する。
   - 裏確認の通信エラーでは既存表示を維持し、エラー画面や `/household` へ落とさない。サーバー確定の未所属（`null`）が返った場合のみ、世代一致を確認した上でキャッシュを破棄し `/household` へ遷移する。
3. **キャッシュ無し時の起動ステータスUI**
   - `components/StartupStatusView.tsx` を追加し、キャッシュ無し通信中（`loading_server`）、再試行中（`retrying`）、エラー（`error`）でテーマ背景・インジケーター・電波/機内モード確認の案内を表示する。
4. **UI見た目確認専用のWebプレビューハーネス**
   - `metro.config.js` で `platform === "web"` のときだけネイティブ境界をモックへ差し替え、`scripts/ui-preview-web/capture.mjs` でローカル Chrome/Edge による画面撮影を可能にする（iOS / Android ビルドには影響しない。Firebase / Auth / App Check の実動作確認は引き続き dev-client / TestFlight で行う）。

## 実装前に固定した状態遷移・不変条件

| 観点 | 内容 |
| --- | --- |
| 状態 | `unauthenticated` / `booting` / `loading_server` / `retrying` / `ready` / `error` |
| Rules 時点 | `firestore.rules` は変更しない。アクセス制御は引き続きサーバー側 Security Rules が担保し、キャッシュ先出しは UI 遷移最適化に限定する |
| 不変条件 | キャッシュ欠落・通信エラーを未所属へ変換しない / 裏検証失敗で既存表示を壊さない / 世代変更後の遅延結果は破棄する / `getHouseholdId()` を起動時に重複実行しない |

## 捨てた案

- **重複2往復＋`initFirestore`キャッシュ先見のみ**: 直列5往復→2往復にはなるが、電波の弱い店内等での初回接続＋2往復の待ちが残るため、キャッシュ先出しまで一体で採用した。
- **サーバー確認に短いタイムアウトを設ける案**: タイムアウト値のチューニング依存になり、弱電波時の初回待ち自体はなくならないため不採用。
