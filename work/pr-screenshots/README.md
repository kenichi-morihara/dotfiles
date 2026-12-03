# pr-screenshots（会社用）

Claude Code からローカルのスクリーンショットを GitHub の PR 本文に貼るための skill です。CLI（`skill/scripts/pr_shots.py`）と Chrome 拡張（`skill/extension/`）の組で動きます。

GitHub には PR に画像を添付する公式 API がありません。そこで、ログイン済みの Chrome に入れた拡張に画像のアップロード（user-attachments）だけを任せ、本文の更新は `gh` で行います。リポジトリにブランチや画像ファイルは残りません。`make apply` / `make setup` では導入されません。

## 手順

```sh
make profile-select NAME=work/<端末ID>   # 会社用 profile（未選択の場合）
make pr-screenshots-setup
```

`make pr-screenshots-setup` は `~/.claude/skills/pr-screenshots` をこのディレクトリの `skill/` へのシンボリックリンクにします。手で置いた実体のディレクトリがあれば `~/.config/dotfiles/pr-screenshots-retired.*` に退避します。リンク先は実行した checkout なので、消す予定の worktree ではなく普段の checkout で実行してください。

初回だけ、Chrome の `chrome://extensions` でデベロッパーモードをオンにし、「パッケージ化されていない拡張機能を読み込む」で `~/.claude/skills/pr-screenshots/extension` を選びます。以降は拡張を変えても `pr_shots.py reload` で読み込み直せます。

## 使い方

Claude Code に「スクショを PR に貼って」と頼むと、skill の手順（`skill/SKILL.md`）で次を実行します。

| 用途 | コマンド |
| --- | --- |
| 画像を PR 本文に貼る | `python3 ~/.claude/skills/pr-screenshots/scripts/pr_shots.py paste --pr <番号> --dir <画像ディレクトリ>` |
| 拡張を読み込み直す | `python3 ~/.claude/skills/pr-screenshots/scripts/pr_shots.py reload` |

CLI は `127.0.0.1:47321` で待ち受け、`open` で Chrome にタブを開かせて拡張を起こします。拡張は画像を PR 下部のコメント欄に添付して URL を返し（コメントは投稿しない）、CLI が本文の `<!-- pr-screenshots:start -->` 〜 `<!-- pr-screenshots:end -->` を置き換えます。

拡張を変えたら `skill/extension/background.js` の `BUILD` を上げてください。CLI が知らせる版と違えば、拡張が自分を読み込み直します。

## テスト

```sh
python3 -m unittest discover -s tests -p test_pr_screenshots.py
```
