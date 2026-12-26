# ADR: iOS 27 標準寄せ UI 刷新・未使用依存削減・ローカルデモプレビュー整備

- 日付: 2026-12-25
- ステータス: 実装済み（ローカル検証・Web UI プレビュー全 17 画面目視完了・iOS 27 実機検証待ち）

## 背景

Expo SDK 58 / iOS 27（Liquid Glass 強制適用）対応に合わせ、アプリ全体の見た目と操作感を刷新する方針を検討した。Web 向け React デザインシステム（Astryx / `@astryxdesign/core`）の適用も候補に挙がったが、同ライブラリは React DOM / CSS（StyleX）専用であり公式の React Native / Expo レンダラーが未提供である。また、SDK 58 初回の EAS クラウドビルド前に新しいネイティブ依存（`@expo/ui` 等）を増やすのはビルド失敗リスクが高い。

## 判断

1. **追加依存ゼロで iOS 標準 HIG（Liquid Glass / Inset Grouped List / SF Symbols / `pageSheet`）へ統一する**
   - iOS 版タブレイアウト（`app/(tabs)/_layout.ios.tsx`）を Expo SDK 58 正式 API の `expo-router/native-tabs`（`NativeTabs` + SF Symbols）へ移行し、iOS 27 実機で本物の `UITabBarController` / Liquid Glass フローティングタブバーを使う。
   - Web / 非 iOS（`app/(tabs)/_layout.tsx`）は、ローカルレビューでも実機と同等の見た目を確認できるよう、すりガラス調フローティングタブバーで再現する。
   - 共通 UI プリミティブ（`components/ui/IosPrimitives.tsx`：`IosSegmentedControl`・`IosGroupedSection`・`IosListRow`・`IosScreenHeader`・`IosIconBadge`）を新設し、記録・履歴・集計・設定・ヘルプ・ログイン・世帯・起動状態の各画面を統一した。
   - 記録画面（`TransactionEditor`）の「カード内枠付きボタン」の二重ボーダーを解消し、収入/支出切替＋金額ヒーロー＋メモを上部に固定し、日付・口座・カテゴリ・お店を中央スクロール＋ `pageSheet` モーダルへ整理（iPhone SE 375×667 でも全項目が初期表示に収まる構成）。
   - 設定画面（`settings.tsx`）の色違いベタ塗りボタン群を iOS「設定」アプリ風のアイコン付きリスト行へ整理し、ライト専用直書き色を撤去。カテゴリ編集モーダルに6ジャンル36種＋「色のみ」から選べるアイコンピッカーを追加し、任意フィールド `icon` / `categoryIconSnapshot`（既存データ・Firestore Rules・CSV 8列契約と後方互換）として全画面へ反映した。
   - 集計画面（`summary.tsx`）の月次・年次サマリーカード、月次カテゴリ別一覧、年次12ヶ月推移テーブルの各数値セル背景に、スケール比率に応じた背景バーグラフを追加した。
2. **既存 4 テーマ（ピオニー／ラベンダー各明暗）の世界観を維持し、ダークモードのコントラストを修正する**
   - `constants/Themes.ts` に `onTint` / `onIncome` / `onExpense` / `onDanger`・`*Soft`・`surfaceSecondary`・`separator`・`danger` を追加し、`lib/themes.test.ts` でライト・ダーク双方のボタン文字コントラスト 4.5:1 以上を自動検証する。
3. **未使用のネイティブ依存 8 パッケージを削減する**
   - `NativeTabs` 移行により不要となった `expo-blur`、および参照ゼロだった `expo-image`・`expo-web-browser`・`expo-system-ui`・`react-native-webview`・`react-native-gesture-handler`・`react-native-reanimated`・`react-native-worklets` を削除し、未使用の `components/HapticTab.tsx` と `app/_layout.tsx` の `react-native-reanimated` import を撤去した。
4. **ローカルでデモデータ実機再現できる Dev プレビュー環境を整備する**
   - `scripts/ui-preview-web/mocks/firebaseFirestore.js` に完全架空のリアルな家計デモデータ（当月＋過去月＋未来予定 1 件、3 口座、9 カテゴリ、14 内訳、3 段階予算、世帯メンバー・参加リクエスト）とインメモリ CRUD / クエリフィルタを実装。
   - `npm run preview:ui`（`scripts/ui-preview-web/dev-server.mjs`：iPhone 375/390/430 フレーム＋4 テーマ＋全画面ショートカット）と `npm run preview:shots`（`scripts/ui-preview-web/capture.mjs`：CDP で正確な 390×844 Retina 2x 自動撮影）を整備した。`metro.config.js` のモック差し替えは引き続き `platform === "web"` 限定とし、iOS ネイティブビルドへは影響させない。

## 確認済み範囲と残余リスク

- 独立監査（Claude `claude-opus-5-6`・条件付き可）の指摘を反映済み：
  - 第1回（iOS 27 UI 刷新・依存削減）：
    - `app/(tabs)/_layout.ios.tsx` の全 5 タブへ `disableAutomaticContentInsets` を明示し、`NativeTabs` の自動インセットと `paddingTop` / `useBottomTabOverflow` の二重適用を構造的に防止
    - `TransactionEditor` に `isInsideModal` を追加し、編集 `pageSheet` モーダル内の `MoneyInputModal`（`useNativeModal={!isInsideModal}`）と `DateTimePicker` の `transparent Modal` ネストを回避
    - `history.tsx` のヘッダー右に「選択 / 完了」ボタンを追加し、長押し以外の複数選択導線と VoiceOver 操作性を補強
  - 第2回（集計バーグラフ・カテゴリアイコン・`CategoryEditorPanel`）：
    - H-1 / H-2：カテゴリ保存と月次予算変更を `saveCategoryWithBudget` の単一 `writeBatch` へ統合し、新規作成時はクライアント側で事前採番した ID（`lib/categorySavePlan.ts`）を再利用することでタイムアウト時の孤児予算（`"unknown"`）と再試行重複を防止。`savingCategoryRef` で同期連打ガードも追加
    - M-1：`updateTransactionFromPrevious` で新カテゴリにアイコン未設定なら `categoryIconSnapshot` を `deleteField()` で消し、履歴・集計ともにマスタ存在する場合は旧スナップショットを引き継がないよう修正
    - M-2 / M-3 確認済み：`CategoryEditorPanel` は `string` のみ返却、`budgets/{categoryId}` はカテゴリ表示情報を複製しないことを確認済み
- 確認済み：`tsc --noEmit`、`npm run lint`、全ユニットテスト 407 件（テーマコントラスト・アイコン解決・バー比率・カテゴリ保存バッチ計画・集計アイコンフォールバック・取引リスト比較網羅性含む）、`npm run test:dependencies` 9 件、Watch 構造/保存テスト 11 件、`npx expo-doctor` 20/20、iOS バンドル出力（`npx expo export --platform ios` → `.hbc` 生成・デモデータ非混入検査含む）、Web UI プレビュー（390×844 / SE 375×643、月次/年次バーグラフ・アイコンピッカー・削除確認ダイアログ含むライト/ダーク全画面）の目視確認。
- 実機（iOS 27 iPhone）での未確認項目：
  - `NativeTabs` の実機 Liquid Glass 描画・セーフエリア（`useBottomTabOverflow` の下部余白量と固定保存ボタン・一括選択バーの距離感）
  - `presentationStyle="pageSheet"` モーダルのスワイプダウン閉じと内包 `DateTimePicker` / 電卓モーダルの重なり・キーボード挙動
  - 未使用 8 パッケージ削除後の EAS クラウドビルド（Xcode 27 / SPM リンク）
  - 実機ダークモード・Dynamic Type 文字拡大時の折り返しとタップ感触（Haptics）
