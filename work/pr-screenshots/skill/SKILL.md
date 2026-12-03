---
name: pr-screenshots
description: ローカルのスクリーンショットを GitHub の PR 本文に画像として貼る。CLI から Chrome の拡張を起こし、ログイン済みのブラウザで GitHub の添付 (user-attachments) にアップロードする。「スクショを PR に貼って」で使う。
argument-hint: "<PR番号> <画像ディレクトリ>"
---

# PR Screenshots

GitHub には PR に画像を添付する公式 API が無い。そこで、ユーザーがログインしている Chrome に拡張を入れておき、画像のアップロードだけをブラウザにやらせる。本文の更新は `gh` で行う。リポジトリにブランチや画像ファイルは残らない。ユーザーの操作は要らない。

構成:

- `scripts/pr_shots.py`: CLI。`paste` と `reload` の 2 つのサブコマンドを持つ
- `extension/`: Chrome 拡張 (MV3)。CLI の合図で動くほか、30 秒ごとに CLI のサーバーを見に行く。PR 画面右下の「スクショを貼る」ボタンでも動く

CLI はローカルのポート (`127.0.0.1:47321`) を開き、`open` で Chrome にタブを開かせるので、sandbox ではなく通常の権限で実行する。

## 初回だけ (ユーザーが行う)

1. Chrome で `chrome://extensions` を開き、右上の「デベロッパーモード」をオンにする
2. 「パッケージ化されていない拡張機能を読み込む」で `~/.claude/skills/pr-screenshots/extension` を選ぶ

以降、拡張を変えても `reload` サブコマンドで読み込み直せるので、ユーザーの操作は要らない。

## 画像を貼る

1. 画像をそろえる。ファイル名の順がそのまま本文の並び順になる (`01_...png` のように番号を付ける)
2. バックグラウンドで実行する

   ```bash
   python3 ~/.claude/skills/pr-screenshots/scripts/pr_shots.py paste \
     --pr <PR番号> --dir <画像ディレクトリ> \
     --caption 01_select_source.png=サービス選択 --caption 02_form.png=新規作成
   ```

   - CLI が Chrome に `<PR URL>#pr-screenshots-run` を開かせ、拡張がそのタブで画像を PR 下部のコメント欄に添付し、URL を返す。コメント欄は元に戻すので、コメントは投稿されない。タブは終わったら閉じる
   - `--caption` を省いたファイルは、ファイル名から見出しを作る (先頭の番号を外し、`_` を空白にする)
   - 本文を変えずに Markdown だけ欲しいときは `--no-edit`
   - Chrome にタブを開かせたくないときは `--no-kick` (拡張の 30 秒ごとの確認を待つ)
3. CLI が本文の `<!-- pr-screenshots:start -->` 〜 `<!-- pr-screenshots:end -->` を画像で置き換える。マーカーが無ければ「スクリーンショット（画像）」の節を作り、署名 (`🤖 Generated with`) の前に足す。2 回目以降は同じ区間を置き換える
4. 出力の `updated <PR URL> with N images` を確かめ、PR の URL をユーザーに伝える

## 拡張を読み込み直す

`extension/` を変えたときは、`background.js` の `BUILD` を上げてから実行する。

```bash
python3 ~/.claude/skills/pr-screenshots/scripts/pr_shots.py reload
```

CLI が Chrome に `https://github.com/#pr-screenshots-reload` を開かせ、拡張がそのタブを閉じて自分を読み込み直す。読み込み直した拡張の版が `BUILD` と一致すれば `reloaded: build ...` と出る。`paste` のときも、拡張は CLI が知らせる `BUILD` と自分の版が違えば読み込み直す。

## うまくいかないとき

拡張は自分の動きとエラーを CLI に送る。CLI の出力の `[extension] ...` と `[server] ...` の行を読む。

- `[server] extension fetched manifest` が出ない: 拡張がサーバーに来ていない。Chrome が起動しているか、拡張が有効かを確認する。`reload` を実行する
- `extension failed: ...`: 拡張の中で失敗した。メッセージに原因 (タブの URL や注入のエラー) が入る
- 「コメント欄が見つかりません」「アップロードできませんでした」: GitHub の画面構成が変わった可能性がある。`extension/content.js` の `findCommentBox` / `findFileInput` を、その時点の DOM に合わせて直す
- 同じサーバー (同じ nonce) の仕事は 1 回しか試さない。失敗したら CLI を実行し直す
