#!/usr/bin/env python3
"""PR にスクリーンショットを貼る CLI。ブラウザ拡張 (../extension) と組で使う。

subcommands:
  paste   画像を PR 本文に貼る (既定)
            1. 画像と PR の URL を 127.0.0.1:47321 で配信する
            2. Chrome に `<PR URL>#pr-screenshots-run` を開かせて拡張を起こす (--no-kick なら拡張の 30 秒ごとの確認を待つ)
            3. 拡張が画像を GitHub の添付 (user-attachments) にアップロードし、URL を返す
            4. `gh pr edit` で本文のマーカー区間に書き込む
  reload  Chrome の拡張を読み込み直す (拡張のファイルを変えたあとに使う)。読み込み直した拡張の版を表示する

GitHub へのログインはブラウザにあるものを使い、本文の更新は gh の認証を使う。ここでは認証情報を扱わない。

usage:
  pr_shots.py paste --pr 51574 --dir tmp/screenshots [--caption 01_a.png=見出し] [--no-edit] [--no-kick]
  pr_shots.py reload
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import re
import secrets
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PORT = 47321
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".gif", ".webp"}
START = "<!-- pr-screenshots:start -->"
END = "<!-- pr-screenshots:end -->"
RUN_HASH = "#pr-screenshots-run"
RELOAD_URL = "https://github.com/#pr-screenshots-reload"


def run_gh(args: list[str], stdin: str | None = None) -> str:
    result = subprocess.run(["gh", *args], input=stdin, capture_output=True, text=True)
    if result.returncode != 0:
        sys.exit(f"gh {' '.join(args)} failed: {result.stderr.strip()}")
    return result.stdout


def open_in_chrome(url: str) -> None:
    """Chrome にタブを開かせて拡張を起こす。-g で前面には出さない。"""
    result = subprocess.run(["open", "-g", "-a", "Google Chrome", url], capture_output=True, text=True)
    if result.returncode != 0:
        print(f"[server] could not open Chrome ({result.stderr.strip()}); waiting for the extension's poll", flush=True)


def extension_build() -> str | None:
    """ディスク上の拡張の BUILD。走っている拡張と違えば、拡張が自分を再読み込みする。"""
    source = Path(__file__).resolve().parent.parent / "extension" / "background.js"
    match = re.search(r"const BUILD = '([^']+)'", source.read_text()) if source.exists() else None
    return match.group(1) if match else None


def default_caption(name: str) -> str:
    stem = Path(name).stem
    stem = re.sub(r"^\d+[_-]", "", stem)
    return stem.replace("_", " ").replace("-", " ")


def build_block(images: list[dict]) -> str:
    lines = [START, ""]
    for image in images:
        lines.append(f"**{image['caption']}**")
        lines.append("")
        lines.append(f'<img width="900" alt="{image["caption"]}" src="{image["url"]}">')
        lines.append("")
    lines.append(END)
    return "\n".join(lines)


def insert_block(body: str, block: str) -> str:
    """マーカー区間があれば置き換え、無ければ末尾の Claude Code の署名の前 (無ければ末尾) に足す。"""
    pattern = re.compile(re.escape(START) + r".*?" + re.escape(END), re.S)
    if pattern.search(body):
        return pattern.sub(lambda _: block, body)
    signature = "🤖 Generated with"
    index = body.rfind(signature)
    section = "## スクリーンショット（画像）\n\n" + block + "\n\n"
    if index >= 0:
        return body[:index] + section + body[index:]
    return body.rstrip() + "\n\n" + section


class Server:
    """拡張とやりとりするローカルサーバー。manifest を配り、ログと結果を受け取る。"""

    def __init__(self, manifest: dict, files: dict[str, Path]):
        self.manifest = manifest
        self.files = files
        self.result: dict = {}
        self.result_event = threading.Event()
        self.log_lines: list[str] = []
        self.log_event = threading.Event()
        self.seen_poll = False
        outer = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *_):
                pass

            def _send(self, code: int, body: bytes, content_type: str = "application/json") -> None:
                self.send_response(code)
                self.send_header("Content-Type", content_type)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def do_GET(self):
                if self.path == "/manifest.json":
                    if not outer.seen_poll:
                        print("[server] extension fetched manifest", flush=True)
                        outer.seen_poll = True
                    self._send(200, json.dumps(outer.manifest).encode())
                elif self.path.startswith("/files/") and self.path[7:] in outer.files:
                    path = outer.files[self.path[7:]]
                    self._send(200, path.read_bytes(), mimetypes.guess_type(path.name)[0] or "application/octet-stream")
                else:
                    self._send(404, b"{}")

            def do_POST(self):
                length = int(self.headers.get("Content-Length") or 0)
                try:
                    payload = json.loads(self.rfile.read(length) or b"{}")
                except json.JSONDecodeError:
                    self._send(400, b'{"error":"invalid json"}')
                    return
                if self.path == "/log":
                    # 拡張のログ。DevTools を開かなくても、ここ (サーバーの出力) で拡張の動きと失敗を追える
                    line = f"[extension] {payload.get('level', 'info')}: {payload.get('message', '')}"
                    print(line, flush=True)
                    outer.log_lines.append(line)
                    outer.log_event.set()
                    self._send(200, b"{}")
                elif self.path == "/result":
                    # manifest を読めた拡張だけが nonce を知っている (他サイトは CORS で manifest を読めない)
                    if payload.get("nonce") != outer.manifest["nonce"]:
                        self._send(403, b'{"error":"bad nonce"}')
                        return
                    outer.result.update(payload)
                    self._send(200, b'{"ok":true}')
                    outer.result_event.set()
                else:
                    self._send(404, b"{}")

        self.httpd = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)

    def __enter__(self):
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
        return self

    def __exit__(self, *_):
        self.httpd.shutdown()


def cmd_paste(args: argparse.Namespace) -> None:
    directory = Path(args.dir).expanduser().resolve()
    files = sorted(p for p in directory.iterdir() if p.suffix.lower() in IMAGE_EXTS)
    if not files:
        sys.exit(f"no images in {directory}")
    captions = dict(item.partition("=")[::2] for item in args.caption)
    pr_url = run_gh(["pr", "view", args.pr, "--json", "url", "-q", ".url"]).strip()

    manifest = {
        "mode": "paste",
        "pr_url": pr_url,
        "nonce": secrets.token_urlsafe(16),
        "extension_build": extension_build(),
        "files": [
            {
                "name": p.name,
                "caption": captions.get(p.name) or default_caption(p.name),
                "type": mimetypes.guess_type(p.name)[0] or "application/octet-stream",
            }
            for p in files
        ],
    }
    with Server(manifest, {p.name: p for p in files}) as server:
        print(f"serving {len(files)} images for {pr_url} on http://127.0.0.1:{PORT}", flush=True)
        if args.no_kick:
            print("拡張の確認 (30 秒ごと) を待ちます。", flush=True)
        else:
            open_in_chrome(pr_url + RUN_HASH)
            print("Chrome に PR を開かせました。拡張が添付します。", flush=True)
        if not server.result_event.wait(args.timeout):
            sys.exit("timed out waiting for the extension")
        received = server.result

    if received.get("error"):
        sys.exit(f"extension failed: {received['error']}")
    urls = {item["name"]: item["url"] for item in received.get("images", [])}
    missing = [f["name"] for f in manifest["files"] if f["name"] not in urls]
    if missing:
        sys.exit(f"upload failed for: {', '.join(missing)}")
    block = build_block([{"caption": f["caption"], "url": urls[f["name"]]} for f in manifest["files"]])

    if args.no_edit:
        print(block)
        return
    body = run_gh(["pr", "view", pr_url, "--json", "body", "-q", ".body"])
    run_gh(["pr", "edit", pr_url, "--body-file", "-"], stdin=insert_block(body, block))
    print(f"updated {pr_url} with {len(urls)} images")


def cmd_reload(args: argparse.Namespace) -> None:
    expected = extension_build()
    # 仕事の無い manifest を配る。読み込み直した拡張は起動時に `started build X` をログに送ってくる
    manifest = {"mode": "ping", "nonce": secrets.token_urlsafe(16), "extension_build": expected, "files": []}
    with Server(manifest, {}) as server:
        open_in_chrome(RELOAD_URL)
        print(f"Chrome の拡張に再読み込みを依頼しました (期待する版: {expected})", flush=True)
        deadline = threading.Event()
        threading.Timer(args.timeout, deadline.set).start()
        while not deadline.is_set():
            server.log_event.wait(1)
            server.log_event.clear()
            started = [line for line in server.log_lines if "started build" in line]
            if started:
                build = started[-1].rsplit("started build", 1)[1].strip()
                if build == expected:
                    print(f"reloaded: build {build}")
                    deadline.set()
                    return
    sys.exit("拡張から応答がありませんでした。Chrome が起動しているか、拡張が有効かを確認してください")


def main() -> None:
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command")

    paste = sub.add_parser("paste", help="画像を PR 本文に貼る")
    paste.add_argument("--pr", required=True, help="PR 番号または URL (gh が解決できる形)")
    paste.add_argument("--dir", required=True, help="画像のディレクトリ")
    paste.add_argument("--caption", action="append", default=[], help="file=見出し (複数可)")
    paste.add_argument("--no-edit", action="store_true", help="本文を更新せず Markdown を出力するだけ")
    paste.add_argument("--no-kick", action="store_true", help="Chrome を開かず、拡張の 30 秒ごとの確認を待つ")
    paste.add_argument("--timeout", type=int, default=600, help="拡張からの結果を待つ秒数")

    reload = sub.add_parser("reload", help="Chrome の拡張を読み込み直す")
    reload.add_argument("--timeout", type=int, default=30)

    argv = sys.argv[1:]
    if argv and argv[0].startswith("--"):  # 旧形式 (subcommand なし) は paste として扱う
        argv = ["paste", *argv]
    args = parser.parse_args(argv)
    if args.command == "reload":
        cmd_reload(args)
    elif args.command == "paste":
        cmd_paste(args)
    else:
        parser.print_help()


if __name__ == "__main__":
    main()
