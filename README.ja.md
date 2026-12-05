# RecordDog

[English](README.md) | 日本語

作業時間を記録するデスクトップアプリです。ボタンで手動で開始・停止するほか、指定したアプリが起動している間だけ自動で記録することもできます。

[Tauri 2](https://tauri.app/)、React、SQLite で作られています。データはすべて手元の PC に保存されます。

## 機能

- **手動記録**: タスクの説明を入れて記録を開始・停止できます。複数の記録を同時に進められ、それぞれの経過時間が LCD 風の表示に出ます。
- **自動記録**: プロセス設定（実行ファイルのパスやウィンドウタイトルの部分一致）を登録しておくと、該当するウィンドウが現れたときに記録を開始し、消えたときに停止します。確認は 3 秒ごとに行います。
- **カテゴリ**: プロセス設定や記録を、色分けしたカテゴリでまとめられます。
- **記録の閲覧**
  - 週ごとの表示（日別の合計と週の合計）
  - カテゴリ別の集計
  - 1 日のタイムライン（表示する時間帯は変更可能）
  - 記録の手動追加・削除
  - 1 か月分の記録を CSV で出力
- **システムトレイ**: ウィンドウを閉じてもトレイに常駐し、記録中はトレイアイコンが変わります。
- **自動起動**: ログイン時に起動させることができます。オンにすると自動記録もオンになります。

## 対応 OS

| OS | 状況 |
| --- | --- |
| Windows | 対応 |
| macOS | 対応。ウィンドウタイトルで判定するには「**画面収録**」の権限が必要です。 |
| Linux | 未検証。ウィンドウの列挙が未実装のため、自動記録は動かない可能性があります。 |

## 開発

### 必要なもの

- [Node.js](https://nodejs.org/) 24
- [pnpm](https://pnpm.io/) 10
- [Rust](https://www.rust-lang.org/) と、OS ごとの [Tauri の前提条件](https://tauri.app/start/prerequisites/)

### コマンド

```bash
pnpm install          # 依存パッケージのインストール
pnpm tauri dev        # 開発モードでアプリを起動
pnpm tauri build      # インストーラー / アプリバンドルをビルド
pnpm test             # ユニットテスト (Vitest)
pnpm exec tsc --noEmit  # 型チェック
```

`pnpm dev` と `pnpm build` の前に、サードパーティのライセンス文が `public/generated/licenses.txt` に生成されます。ライセンスダイアログの先頭に文言を足したいときは `src/assets/license-header.txt` を編集してください。

### データの保存場所

記録は SQLite データベース（`record_dog.db`）に、オプションは `settings.json` に保存されます。どちらも OS のアプリデータ用ディレクトリにあります。

- macOS: `~/Library/Application Support/com.curiodriven.record-dog`
- Windows: `%APPDATA%\com.curiodriven.record-dog`

ログはオプション画面から開けます。

## プライバシー

RecordDog はデータを外部に送信しません。詳しくは [PRIVACY_POLICY.md](PRIVACY_POLICY.md)（英語）をご覧ください。

## クレジット

- アプリアイコン: [ICOOON MONO](https://icooon-mono.com/13023-%e3%82%b4%e3%83%bc%e3%83%ab%e3%83%87%e3%83%b3%e3%83%ac%e3%83%88%e3%83%aa%e3%83%90%e3%83%bc%e3%81%ae%e3%83%94%e3%82%af%e3%83%882/) の TopeconHeroes さんによるアイコンを加工して使用しています。記録中アイコンの元データは `icon-recording.pdn`、書き出した PNG は `src-tauri/icons` にあります。
- タイマーのフォント: けしかん（keshikan）さんの [DSEG](https://www.keshikan.net/fonts.html)。SIL Open Font License 1.1 のもとで使用しています。
