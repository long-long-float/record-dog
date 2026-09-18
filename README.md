RecordDog
==============

`/Users/kazuki/Library/Application Support/com.curiodriven.record-dog`

## MCP サーバー

実行ファイルを `--mcp` 付きで起動すると、GUI を開かずに stdio の MCP サーバーとして動作します。
アプリと同じ SQLite データベースに直接書き込むため、アプリが起動していなくても使えます（初回だけアプリを一度起動してデータベースを作成しておく必要があります）。

提供するツール:

- `add_record`: 開始・終了時刻（RFC 3339）、説明、カテゴリ名を指定して記録を追加する
- `start_record`: 今から打刻を開始する（手動の打刻が進行中ならエラー）
- `stop_record`: 進行中の手動打刻を終了する（自動打刻の記録は対象外）

Claude Code への登録例:

```bash
claude mcp add record-dog -- /Applications/record-dog.app/Contents/MacOS/record-dog --mcp
```

Claude Desktop の `claude_desktop_config.json` の例:

```json
{
  "mcpServers": {
    "record-dog": {
      "command": "/Applications/record-dog.app/Contents/MacOS/record-dog",
      "args": ["--mcp"]
    }
  }
}
```

環境変数 `RECORD_DOG_DB_PATH` でデータベースファイルのパスを上書きできます（動作確認用）。

## アイコン

アイコンは https://icooon-mono.com/13023-%e3%82%b4%e3%83%bc%e3%83%ab%e3%83%87%e3%83%b3%e3%83%ac%e3%83%88%e3%83%aa%e3%83%90%e3%83%bc%e3%81%ae%e3%83%94%e3%82%af%e3%83%882/ を加工した

記録中のアイコンの元データは `icon-recording.pdn`, PNGエクスポートは `src-tauri/icons` に配置した。

## 時間フォント

https://www.keshikan.net/fonts.html
ライセンス表記が必要

## ライセンス表示

`pnpm build` の前にライセンステキストを `public/generated/licenses.txt` へ生成します。

ダイアログの先頭に任意の文言を追加したい場合は、`src/assets/license-header.txt` を編集してください。
