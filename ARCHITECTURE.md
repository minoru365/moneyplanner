# moneyplanner — アーキテクチャ概要

## 全体構成

```mermaid
graph TD
    subgraph iPhone["iPhone"]
        subgraph NativeBuild["TestFlight / dev-client ビルド"]
            subgraph ExpoRouter["expo-router"]
                Layout["app/_layout.tsx<br/>ルートレイアウト"]
                Auth["auth.tsx<br/>ログイン"]
                Household["household.tsx<br/>世帯作成・参加"]
                Tabs["app/(tabs)/_layout.tsx<br/>タブナビゲーション"]
                Index["記録タブ<br/>index.tsx"]
                History["履歴タブ<br/>history.tsx"]
                Summary["集計タブ<br/>summary.tsx"]
                Settings["設定タブ<br/>settings.tsx"]
            end

            subgraph Lib["lib"]
                AuthLib["auth.ts<br/>Firebase Auth"]
                HouseholdLib["household.ts<br/>世帯管理"]
                DB["firestore.ts<br/>Firestore CRUD"]
                CSV["csvExport.ts<br/>CSV生成・共有"]
                AppCheck["appCheck.ts<br/>App Check初期化"]
            end
        end
    end

    subgraph Firebase["Firebase"]
        FirebaseAuth[(Firebase Auth<br/>Apple Sign-In)]
        Firestore[(Cloud Firestore<br/>households / users / inviteCodes)]
        AppCheckService[(Firebase App Check)]
    end

    Layout -->|App Check readiness| AppCheck
    Layout -->|認証状態監視| AuthLib
    Layout -->|世帯ID確認| HouseholdLib
    Auth --> AuthLib
    Household --> HouseholdLib
    Tabs --> Index
    Tabs --> History
    Tabs --> Summary
    Tabs --> Settings
    Index -->|CRUD| DB
    History -->|CRUD| DB
    Summary -->|CRUD| DB
    Settings -->|CRUD| DB
    Settings -->|exportCSV| CSV
    CSV -->|読み取り| DB
    CSV -->|writeAsStringAsync + shareAsync| Share[共有シート]
    AuthLib --> FirebaseAuth
    HouseholdLib --> Firestore
    DB -->|onSnapshot + batch + transaction| Firestore
    AppCheck --> AppCheckService
```

---

## Watch連携（開発中）

Watch内で確認済みの支出を保護ファイルへ保存し、WatchConnectivityで未反映一覧を渡す。iPhoneの `useWatchExpenses` → `watchExpenseSession` がWatch発行IDで取引と残高を一括更新し、確定IDを返す。[判断理由](docs/decisions/watch-expense.md)・[検証範囲](docs/watch.md)。

## 画面構成（4タブ）

```mermaid
graph LR
    A[記録] --> B[履歴]
    B --> C[集計]
    C --> D[設定]

    A:::active
    classDef active fill:#1565C0,color:#fff
```

| タブ | ファイル                  | 主な機能                                 |
| ---- | ------------------------- | ---------------------------------------- |
| 記録 | `app/(tabs)/index.tsx`    | 収支入力フォーム・カテゴリ選択・日付入力 |
| 履歴 | `app/(tabs)/history.tsx`  | リスト表示・カレンダービュー             |
| 集計 | `app/(tabs)/summary.tsx`  | 月次・年次・カテゴリ別集計               |
| 設定 | `app/(tabs)/settings.tsx` | カテゴリ管理・CSV出力・世帯管理・履歴の表示設定 |

---

## データベース設計

```mermaid
erDiagram
    users {
        string uid PK
        string householdId
        string displayName
        Timestamp createdAt
    }

    households {
        string id PK
        string createdBy
        string inviteCode
        Timestamp createdAt
    }

    members {
        string uid PK
        string displayName
        Timestamp joinedAt
        Timestamp removedAt
    }

    transactions {
        string id PK
        string date "YYYY-MM-DD"
        number amount
        string type "income / expense"
        string accountId FK "null可: マスタ非紐付け（表示はaccountNameSnapshot）"
        string accountNameSnapshot
        string categoryId FK
        string categoryNameSnapshot
        string categoryColorSnapshot
        string breakdownId FK
        string breakdownNameSnapshot
        string storeId FK "通常保存はnull（表示はstoreNameSnapshot）"
        string storeNameSnapshot
        string memo
        int points "任意・支出の使用ポイント。未設定は0"
        string createdBy
        boolean deleted "ソフトデリート（true=削除済み、読み側で除外）"
        Timestamp createdAt
        Timestamp updatedAt
    }

    categories {
        string id PK
        string name
        string type "income / expense"
        string color
        boolean isDefault
        number displayOrder
    }

    breakdowns {
        string id PK
        string categoryId FK
        string name
        boolean isDefault
        number displayOrder
    }

    accounts {
        string id PK
        string name
        number balance
        number initialBalance
        boolean isDefault
    }

    budgets {
        string categoryId PK
        number amount
    }

    stores {
        string id PK
        string name
        string categoryId FK
        Timestamp lastUsedAt
    }

    storeCategoryUsage {
        string id PK "storeId_categoryId"
        string storeId FK
        string categoryId FK
        Timestamp lastUsedAt
    }

    inviteCodes {
        string code PK
        string householdId FK
        string createdBy
        Timestamp createdAt
        Timestamp expiresAt
        Timestamp disabledAt
    }

    joinRequests {
        string requestId PK
        string uid
        string displayName
        string inviteCode
        string status "pending / approved / rejected"
        Timestamp requestedAt
        Timestamp reviewedAt
    }

    users }o--|| households : "householdId"
    households ||--o{ members : "members"
    households ||--o{ transactions : "transactions"
    households ||--o{ categories : "categories"
    households ||--o{ accounts : "accounts"
    households ||--o{ stores : "stores"
    households ||--o{ storeCategoryUsage : "storeCategoryUsage"
    households ||--o{ joinRequests : "joinRequests"
    households ||--|| inviteCodes : "inviteCode"
    categories ||--o{ breakdowns : "categoryId"
    categories ||--o{ budgets : "categoryId"
    categories ||--o{ transactions : "categoryId"
    accounts ||--o{ transactions : "accountId"
    stores ||--o{ transactions : "storeId (legacy)"
```

### Firestore コレクション詳細

```text
/users/{userId}
    - householdId: string
    - displayName: string
    - createdAt: Timestamp
    - inviteJoinFailedAttempts?: number （招待コード失敗回数）
    - inviteJoinCooldownUntil?: Timestamp （クールダウン終了時刻）
    - inviteJoinLastFailedAt?: Timestamp

/inviteCodes/{code}                              # トップレベルコレクション
    - householdId: string
    - createdBy: string
    - createdAt: Timestamp
    - expiresAt: Timestamp
    - disabledAt?: Timestamp

/households/{householdId}
    - createdBy: string (userId)
    - inviteCode: string (新規発行は10文字。旧6文字コードも期限内は参加に使用可)
    - createdAt: Timestamp

    # 以下、すべて /households/{householdId} 配下のサブコレクション

    /members/{userId}
        - displayName: string
        - joinedAt: Timestamp
        - removedAt?: Timestamp
        - ※ rejoinDisabled は2026-07-04に廃止（参加が承認制のため、退出/解除済み
          ユーザーの再参加も承認フローで統制する。過去データに残るフラグは無視される）

    /joinRequests/{requestId} （参加承認フローで使用中）
        - uid: string
        - displayName: string
        - inviteCode: string
        - status: pending | approved | rejected
        - requestedAt, reviewedAt?: Timestamp
        - 読取仕様: 申請者本人（request.auth.uid == requestId）は自分のリクエストのみ、
          世帯のactiveメンバーは世帯配下の全リクエストを読み取れる（firestore.rules）

    /categories/{categoryId}
        - name, type, color, isDefault, displayOrder
        - updatedAt: Timestamp

    /breakdowns/{breakdownId}
        - categoryId, name, isDefault, displayOrder
        - updatedAt: Timestamp

    /transactions/{transactionId}
        - date, amount, type, accountId, categoryId, breakdownId, storeId
        - accountNameSnapshot, categoryNameSnapshot, categoryColorSnapshot
        - breakdownNameSnapshot, storeNameSnapshot
        - memo: string, createdAt, updatedAt: Timestamp
        - points?: integer（使用ポイント。旧取引の移行なし。残高・予算・収支計算は amount のみ）
        - createdBy: string (userId)
        - deleted?: boolean （ソフトデリート。true=削除済み。読み側は
          mapActiveTransactions で除外。[docs/decisions/transaction-soft-delete.md](docs/decisions/transaction-soft-delete.md)）
        - storeId は旧データ互換用。通常の記録・履歴編集・選択コピー・CSV取り込みは null を保存し、
          店舗表示・検索・候補生成は storeNameSnapshot と Firestore SDK ローカル取引キャッシュから行う

    /accounts/{accountId}
        - name, balance, initialBalance, isDefault
        - createdAt, updatedAt: Timestamp

    /stores/{storeId} （legacy）
        - name, categoryId, lastUsedAt: Timestamp
        - 通常導線では新規参照・更新しない。旧ビルド/旧データ互換のため当面残す

    /storeCategoryUsage/{storeId_categoryId} （legacy）
        - storeId, categoryId, lastUsedAt: Timestamp
        - 通常導線では新規参照・更新しない。旧ビルド/旧データ互換のため当面残す

    /budgets/{categoryId}
        - categoryId, amount
        - updatedAt: Timestamp
```

### デフォルトカテゴリ

| 種別 | カテゴリ                                                                     |
| ---- | ---------------------------------------------------------------------------- |
| 収入 | 給与所得・賞与・臨時収入・配当金                                             |
| 支出 | 食費・日用雑貨・住まい・通信・交通・教育・クルマ・税金・大型出費・その他など |

### 月次日付レンジ方針

- 取引・予算系の月次クエリは `YYYY-MM-31` 固定ではなく、`lib/yearMonthDateRange.ts` で開始日・終了日を生成する
- 2月、うるう年を含む月境界を同一ルールで扱い、`lib/yearMonthDateRange.test.ts` で検証する

---

## Firestore初期化フロー

```mermaid
sequenceDiagram
    participant OS as iOS
    participant Layout as app/_layout.tsx
    participant AppCheck as lib/appCheck.ts
    participant Auth as Firebase Auth
    participant Household as lib/household.ts
    participant DB as lib/firestore.ts
    participant Firestore as Cloud Firestore

    OS->>Layout: アプリ起動
    Layout->>AppCheck: initAppCheck()
    AppCheck-->>Layout: 成功/失敗にかかわらず起動継続
    Layout->>Auth: onAuthStateChanged
    alt 未ログイン
        Layout-->>OS: /auth へ遷移
    else ログイン済み
        Layout->>Household: getCachedHouseholdId()（ローカルキャッシュのみ）
        alt キャッシュに有効な世帯メンバーあり
            Layout->>DB: initFirestore(householdId)（カテゴリもキャッシュ先見）
            Layout-->>OS: /(tabs) を即時描画
            par バックグラウンド再検証
                Layout->>Household: getHouseholdId()（サーバー確認）
                Household->>Firestore: users/{uid} と members/{uid} を確認
                opt サーバー確定で解除済み（null）
                    Layout-->>OS: キャッシュ破棄して /household へ遷移
                end
            end
        else キャッシュなし（初回・キャッシュ欠損）
            Layout-->>OS: StartupStatusView（確認中・電波案内）を表示
            Layout->>Household: getHouseholdId()（再試行あり）
            Household->>Firestore: users/{uid} と members/{uid} を確認
            alt 世帯未所属/解除済み
                Layout-->>OS: /household へ遷移
            else 有効な世帯メンバー
                Layout->>DB: initFirestore(householdId)
                DB->>Firestore: 未投入ならデフォルトカテゴリ・内訳・口座を冪等作成
                Layout-->>OS: /(tabs) へ遷移
            else 通信失敗（再試行上限到達）
                Layout-->>OS: StartupStatusView（エラー・再試行ボタン）を表示
            end
        end
    end
```

> **重要**: `lib/database.ts` / `expo-sqlite` は撤去済み。Firestore初期化は認証・世帯確認後に `initFirestore()` で行う。

---

## CSV出力フロー

```mermaid
sequenceDiagram
    participant User as ユーザー
    participant Settings as settings.tsx
    participant CSV as csvExport.ts
    participant DB as firestore.ts
    participant FS as expo-file-system
    participant Share as expo-sharing

    User->>Settings: CSV出力ボタンをタップ
    Settings->>CSV: exportCSV()
    CSV->>DB: getAllTransactions()
    DB-->>CSV: Transaction[]
    CSV->>CSV: BOM付きUTF-8に変換
    CSV->>FS: writeAsStringAsync(path, csv)
    CSV->>Share: shareAsync(path)
    Share-->>User: 共有シート表示
```

---

## Phase 3: Firebase同期

```mermaid
sequenceDiagram
    participant A as デバイスA（夫）
    participant Firestore as Cloud Firestore
    participant B as デバイスB（妻）

    A->>Firestore: 収支を記録（addDoc）
    Note over Firestore: serverTimestamp()でupdatedAt付与
    Firestore-->>B: onSnapshotリスナーでリアルタイム通知
    B-->>B: UI自動更新
    Note over A,B: 同一レコード同時更新時はlast-write-wins
```

- **同期方式**: マスタ/世帯設定は Cloud Firestore リアルタイムリスナー（`onSnapshot`）。履歴・集計の取引読み取りは大量データ対策として `.get()` + Firestore SDK ローカルキャッシュ + `meta/dataVersion` マーカーで更新判定する
- **オフライン**: Firestore内蔵のオフライン永続化で自動対応
- **認証**: Apple Sign-In + Firebase Auth
- **世帯共有**: 招待コード方式（新規発行は10文字、CSPRNG生成）で家族が同一世帯に参加
- **権限モデル**: 世帯メンバーは全員対等。オーナー/管理者ロールは導入しない。`createdBy` は作成記録であり権限判定には使わない（メンバー解除・招待コード再発行・全データ削除は全メンバーが等しく実行可能）
- **競合解決**: `serverTimestamp()` による last-write-wins
- **実装要件**: expo-dev-client + React Native Firebase + EAS Build

---

## ファイルツリー

詳細なファイル単位の役割はコードを正とし、ここでは主要ディレクトリの責務だけを示す。

```text
moneyplanner/
├── app/                     # expo-routerのルート（auth, household, (tabs)/...、dev-ui-preview）
├── lib/                     # ドメインロジック（Firestore CRUD、認証、世帯、集計、CSV、入力検証など）
├── components/              # 再利用UIコンポーネント（TransactionEditor、MoneyInputModal等）
├── constants/               # カラーパレット、固定値
├── hooks/                   # useFirestore（リアルタイムリスナー）、取引キャッシュリーダー、useColorScheme等
├── assets/                  # フォント、アイコン
├── firestore.rules          # Firestore Security Rules
├── firestore.rules.test.ts  # Rules エミュレータテスト
├── firebase.json            # Firestore Emulator設定
├── app.config.js            # EAS secret から GoogleService-Info.plist 注入
├── eas.json                 # EAS Build プロファイル（development/preview/production）
├── README.md                # 利用者・リリース向けの概要、公開情報、ライセンス
├── PLAN.md                  # 進捗とタスク
├── ARCHITECTURE.md          # このファイル
└── docs/
    ├── development.md       # 開発文書の入口、技術スタック、提供状況
    └── development-setup.md # ローカルPCとCodespacesのセットアップ
```

主要モジュールの責務:

| ディレクトリ/ファイル                                      | 責務                                                                       |
| ---------------------------------------------------------- | -------------------------------------------------------------------------- |
| `lib/firestore.ts`                                         | Firestore CRUD 全体（取引/カテゴリ/口座/予算/世帯設定）と型定義の中心      |
| `lib/auth.ts`                                              | Firebase Auth + Apple Sign-In                                              |
| `lib/household.ts`                                         | 世帯作成・招待コード・参加リクエスト・メンバー管理                         |
| `lib/summaryAggregation.ts`                                | 月次/年次集計・予算進捗の純関数集計ロジック                                |
| `lib/csvExport.ts`                                         | CSV生成・共有                                                              |
| `lib/csvImport.ts`                                         | CSV取り込み（検証は `csvImportParse.ts`、マスタ解決は Resolve に分離）     |
| `lib/csvImportIap.ts`                                      | CSVインポートIAPの購入/復元（expo-iap。判定は `csvImportPurchaseGate.ts`） |
| `lib/inviteQr.ts`                                          | 招待コードQRの行列生成（純JS）とスキャン結果の検証                         |
| `components/InviteQrCode.tsx` / `InviteQrScanner.tsx`      | 招待QRの表示（Viewグリッド描画）と読み取り（expo-camera、遅延ロード）      |
| `lib/historySearch.ts`                                     | 履歴フィルタリング条件                                                     |
| `lib/historySearchOptions.ts`                              | 履歴検索パネルのカテゴリ/内訳/口座/お店候補生成                            |
| `lib/historyFutureVisibility.ts`                           | 履歴一覧の日付上限判定（既定は当日まで。純関数）                           |
| `lib/historyDisplayPreference.ts`                          | 履歴の表示設定を端末ローカルへ保存（形式は `historyDisplayPreferenceFormat.ts`） |
| `hooks/useHistoryDisplayPreference.tsx`                    | 履歴の表示設定の共有（履歴タブと設定タブで同期）                           |
| `lib/moneyInput.ts`                                        | 金額入力の正規化・四則演算評価                                             |
| `lib/readFreshness.ts`                                     | スコープの版・件数からサーバー再読込の要否を判定（純関数）                 |
| `lib/scopeVersionStore.ts`                                 | スコープごとの「最後にサーバー全件読みした版と件数」を端末へ永続化         |
| `lib/transactionReadPlan.ts`                               | 読み取り順序・空状態・集計の表示可否の判定（純関数）                       |
| `lib/localWriteEpoch.ts`                                   | 端末自身の書き込みを追跡し、古いメモリキャッシュの使用を防ぐ               |
| `lib/transactionListIdentity.ts`                           | 取引リストの内容一致判定（不要な再描画の抑止）                             |
| `lib/readTimeout.ts`                                       | サーバー読み取りの待ち時間上限（オフライン時の固着回避）                   |
| `lib/pendingWrite.ts`                                      | 書き込みackの待ち時間上限（オフライン時の固着回避）                        |
| `hooks/useFirestore.ts`                                    | Firestore リアルタイム購読 + fromCache メタデータ                          |
| `hooks/useCachedTransactions.ts`                           | 集計・カレンダー向けの取引キャッシュ読み取り（キャッシュ先出し）           |
| `hooks/usePaginatedTransactions.ts`                        | 履歴リスト/検索向けの取引読み取り（キャッシュ先出し・差分読み）            |
| `hooks/useCachedStoreOptions.ts`                           | 取引キャッシュ由来のお店候補                                               |
| `components/TransactionEditor.tsx`                         | 記録/履歴編集の共通フォーム                                                |
| `components/MoneyInputModal.tsx` / `NumericInputModal.tsx` | 金額・数値入力モーダル（共通部品）                                         |
| `components/HistorySearchPanel.tsx`                        | 履歴の検索条件パネル                                                       |
| `components/ProgressOverlay.tsx`                           | 重い処理用の進捗オーバーレイ（CSV取り込み等。件数表示/不明の2モード）      |

---

## 技術スタック

| 用途           | パッケージ                                          | バージョン                 |
| -------------- | --------------------------------------------------- | -------------------------- |
| フレームワーク | Expo                                                | ~58.1.5                    |
| UI             | React Native                                        | 0.88.2                     |
| ルーティング   | expo-router                                         | ~58.1.2                    |
| DB             | Cloud Firestore                                     | 世帯単位のリアルタイム同期 |
| 認証           | Apple Sign-In + Firebase Auth                       | 世帯共有                   |
| Firebase       | @react-native-firebase/app/auth/firestore/app-check | ^27.2.0（ネイティブSDK）   |
| ビルド         | expo-dev-client + EAS Build / TestFlight            | iOS実機検証                |
| CSV出力        | expo-file-system                                    | ~58.0.18                   |
| 共有           | expo-sharing                                        | ~58.0.25                   |
| 課金           | expo-iap（非消耗型IAP: CSVインポート解放）          | ^6.8.0                     |
| 招待QR         | expo-camera（読み取り）/ qrcode-generator（生成）   | ~58.0.15 / ^2.0.4          |
| 日付入力       | @react-native-community/datetimepicker              | 9.2.1                      |
| アニメーション | react-native-reanimated                             | 4.7.1                      |

## NANBO Importer
[設計判断](docs/decisions/standalone-importer.md)。単体HTMLで稼働し、本体との接点はUTF-8の9列CSVのみ。AIへは利用者が直接添付し、登録用の共通指示でAIから直接CSVを受け取る。任意の確認画面は9列CSVのファイル・本文と従来のJSON配列に対応。
Gemini用の site/importer/SKILL.md は固定ファイルとして配布し、本文と共通指示の一致をテストする。
