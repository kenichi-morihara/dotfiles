#!/usr/bin/env bash
# Link the pr-screenshots Claude Code skill (CLI + Chrome extension) into ~/.claude/skills.
set -euo pipefail

CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/dotfiles"
PROFILE_FILE="$CONFIG_DIR/profile"
SOURCE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/skill"
SKILLS_DIR="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/skills"
DEST="$SKILLS_DIR/pr-screenshots"

profile="$(cat "$PROFILE_FILE" 2>/dev/null || true)"
case "$profile" in
  work | work/*) ;;
  *)
    echo "pr-screenshots の導入は会社用 profile 専用です（現在: ${profile:-未選択}）。make profile-select で会社用を選んでください。" >&2
    exit 1
    ;;
esac

mkdir -p "$SKILLS_DIR"
# 手で置いた実体のディレクトリは消さずに退避する（chrome://extensions が読み込んでいるパスはこのリンクで引き継ぐ）
if [ -e "$DEST" ] && [ ! -L "$DEST" ]; then
  retired="$CONFIG_DIR/pr-screenshots-retired.$(date +%Y%m%d%H%M%S)"
  mkdir -p "$CONFIG_DIR"
  mv "$DEST" "$retired"
  echo "既存の $DEST を $retired に退避しました。"
fi
ln -sfn "$SOURCE" "$DEST"
echo "$DEST -> $SOURCE"

cat <<EOF

Chrome の拡張がまだ入っていなければ、chrome://extensions でデベロッパーモードをオンにし、
「パッケージ化されていない拡張機能を読み込む」で次のディレクトリを選んでください。
  $DEST/extension
入っていれば、次のコマンドで読み込み直せます。
  python3 $DEST/scripts/pr_shots.py reload
EOF
