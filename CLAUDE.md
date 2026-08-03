# moneyplanner — Claude Code 指示

世帯向けiPhone家計簿アプリ（Expo SDK 54 / React Native）。詳細仕様は [PLAN.md](PLAN.md)、構成/データ方針は [ARCHITECTURE.md](ARCHITECTURE.md)、AI運用ルールは [docs/ai-development.md](docs/ai-development.md) を参照する。

## 最優先ルール

- React Nativeアプリのため、previewサーバーを自動起動しない。ユーザーが自分のターミナルで `npx expo start` を実行する。
- コードを編集しても `preview_start` を呼ばない。実動作確認はTestFlightまたはexpo-dev-clientビルドで行う。
- React Native Firebaseのネイティブモジュールを使うため、Web/Expo GoでFirebase/Auth/App Checkの実動作確認をしない。
- Cloud Firestoreを正とする。`lib/database.ts`、`expo-sqlite`、SQLite APIを新規追加しない。
- 世帯（household）単位のデータ分離、Apple Sign-In + Firebase Auth、Firestore Security Rulesを壊さない。
- `git push` はユーザーが明示的に指示したときだけ行う。
- `npx eas build`、`npx eas build:inspect`、EAS submitは、この会話でユーザーから明示的に指示された後にのみ実行する。`continue`、リリース準備、pre-buildゲートの通過、テスト完了から実行を推測してはならない。ローカルの非EAS静的チェックは実行してよい。
- 予期しない警告またはテスト上の所見は先に報告し、アクティブなセキュリティインシデントを除き、ユーザーの明示的な指示なしにスコープを拡大したり、依存関係変更や外部呼び出しを行ったりしない。
- 本番データ、秘密情報、認証情報、個人情報をAI/外部ツールへ渡さない。
- Security Rules、Auth/App Check、世帯参加/解除、データ削除、課金、暗号化、プライバシーに触る変更は人間レビュー必須として扱う。
- 一つのまとまったタスクの開始時は必須の正典ガイダンスを一度読み、要約を保持して以後の判断に使う。同一タスク中は長文指示・監査文書・ツールログを通読し直さず、具体的な判断・ファイル・検証で必要な箇所だけを参照する。新しいユーザー依頼だけでは全体再読を要さず、タスクが実質的に変化した、ガイダンス更新の可能性がある、または要約が不足した場合だけ更新する。この運用は必須の初回読了および安全性・プライバシー確認を免除しない。

## 実装方針

- Security Rules、世帯所属、データ削除、課金、並行処理、オフライン同期に触る変更は、実装前に状態遷移とRulesの評価時点（`get()` か `getAfter()` か）を表で固定し、実装バッチと独立監査を1回ずつにする。手順は [docs/ai-development.md](docs/ai-development.md#高リスク変更の進め方) を正とする。
- 既存のFirestore CRUDは [lib/firestore.ts](lib/firestore.ts) を中心に扱い、画面側でDB実装を重複させない。
- 取引・口座・カテゴリ・内訳・店舗のスナップショット/フォールバック方針を崩さない。CSV入出力や履歴表示は既存のスナップショット方針に合わせる。
- 口座残高は「手動設定 + 記録/編集/削除時の増分」で維持する。全取引からの自動reconcileを安易に復活させない。
- 取引の削除はソフトデリート（`deleted: true` + `updatedAt`）。読み側は `mapActiveTransactions` を必ず通す。物理削除は世帯全削除・最後の1人退出のみ。
- 大量履歴を扱う画面では、全件リアルタイム購読や非仮想化の全件描画を避ける。
- オフライン時の固着を避ける。書き込み待ちは既存の `waitForPendingWrite` 方針に合わせる。
- 変更は最小範囲に留め、無関係なリファクタや見た目変更を混ぜない。

## 検証とドキュメント

- 変更内容に応じて、関連ユニットテスト、`npm test -- <対象test>`、`npm run lint`、Firestore Rules変更時は `npm run test:rules` を実行する。
- `npm run test:rules` を実行するとEmulatorが `firestore-debug.log` をローカルに再生成する。ローカル生成物なので `.gitignore` 済み。差分に出ないのが正常で、追跡対象へ戻さない。
- 実機確認が必要な変更は、最終回答でTestFlight/dev-client確認項目を明記する。手順（PC側・iPhone側の操作、取引の読み書きに触る変更の定型7項目）は [docs/development-setup.md](docs/development-setup.md#dev-clientでの動作確認) を正とする。ここに書いてあることを回答内で書き直さない。
- 仕様差分が出たら [PLAN.md](PLAN.md)、[ARCHITECTURE.md](ARCHITECTURE.md)、[docs/ai-development.md](docs/ai-development.md)、必要に応じて [docs/decisions/](docs/decisions/) を更新する。
- 重要な設計判断、方針転換、採用/不採用理由はADRとして [docs/decisions/](docs/decisions/) に残す。

## AI指示ファイルの同期

- [CLAUDE.md](CLAUDE.md) と [.github/copilot-instructions.md](.github/copilot-instructions.md) は同格の正典とする。両AIに共通する規則は、同一タスク内で両ファイルへ同じ内容で同期する。
- 両AIに共通する内容（技術スタック、DB規則、Git規則、ファイル構成、検証方針など）を変更するときは [.github/copilot-instructions.md](.github/copilot-instructions.md) も同時に更新する。
- Claude Code固有の内容（preview禁止、Claude向け運用制約など）はこのファイルだけに置く。

## ユーザーが実機確認する手順

```powershell
cd <リポジトリを置いたフォルダ>\moneyplanner
npx expo start
```

iPhoneのdev-clientビルドで開く。iPhone側の接続操作、リロード方法、取引の読み書きに触る変更の定型確認項目は [docs/development-setup.md](docs/development-setup.md#dev-clientでの動作確認) を参照する。TestFlight検証中のビルド情報は [PLAN.md](PLAN.md) を参照する。

## 主要ファイル

```text
lib/
  firestore.ts     # Firestore CRUD
  auth.ts          # 認証ロジック
  household.ts     # 世帯管理
  csvExport.ts     # CSV生成・共有（expo-file-system/legacy）
  csvImport.ts     # CSV取り込み（検証: csvImportParse.ts / マスタ解決: csvImportResolve.ts）
  csvImportIap.ts  # CSVインポートIAP購入/復元（expo-iap。ゲート判定: csvImportPurchaseGate.ts）
app/
  auth.tsx         # ログイン画面
  household.tsx    # 世帯作成/参加画面
app/(tabs)/
  index.tsx        # 記録タブ
  history.tsx      # 履歴タブ
  summary.tsx      # 集計タブ
  settings.tsx     # 設定タブ
```
