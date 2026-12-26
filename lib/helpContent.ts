export type HelpItem = {
  id: string;
  question: string;
  body: string[];
  tip?: string;
};

export type HelpSection = {
  id: string;
  title: string;
  badge?: string;
  watchOnly?: boolean;
  items: HelpItem[];
};

export const SUPPORT_URL = "https://github.com/minoru365/moneyplanner/issues";

const ALL_HELP_SECTIONS: readonly HelpSection[] = [
  {
    id: "basics",
    title: "基本の使い方",
    items: [
      {
        id: "basics-record",
        question: "支出や収入を記録する",
        body: [
          "「記録」タブで支出／収入を選び、金額・カテゴリ・口座を入力して「保存する」を押します。",
          "内訳・お店・メモは必要なときだけ入力できます。よく使うお店は過去の履歴から候補に表示されます。",
          "金額には実際に支払った円を入力し、使ったポイントは「P」から別に記録します。全額ポイント払いは金額を0円にできます。ポイントは口座残高や予算に影響しません。",
        ],
      },
      {
        id: "basics-offline",
        question: "電波が無い場所でも記録できる？",
        body: [
          "はい。オフラインのときも端末に一時保存され、通信が戻ると自動で同期されます。",
        ],
      },
      {
        id: "basics-balance",
        question: "口座残高はどう計算される？",
        body: [
          "口座の残高は「設定した残高 ＋ 記録・編集・削除による増減」で維持されます。",
          "実際の残高とずれたときは「設定」→「口座」から残高を直接合わせられます。",
        ],
      },
    ],
  },
  {
    id: "history-summary",
    title: "履歴と集計",
    items: [
      {
        id: "history-search-edit",
        question: "記録を探す・直す・消す",
        body: [
          "「履歴」タブで月ごとの明細を確認できます。上部の検索からキーワード・カテゴリ・口座・お店で絞り込めます。",
          "口座の色は「設定」の「履歴の口座表示」で確認できます。年次集計の金額やポイントをタップすると、その条件の履歴が開きます。",
          "明細をタップすると内容を編集したり、削除したりできます。",
        ],
      },
      {
        id: "summary-budget",
        question: "集計や予算を見る",
        body: [
          "「集計」タブではカテゴリごとの合計や割合を確認できます。",
          "「設定」でカテゴリ別の月間予算を入れておくと、記録時に予算注意・予算超過をお知らせします。",
        ],
      },
    ],
  },
  {
    id: "household",
    title: "家族（世帯）で共有する",
    items: [
      {
        id: "household-invite",
        question: "家族を招待する・参加する",
        body: [
          "「設定」タブの世帯メニューから招待コードまたはQRコードを発行できます。",
          "参加する側はコードを入力するかカメラで読み取るだけで、同じ家計簿を共有できます。",
        ],
      },
      {
        id: "household-privacy",
        question: "データの分離と安心設計",
        body: [
          "家計簿データは世帯単位で分離されており、同じ世帯のメンバーだけが閲覧・記録できます。",
        ],
      },
    ],
  },
  {
    id: "settings-data",
    title: "設定とデータ管理",
    items: [
      {
        id: "settings-masters",
        question: "口座・カテゴリ・内訳・テーマを変える",
        body: [
          "「設定」タブから口座・カテゴリ・内訳・予算の追加や編集ができます。",
          "配色テーマ（ピオニー／ラベンダー）とライト／ダーク表示も切り替えられます。",
        ],
      },
      {
        id: "settings-csv",
        question: "CSVで書き出す・取り込む",
        body: [
          "「設定」タブから家計簿データをCSV形式で出力・取り込みできます。バックアップや他サービスからの移行に使えます。",
          "ポイントを復元するときは9列形式を選んでください。旧版用の8列形式はポイントをメモに記載します。従来の7列と8列も取り込めます。同じファイルを繰り返し取り込むと記録が重複します。",
        ],
      },
    ],
  },
  {
    id: "siri-watch",
    title: "Siri・Apple Watch で記録する",
    badge: "検証中",
    watchOnly: true,
    items: [
      {
        id: "siri-voice",
        question: "Siriに話しかけて記録する（iPhone / Watch）",
        body: [
          "「Siri、なんぼで家計簿」と話しかけると「何にいくら使いましたか？」と尋ねられます。",
          "「ローソンで800円」「昼飯で1200円」のように答えると、金額やカテゴリを推測した確認画面が開きます。内容を見て保存してください（自動保存はされません）。",
        ],
        tip: "「記録して」「入力して」は標準のメモアプリに反応しやすいため、「なんぼで家計簿」が一番安定します。",
      },
      {
        id: "watch-standalone",
        question: "Apple Watchだけで記録する",
        body: [
          "初回にiPhoneでNANBOを開いて口座・カテゴリを連携しておけば、iPhoneが近くに無いときもWatchの「手入力」やWatchのSiriで記録できます。",
          "保存した記録はWatchに一時保管され、再接続後にiPhoneでNANBOを開くと自動で同期されます。",
        ],
      },
      {
        id: "watch-shortcut-face",
        question: "Apple Watchの文字盤にアイコンを置く",
        body: [
          "Apple Watchの文字盤を長押し→「編集」→コンプリケーション一覧から「NANBO」を選ぶと、文字盤からタップ1回で開けます。",
          "ショートカット経由で置きたい場合は、iPhoneの「ショートカット」アプリで「NANBO: 家計簿をつける」を作成し、情報（i）から「Apple Watchに表示」をオンにしてください。",
        ],
      },
      {
        id: "siri-troubleshoot",
        question: "Siriがうまく反応しないときは",
        body: [
          "アップデート直後は登録に少し時間がかかることがあります。一度NANBOアプリを開いてから再度お試しください。",
          "iPhoneの「ショートカット」アプリ→「Appショートカット」にNANBOが表示されているかも確認できます。",
        ],
      },
    ],
  },
];

export function getHelpSections(options: {
  includeWatchAndSiri: boolean;
}): HelpSection[] {
  return ALL_HELP_SECTIONS.filter(
    (section) => !section.watchOnly || options.includeWatchAndSiri,
  ).map((section) => ({
    ...section,
    items: section.items.map((item) => ({ ...item, body: [...item.body] })),
  }));
}
