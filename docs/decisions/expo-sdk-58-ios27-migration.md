# ADR: iOS 27 / Xcode 27 対応に向けた Expo SDK 58・RNFirebase v27・expo-file-system 新 API 移行

- 日付: 2026-12-24
- ステータス: 実装済み（ローカル検証完了・EAS ビルドおよび iOS 27 実機検証待ち）

## 背景

Apple の App Store Connect 提出要件により、2027年4月から **Xcode 27 以降・iOS 27 SDK / watchOS 27 SDK** でのビルドが必須となる。iOS 27 SDK では UIKit の `UIScene` ライフサイクルが必須化され、`UIDesignRequiresCompatibility` の廃止により標準 UI へ Liquid Glass が強制適用される。

現行の `moneyplanner` は Expo SDK 54（React Native 0.81.5）であり、Xcode 27 / iOS 27 に対して `UIScene` 未対応・ビルド不整合が生じるため、フレームワークとネイティブ依存の更新が必要になった。

## 判断

1. **ターゲットを Expo SDK 58（`~58.1.5` / React Native `0.88.2`）とする**
   - 2026年10月リリースの最新安定版であり、iOS 27 / Xcode 27（`SceneDelegate.swift` 自動生成）へネイティブ対応済み。
   - Expo SDK 59 はリリース直後・ベータ〜初期期であり、`@react-native-firebase`・`expo-iap`・独自 Watch config plugin との初期不整合リスクが高いため今回は見送った。
2. **`@react-native-firebase/*` を v27（`^27.2.0`）へ上げ、iOS フレームワーク設定を `useFrameworks: "dynamic"` へ切り替える**
   - Firebase Apple SDK 13（RNFirebase v27）は Swift Package Manager（SPM）専用となり、静的フレームワーク（`useFrameworks: "static"` / `$RNFirebaseAsStaticFramework = true`）と非互換のため、`app.json` を `"dynamic"` へ変更し、`plugins/withRNFirebaseStaticFramework.js` を撤去した。
   - `buildReactNativeFromSource: true` は dynamic framework 下でのプリビルド XCFramework 衝突回避のため維持する（EAS ビルド結果を見て将来見直し可）。
   - `lib/appCheck.ts` は v26+ の `initializeAppCheck` 同期化に合わせて `async` IIFE でラップし、同期・非同期の失敗双方を `waitForAppCheckReadiness` が捕捉する契約を維持した。
   - `lib/auth.ts` の Apple Sign-In トークン失効は、v27 で公式 modular 関数となった `revokeToken(getAuth(), authorizationCode)` へ移行した。
3. **Expo Router 58 / React Native 0.88 / TypeScript 6.0 の破壊的変更へ最小範囲で追従する**
   - 直接の `@react-navigation/*` 依存を撤去し、`expo-router` / `expo-router/tabs` / `expo-router/react-navigation` からの import へ統一した。
   - RN 0.88 で削除された `StyleSheet.absoluteFillObject` は iOS / Web 両互換のため明示座標（`position: "absolute", top/right/bottom/left: 0`）へ置換した。
   - `tsconfig.json` に `"types": ["node"]` を明示し、TypeScript 6.0 での `node:test` / `node:assert/strict` 型解決を維持した。
   - `eslint-config-expo@58` に含まれる `eslint-plugin-react-hooks@7` の React Compiler 専用新ルール5種は、本アプリが React Compiler 未導入かつ既存キャッシュ/購読フックの大規模改修を避けるため `eslint.config.js` で無効化し、従来の `rules-of-hooks` / `exhaustive-deps` は維持した。
4. **`expo-file-system/legacy`（6ファイル＋Web モック）を新 `File` / `Paths` API へ別コミットで移行する**
   - SDK 58 で非推奨警告・SDK 60 で削除予定のため、SDK 58 移行コミットと切り分けたうえで新 API へ移行した。
   - `Paths.document` / `Paths.cache` はネイティブ側で旧 `documentDirectory` / `cacheDirectory` と同一ディレクトリを参照するため、既存ユーザーの設定・課金キャッシュ・スコープバージョンを引き継ぐ。
   - `File.delete()` は同期例外を投げる仕様のため、`lib/csvExport.ts` の `finally` では `file.exists` 確認＋`try/catch` で安全に削除する。
5. **Watch / Siri ネイティブブリッジ（`NanboWatchBridge.m` / `NanboSiriBridge.m`）は RN 0.88 の Interop 層で維持する**
   - 変更範囲を最小化するため今回は ObjC ブリッジを維持し、EAS ビルドまたは実機確認で非互換が出た場合にのみ Expo Modules（Swift）化を再計画する。

## 残余リスク・確認事項

- 独立監査（Codex `gpt-6.2-sol`、Claude 週枠残量不足のため切替）は **条件付き合格（Critical 0）**。指摘された `lib/appCheck.ts` の初期化失敗時キャッシュ解除と `lib/scopeVersionStore.ts` の `scheduleWrite` 同期/非同期例外捕捉を反映し、JDK 25 で Firestore Rules テスト 45/45 件の通過も確認済み。
- Windows ローカル環境では Xcode 27 / SPM 実コンパイルが行えないため、3ターゲット（NANBO・NanboWatch・NanboWatchWidget）と RNFirebase v27 SPM / `useFrameworks: "dynamic"` / `expo-iap` の最終リンクは EAS クラウドビルドで確認する。
- 実機（iOS 27 iPhone + Apple Watch）での必須確認項目:
  - 旧版からの上書き更新で既存設定・CSV 購入権限・世帯スコープが引き継がれること
  - Liquid Glass 強制適用下での 5 タブ・モーダル・SafeArea の実描画とライト/ダーク表示
  - App Check 強制適用下のコールド起動・ログイン・世帯切替・通信復帰後の再試行
  - IAP v6 の購入・キャンセル・保留・強制終了後復帰・再インストール復元、および Apple Sign-In トークン失効
  - CSV 出力（共有/キャンセル後削除）と CSV 取込（iCloud Drive 等・文字コード/BOM/改行）
  - バックグラウンド復帰、Watch オフライン保存→再接続時の重複防止、Siri コールド起動、Widget 初回表示・更新
- `@react-native-firebase/app@27.2.0` の推移的依存 `@firebase/*` が `engines.node >= 24.12.0` を宣言しているため、Node 22 環境では `EBADENGINE` 警告が出る（`npm install` / `npm ci` 自体は成功）。EAS の Node バージョン更新は別途検討する。
