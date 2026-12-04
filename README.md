# Dotfiles

このリポジトリは、macOS・Linux・Windows に対応したdotfilesです。

## ディレクトリ構造

```text
.chezmoiroot                 # chezmoiの管理対象をhome/に限定
home/
  .chezmoi.toml.tmpl         # checkoutの場所をchezmoiに登録
  .chezmoiignore             # OSごとの配布対象
  .chezmoiscripts/           # 初回だけ既存設定を退避
  dot_zshrc.tmpl             # 共通シェルモジュールを読み込む入口
  dot_config/                # ~/.config/ に配布する設定
    karabiner/              # macOSのみ
    hypr/, omarchy/         # Linuxのみ
    windows/                # Windowsのみ
  dot_cursor/rules/         # ~/.cursor/rules/ に配布
scripts/
  common/                   # Zshモジュール、共通セットアップ
  macos/                    # Homebrew、macOS初期化
  linux/                    # Arch Linuxパッケージ導入
  windows/                  # Windows設定適用
  link.sh                   # 旧手順互換のchezmoi移行入口
```

設定ファイルはシンボリックリンクではなくchezmoiが配布する通常ファイルです。
パッケージはHomebrew/yay、言語ランタイムはmise、設定の配布はchezmoiが担当します。

## セットアップ手順

### Makefileからの操作

リポジトリのルートで `make` を実行すると、用途別の操作一覧を表示します。
macOS付属のmakeでも実行できます。

| 用途 | コマンド | 実行すること |
| --- | --- | --- |
| パッケージも含めて反映 | `make setup` | 選択profileのパッケージ → 設定 → ランタイム → repoと開発依存の導入 |
| 日常の設定反映 | `make apply` | ファイル → インストール済みアプリの設定を適用 |
| 反映状態の確認 | `make check` | ファイル・アプリ設定を変更せず検証 |
| 配布前の差分確認 | `make diff` | chezmoiのファイル差分を表示 |

新規Macは `make macos-init` → HomebrewのPATHとPython 3.11以上の準備 →
`make profile-select NAME=personal`（会社端末は `NAME=work/<端末ID>`）→
`make setup-plan` → `make setup` の順に進めます。
`make init` は既存設定を退避してファイルを配布し、chezmoiにcheckoutを登録する初回移行用で、
`make setup` にも含まれます。

profile 未選択なら単独の `packages` はcore構成が既定です。
`make setup PROFILE=core` / `make packages PROFILE=full` でパッケージ構成を上書きできます。
sudoのTouch ID設定は必要に応じて `make sudo-touchid` で行ってください。

個別操作は以下を使います。

- `make apply-files` / `make apply-apps`: ファイルだけ／アプリ設定だけを適用
- `make apply-system`: Dock・日本語入力・電源設定を適用（macOS、電源設定はsudoが必要）
- `make verify` / `make check-apps`: ファイルだけ／アプリ設定だけを検証
- `make packages-check`: パッケージの不足確認（`PROFILE=full` も指定可能）
- `make status` / `make dry-run`: 配布先の変更状況／ファイル配布のプレビュー
- `make sudo-touchid`: sudoのTouch IDを有効化
- `make runtimes` / `make shell-setup`: miseのランタイム導入／ログインシェル変更
- `make test`: テスト一式

`apply` はファイルの競合時に停止します。アプリ設定は未インストールならスキップし、
適用失敗があれば残りのアプリも処理して最後にエラーを返します。
`check` はアプリ設定も含みますが、パッケージやmacOSシステム設定は含みません。
システム設定の確認は `scripts/macos/defaults.sh check` で行えます。
`apply-system` とログインシェル変更は `setup` / `apply` とは別に実行します。ランタイム導入は `setup` に含みます。

### dotfiles の適用を取り消す

今の Mac に残っているバックアップは `make rollback-legacy` で確認できます。
`.backup` の連番には、以前の dotfiles が含まれることがあります。
例えば `.zshrc` は `diff -u ~/.zshrc ~/.zshrc.backup` と
`zsh -n ~/.zshrc.backup` で候補を確認できます。
復元する場合は、現行ファイルを別名で保存してから、確認済みの候補を戻してください。
開いているターミナルを残し、新しいウィンドウで zsh の起動と PATH を確認します。
既存バックアップがない設定の導入前の値は、導入前の別のバックアップが必要です。

今後の適用を記録する場合は、通常の操作を `make tracked ACTION=...` 経由で実行します。
初回の `macos-init` を含めて環境全体を戻す必要がある場合は、先に Time Machine で
バックアップを完了し、Homebrew、アプリ、ランタイム、開発用ディレクトリの保存先が
対象に含まれることを確認してください。
[Apple のバックアップ復元手順](https://support.apple.com/en-ie/102551)

```sh
make tracked ACTION=setup PROFILE=core
# 設定だけ試す場合は make tracked ACTION=apply
make rollback-plan RUN=表示された実行ID
make rollback RUN=表示された実行ID TARGET=.zshrc
# 全ファイルを対象にする場合は TARGET を省略
```

- 記録は `~/.local/state/dotfiles/rollback/` に保存します。設定ファイルの内容を含むため、共有時は必要な部分だけを取り出してください。適用・復元中は、別の適用操作や対象ファイルの編集を止めてください。
- 自動復元は、その実行で変更した chezmoi 配布先のファイル、リンク、ディレクトリのモードを対象にします。現在の状態が適用直後と違う項目は保留します。新規ディレクトリは空になった場合に削除します。復元した項目は chezmoi の適用記録からも外すので、次の `make apply` では確認なしに再適用されます。ACL・拡張属性・所有者は記録しません。親がシンボリックリンクの構成では記録前に停止するので、その構成では事前バックアップを使ってください。
- アプリ内設定と macOS 設定は JSON の `reference_before` / `reference_after` を参照して手動で戻します。`ACTION=apply-system` では Dock、Spotlight、電源などを記録します。Rectangle はショートカット、Nani は既存バックアップに含まれる項目、iTerm2 は変更されたプロファイルと既定プロファイルを照合します。Dock・電源・入力ソースは macOS のシステム設定で元の値に戻します。
- Homebrew、VS Code、ghq は確認できた追加候補を表示します。mise や npm は記録の前後を比較してください。削除する前に、現在の依存関係やリポジトリの作業内容を確認します。パッケージの更新、cask インストーラーの副作用、`run_once` スクリプトの実行記録と、それが作る `.backup` は自動復元の対象外です。取得できなかった記録は JSON の `status` または `unavailable` で確認できます。
- `make setup`、`make apply`、`chezmoi apply` を直接実行する場合、この復元記録は作られません。

### 1. リポジトリのクローン

```bash
ghq list --full-path  # 既存checkoutがあればそれを利用
ghq get github.com/kenichi-morihara/dotfiles
cd "$(ghq root)/github.com/kenichi-morihara/dotfiles"
```

### macOS: 設定配布前の準備

新規Macでは、先にCommand Line ToolsとHomebrew、シェルの依存ツールを導入します。
会社指定のアプリと重複しないよう `scripts/macos/.Brewfile` を確認してください。

```bash
scripts/macos/init.sh
# Command Line Toolsのインストールが開始された場合は、完了後に再実行

# HomebrewのPATHを現在のシェルに反映
if [ -x /opt/homebrew/bin/brew ]; then
  eval "$(/opt/homebrew/bin/brew shellenv)"
else
  eval "$(/usr/local/bin/brew shellenv)"
fi

# Homebrewインストーラーの案内に従い、shellenvを ~/.zprofile にも設定
scripts/macos/brew.sh --profile core
# 個人MacなどでGUIアプリや追加の開発ツールも入れる場合
# scripts/macos/brew.sh --profile full
```

`scripts/macos/brew.sh` の既定は全構成です。`core` は対話シェルとランタイムの
起動に使うCLI一式、`full` はGUIアプリ・エディタ拡張・追加開発ツールを含む
従来の全構成です。各プロファイルの不足確認は
`scripts/macos/brew.sh --profile core check` / `scripts/macos/brew.sh check` で行えます。
その他の引数も `brew bundle` に渡します。
パッケージの宣言・オプションは `scripts/macos/.Brewfile` が正です。
`.Brewfile.core` は分類だけを持ち、全構成から該当する宣言を読み込みます。
`brew bundle dump` による全構成の自動更新後も、この分類を維持します。

### 2. chezmoiで設定を配布する

macOSではcoreプロファイルにchezmoiが含まれます。先に個別導入する場合は
`command brew install chezmoi`、Arch Linuxでは `sudo pacman -S chezmoi` を使います。
初回移行の退避処理にはPython 3も必要です（macOSのCommand Line Tools導入後に利用可能）。
旧link.sh方式を利用中の場合は `scripts/link.sh` を実行してください。先に設定を安全に移行し、
chezmoiの登録を行うので、既存の `~/.config` が外部へのリンクでもそこへ設定を書き込みません。
新規HOMEでは次の手順を使えます。

```bash
chezmoi init --source "$PWD"
chezmoi diff
chezmoi apply
```

初回の `apply` は、既存の管理対象ファイルを `.backup`、既存なら `.backup.1` 以降に
退避してから配布します。既存ディレクトリの無関係なファイルは保持し、ディレクトリの
シンボリックリンクは内容を保持して通常ディレクトリへ移行します。外部のリンク先は変更しません。
この退避処理はmacOS/Linuxで初回だけ実行され、以降はchezmoiの状態管理で再適用します。
checkoutを移動しても退避処理は再実行されません。ただし2026-11-02以前の版で初回適用した
端末では、この修正を取り込んだ後に一度だけ再実行され、配布済みファイルの `.backup` が作られます。
不要なら削除してください。
Windowsへ移行する場合は既存設定を別途バックアップしてから適用してください。

`chezmoi apply --dry-run --verbose` で書き込みせず確認できます。
通常の再適用ではローカル編集との競合をchezmoiが検出します。自動検証では
`chezmoi apply --error-on-conflict` を使うと上書きせずエラーになります。
旧手順の `scripts/link.sh` も、同じcheckoutを指定してchezmoiを初期化・適用する薄い入口として残しています。

### 設定の編集と更新

```bash
chezmoi edit ~/.config/zeno/config.yml
chezmoi diff
chezmoi apply
# 配布先を直接編集した場合は、内容を確認してソースに取り込む
chezmoi re-add ~/.config/zeno/config.yml
```

ソースを直接編集する場合は `home/dot_config/` 内を編集し、`chezmoi apply` します。
`scripts/common/` のシェルモジュールは `.zshrc` のテンプレートからcheckout内のファイルを読み込みます。
checkoutを移動した場合は、新しい場所で `chezmoi init --source "$PWD"` と `chezmoi apply` を実行します。
秘密情報・端末固有のシェル設定は、従来どおり管理対象外の `~/.zshrc.local` に置けます。

### 3. zshのセットアップ

#### 方法1: 自動スクリプトを使用（推奨）

```bash
./setup-zsh.sh
```

このスクリプトは以下を実行します：
- zshがインストールされているか確認
- `/etc/shells` にzshを追加（必要に応じて）
- `chsh` でデフォルトシェルをzshに変更

#### 方法2: 手動で設定

1. zshがインストールされているか確認：
   ```bash
   which zsh
   ```

2. インストールされていない場合：
   - macOS: `brew install zsh`
   - Linux: ディストリビューションに応じてインストール
     - Debian/Ubuntu: `sudo apt-get install zsh`
     - CentOS/RHEL: `sudo yum install zsh`
     - Arch Linux: `sudo pacman -S zsh`

3. `/etc/shells` にzshを追加（必要に応じて）：
   ```bash
   echo $(which zsh) | sudo tee -a /etc/shells
   ```

4. デフォルトシェルをzshに変更：
   ```bash
   chsh -s $(which zsh)
   ```

5. 新しいターミナルを開くか、`exec zsh` を実行

### 4. 必要なツールのインストール

macOSで上記のBrewfileから導入済みの場合、zinit・starship・miseの個別インストールは不要です。
以下は個別に導入する場合の手順です。

#### zinit（zshプラグインマネージャー）

- macOS: `brew install zinit`
- Linux: [zinit公式ドキュメント](https://github.com/zdharma-continuum/zinit)を参照

#### starship（プロンプト）

```bash
curl -sS https://starship.rs/install.sh | sh
```

#### mise（バージョンマネージャー）

```bash
curl https://mise.run | sh
```

#### その他

- zeno: zinit経由で自動インストールされます
- fzf: macOSではHomebrew、LinuxではOSのパッケージマネージャーで導入します。
  補完・検索ウィジェットはzenoを使い、zinitからfzfを重複取得しません。

グローバルのNode・Python・Go・Deno・Lua・Ruby・Corepackは
`home/dot_config/mise/config.toml` で管理します。設定配布後に `mise install` を実行します。
Corepackは現在のNode 25に対応する0.34.7を使用し、pnpm/Yarnのバージョンは
各プロジェクトの `package.json` の `packageManager` に従います。
プロジェクト固有のランタイムは、そのプロジェクトの `mise.toml` で指定します。

Ruby 2.7.2はApple Silicon Macでも `mise install` でビルドできます（数分かかります）。
rbenvの既存インストールがあるPCでは、ビルドせずに取り込むこともできます。

```sh
mise link ruby@2.7.2 "$HOME/.rbenv/versions/2.7.2"
```

Javaはグローバルには入れません。必要なプロジェクトの `mise.toml` でバージョンを指定します。
旧pyenvのPythonも `mise link` で登録できます。
Homebrewはmise本体・CLI・アプリ・依存ライブラリを担当します。
Homebrewが依存として必要とするNode/Python/LuaJITと、macOS付属の言語・Command Line Toolsは残します。
シェルではmiseをプラグインより先に有効化し、Deno/Luaの参照先を揃えます。
Arch Linuxでは [公式のdenoパッケージ](https://archlinux.org/packages/extra/x86_64/deno/) を
`.yay-packages.txt` に含めています。

Ctrl+Rでは設定ファイルとキー割り当てを再読み込みします。プラグインのロードと
starship・miseの初期化は各シェルで一度だけ行います。これらの初期化設定を編集した場合は、
新しいシェルを起動してください。
zenoはbootstrapを明示的に読み込み、初回のウィジェット利用時にDeno・ソケット・履歴を初期化します。

#### Cursor Agent CLI

Cursor本体とterminal agentを冪等に確認し、必要なら認証します。

```bash
scripts/common/setup-cursor-agent.sh
scripts/common/setup-cursor-agent.sh --login
```

認証後は任意のrepositoryで次のように利用できます。

```bash
cursor agent --workspace "$PWD" --plan "Review the current project and propose the next task"
cursor agent --workspace "$PWD" -p --trust "Run the project checks and report failures"
```

`-p`は書き込み・shell toolへアクセスできるため、信頼できるworkspaceだけで使用してください。自動実行ではまず`--plan`またはread-only promptを使い、`--force`/`--yolo`は使用しません。

## OS固有の設定

### macOS

macOS固有の設定は `scripts/macos/` と `home/dot_config/karabiner/` に配置されています：

- **brew.zsh**: Homebrewの自動Brewfile更新機能。`install` / `uninstall` / `tap` / `untap` 成功後、master/main では Brewfile のみをコミットし、upstream を fetch・merge して push します。Brewfile に差分がなくても未送信コミットを再送します。衝突時はマージを中止し、追跡ファイルに未コミット変更がある場合は自動マージをスキップします。Git のエラーは端末に表示します。
- **notify.zsh**: macOSの通知機能
- **karabiner/**: Karabiner-Elementsの設定

#### JIS／USキーボードと入力切り替え

個人Macは `QWERTY JIS`（既定）、仕事Macは `QWERTY US` を使用します。
端末ごとの選択は `chezmoi edit-config` で既存の `[data]` セクションに
`keyboardLayout = "jis"` または `keyboardLayout = "us"` を設定して保存し、
`make apply` で反映します。初回に `[data]` がなければ追加してください。
再度 `make init` してもこの選択は維持します。

| 操作 | JIS | US |
| --- | --- | --- |
| 英数入力 | 英数キー | 元の左Commandを単押し |
| 日本語入力（ローマ字入力） | かなキー | 右Commandを単押し |
| コピーなど | Command＋文字 | Command＋文字（単押し切り替えは発動しない） |
| Rectangleの左右半分・最大化・復元 | Control＋Option＋Command＋矢印 | Control＋Option＋Command＋矢印 |
| ディスプレイ間移動 | Control＋Option＋Command＋Shift＋左右矢印 | Control＋Option＋Command＋Shift＋左右矢印 |

USではFnをControl、左ControlをOption、左OptionをCommandとして使います。
JISではCaps LockとControlはmacOS側の修飾キー設定に従います。
macOS側で日本語入力ソースを追加し、日本語の入力方法は「ローマ字入力」に設定してください。
Karabiner-Elementsのアクセシビリティ／入力監視など、求められる権限も必要です。
プロファイルは手動選択よりchezmoiの設定を正とし、再適用時に指定のQWERTYプロファイルを選択します。
既存の大西配列プロファイルは残しています。

#### Nani

アプリ本体はBrewfileのfullプロファイルに含まれます。
新規端末ではNaniを起動・ログインし、設定画面で選択テキスト翻訳のショートカットを
一度設定してから `make apply-apps` を実行してください。
アプリ設定の入口は `scripts/macos/apps.sh` に集約し、`make apply` からも実行します。
アプリの追加時はこの入口へ処理を追加し、アプリ名のMakeターゲットは増やしません。

設定の宣言は `scripts/macos/nani.json` です。

- クイック翻訳（`translate-select`）は `Control + Option + J`
- アプリを開く（`translate-new`）は `Control + Command + J`

JSONではOptionを `Alt`、Commandを `Meta` と表記します。
テーマはシステム追従、送信はEnterです。

Nani 1.1.8で確認したSQLiteの `localkv` 内の設定項目だけを更新し、
認証情報・翻訳履歴・キャッシュはGitに含めません。未指定の設定項目は維持します。
変更前の設定は `~/Library/Application Support/Nani/dotfiles-backups/` に保存し、
起動中なら終了・再起動して反映します。初期設定が未完了の場合やDB形式が変わった場合は停止します。

#### iTerm2

`scripts/macos/iterm2.json` に通常用の `Dracula` と `Hotkey Window` のフォント、
ホットキーウィンドウの動作を宣言しています。`make apply` / `make apply-apps` で反映します。

- フォント：`HackGen35ConsoleNFJ-Regular`、12pt（両プロファイル）
- 呼び出し：Controlを2回押す
- ホットキーウィンドウ：最前面表示、フォーカスを外すと自動で隠れる

フォントは既存Brewfileの `font-hackgen-nerd` で導入します（`make packages PROFILE=full`）。
設定変更が必要なときはiTerm2を終了し、Terminal.appなどから適用してください。
作業中のシェルは自動で終了しません。既に設定が一致している場合は起動中でも何もしません。
既存のプロファイルは名前で照合して対象項目だけを更新し、GUID・配色・コマンドなどを維持します。
新しい端末では通常用とホットキー用のプロファイルを作成し、Draculaをデフォルトにします。
配色は既存のデフォルトプロファイルから継承します（Draculaテーマの配布は含みません）。
変更前の設定は `~/Library/Application Support/iTerm2/dotfiles-backups/` に保存します。
iTerm2独自の外部設定フォルダーを利用中の場合は、二重管理を避けるため停止します。
- **defaults.sh**: システム設定（Spotlightのショートカットとインデックスを無効化、キーリピート速め：KeyRepeat=2・InitialKeyRepeat=15、ライブ変換オフ、Dockを自動的に隠す・固定アプリを空にする、バッテリー残量を%表示、iTerm2の既定プロファイル）

```bash
scripts/macos/defaults.sh          # 適用（Dock・コントロールセンター・日本語入力を再起動）
scripts/macos/defaults.sh check    # 現在の値を確認（変更しない）
```

設定を追加する場合は `defaults.sh` の `SETTINGS` に1行追加します。

- **docker.sh**: Docker Desktopの割り当てメモリ（既定16GiB、`DOCKER_MEMORY_MIB`で変更可）。
  `settings-store.json` は他の設定をDocker Desktopが管理するため、chezmoiでは配布せず `jq` で `memoryMiB` だけを書き換えます（初回のみ `.bak` を作成）。

```bash
scripts/macos/docker.sh          # 適用（反映にはDocker Desktopの再起動が必要）
scripts/macos/docker.sh check    # 現在の値を確認（変更しない）
```

- **iTerm2**: `home/private_Library/private_Application Support/iTerm2/DynamicProfiles/dotfiles.json` を
  chezmoiが配布し、iTerm2が「Dracula」プロファイルとして自動で読み込みます
  （配色は [dracula/iterm](https://github.com/dracula/iterm)、フォントはHackGen Console NF）。
  プロファイルを編集する場合はこのJSONを直接編集して `chezmoi apply` します。
  iTerm2の画面上で変更した内容はJSONに保存されないため、残したい設定はJSONへ反映します。

### Linux

Linux固有の設定は `scripts/linux/` と `home/dot_config/hypr/`・`home/dot_config/omarchy/` に配置されています：

- **yay.sh**: Arch Linuxのyayパッケージマネージャー用スクリプト
- **hypr/hypridle.conf**: Omarchy の idle（スクリーンセーバー／自動ロック）を無効化
- **omarchy/hooks/post-boot.d/00-idle-off**: 起動時に screensaver / suspend トグルをオフに維持

### Windows

Windows固有の設定は `scripts/windows/` と `home/dot_config/windows/` に配置されています。

- **gamedvr.dsc.yaml**: Xbox Game Bar / Game DVR を無効化（ゲーム起動時の `ms-gamingoverlay` ダイアログ対策）
- **desired-state.json**: NVIDIA ゲーム内オーバーレイ無効化、Armoury Crate 常駐の停止
- **configure.ps1**: 上記をこのマシンへ適用する

```powershell
powershell -ExecutionPolicy Bypass -File scripts/windows/configure.ps1
```

HKCU のユーザー設定（Game DVR / NVIDIA Overlay）は管理者なしで入ります。Armoury Crate のサービス・タスク無効化と `AllowGameDVR` は管理者で再実行すると入ります。

Armoury Crate を止めると、ASUS の RGB / ファン制御 UI と ROG マウスのバッテリー常駐も止まります。BIOS のファン設定はそのままです。

## Cursor

- **User file rules**: `home/dot_cursor/rules/*.mdc` → `~/.cursor/rules/`（`alwaysApply: true` なら全チャットに載る）
- 別端末: このリポジトリを clone して `chezmoi init --source "$PWD"`、`chezmoi apply` を実行
- プロジェクト固有の置き場・テストコマンドは、各リポジトリの `.cursor/rules/` で上書き・補足する

## カスタマイズ

### 新しい設定ファイルを追加する場合

1. アプリの共通設定は `home/dot_config/` に追加し、`chezmoi diff` / `chezmoi apply` で配布します。
2. OS固有のアプリ設定は、対象ディレクトリを `home/.chezmoiignore` のOS条件に追加します。
3. 実行権限が必要なファイルは、ソース名に `executable_` を付けます。
4. シェル処理は `scripts/common/`、OS固有処理は `scripts/macos/`・`scripts/linux/` に置き、共通Zshから読み込みます。
5. Windowsのシステム設定は `home/dot_config/windows/` と `scripts/windows/configure.ps1` を更新します。

アプリ設定の変更は `chezmoi apply`、キー割り当て・端末固有シェル設定の変更はCtrl+Rで
反映します。プラグインとstarship・miseの初期化設定の変更は、新しいシェルで確認します。

## トラブルシューティング

### zshが起動しない

1. `.zshrc` が配布されているか確認：
   ```bash
   ls -la ~/.zshrc
   ```

2. `chezmoi diff ~/.zshrc` と、テンプレート内のcheckoutへの参照を確認

### zinitが読み込めない

1. zinitがインストールされているか確認
2. `scripts/common/zinit.zsh` のパス設定が正しいか確認
3. OS別のパスが適切に設定されているか確認

## テスト

GitHub Actionsの [Tests](.github/workflows/test.yml) で、push・Pull Request時に
macOSとLinuxのテストを自動実行します。手動実行（workflow_dispatch）にも対応しています。

ローカルではmacOSまたはLinuxでPython 3・Git・Zsh・Rubyを利用して実行します。

```bash
python3 -m unittest discover -s tests -v
```

一時HOMEでのchezmoi適用・再適用・既存設定の保護・編集の衝突検出・OS選択、Brewfile指定、
導入済みツールの初期化スキップを検証します。
brewの自動コミット・pushは、偽brewと一時的なローカルGitリモートで検証します。
実際のパッケージ導入やGitHubへのpushは行いません。
既存バックアップ・リンク切れの保護、不正なBrewfileプロファイルの拒否、
brew失敗時の終了コードも検証します。VMでの実導入テストは手動実行です。

新規HOMEでの初回起動時間と、同じHOMEで繰り返した起動時間は次で計測します。

```bash
python3 tests/macos/shell-benchmark.py \
  --output .validation/shell-benchmark-$(date +%Y%m%d-%H%M%S)
```

計測は一時HOME上の対話・ログインzshをPTYで起動し、最初のコマンドを受け付ける時刻と、
補完・履歴検索・zenoの準備完了時刻を別々に記録します。各シェルで5回再読み込みし、
PATH・fpath・フック・プラグイン登録・zenoサーバーが増えないことと、終了後にサーバーが
残らないことも検証します。Homebrew自体はホストと共用します。

検証環境（新規HOME・macOS VM）の作成と実行は [tests/macos/README.md](tests/macos/README.md)、実行結果は [tests/macos/VALIDATION.md](tests/macos/VALIDATION.md) を参照してください。

### 新規macOSでの最終確認

一時HOMEのテストは、現在のMacにあるツールやOS状態を完全には隔離しません。
クリーンなmacOS VMまたは新しいMacで、次を確認してください。

- 上記の準備からchezmoi適用まで順に実行できること
- `home/dot_config/mise/config.toml` の指定どおり `mise install` と `mise current` が動くこと
- 新しいターミナルでエラーなく起動し、`command -v brew starship mise deno fzf ghq` が成功すること
- 初回のプラグイン取得完了後、補完・上下キーの履歴検索・Ctrl+Gの移動・Ctrl+Rの再読込が動くこと
- 通知とKarabinerのキー操作が、macOSの必要な権限を付与した後に動くこと
- `chezmoi apply` を再実行しても設定が変わらないこと

`brew install/uninstall/tap/untap` の成功時には、対話シェルのラッパーが
Brewfileを更新し、main/masterでは自動コミットとupstreamへのpushを試行します。
実際の導入リハーサルでは `command brew ...` でラッパーを回避できます。

## ライセンス

MIT

### 入力ソース（Google 日本語入力）

`scripts/macos/input-sources.json` にABCとひらがな（Google）、選択中の入力ソースを宣言しています。
`make apply-apps` / `make apply` でCarbonの入力ソースAPIから適用します。
宣言以外のキーボード入力ソースは無効化し、文字ビューアなどは維持します。

```bash
brew install --cask google-japanese-ime
# 初回インストール後はログアウト・再ログインしてから実行
swift scripts/macos/input-sources.swift scripts/macos/input-sources.json
swift scripts/macos/input-sources.swift scripts/macos/input-sources.json --check
```

ログイン中のMacのターミナルで実行してください。Google IMEのローマ字入力・かな入力の
設定や辞書・学習履歴はこの設定には含めません。ローマ字入力はGoogle IMEの既定値です。

### RaycastのホットキーをKarabinerで管理

Command＋Shift＋VでRaycastのClipboard Historyを開きます。
全キーボードプロファイルの `complex_modifications` に定義してあり、
`make apply-files` で配布します。RectangleはControl＋Option＋Command＋矢印で操作します。

ホットキーは `home/dot_config/karabiner/karabiner.json.tmpl` を編集します。
Raycastの各コマンドで「Copy Deeplink」して得たURLを `shell_command` の
`/usr/bin/open -g 'raycast://…'` に指定します。Raycast側で同じキーを割り当てる必要はありません。
Deeplinkの実行確認が表示された場合は、内容を確認して許可してください。

前提はKarabiner-ElementsとRaycastのインストール・起動、およびKarabinerが要求する
入力監視・ドライバなどの初回設定です。これらのmacOS側の許可はdotfilesでは復元しません。
この方法で管理するのはキー割り当てで、Raycastの拡張設定全体のexport/importではありません。

### sudo認証をまとめてセットアップ

Homebrewの準備と `make init` が済んだMacでは、手元のターミナルから
`make setup` を実行すると、最初に `sudo -v` で認証し、
`make packages PROFILE=full` → `make apply` を順番に実行します。
`make setup PROFILE=core` でCLIのcore構成だけにもできます。
通常の `make packages` はこれまでどおりcoreが既定です。

実行中だけ30秒ごとに `sudo -n -v` で認証を更新し、成功・失敗・中断時に
更新処理を終了します。パスワードは保存せず、brewや設定配布は通常ユーザーで実行します。
認証がOS側で失効した場合など、再認証が必要になることはあります。
パッケージ導入が失敗した場合、設定適用には進みません。

入力監視・ドライバ拡張の許可、アプリへの初回ログイン、IME導入後の
ログアウト・再ログインは画面での操作が必要です。
新規Macでは先に `make macos-init` とHomebrewのPATH設定、`make init` を行ってください。

### sudoをTouch IDで認証する

```sh
make sudo-touchid
```

初回だけ管理者認証が必要です。以降はTouch IDを登録したローカルのターミナルで
`sudo` の指紋認証を利用できます。`make setup` にもこの設定を組み込んでいます。
`/etc/pam.d/sudo_local` にApple標準の `pam_tid.so` を追加し、
既存のローカル設定はバックアップして保持します。パスワード認証も引き続き使えます。
SSHなど指紋認証を使えない環境では、パスワード認証になります。

確認は `sudo -k` → `sudo -v` で行えます。

### アプリ設定の再適用と確認

`make apply-apps` は未導入のアプリをスキップします。Naniは起動して初期設定が
作られるまでスキップし、DB破損などのエラーは失敗として扱います。設定が一致する
アプリは書き込み・バックアップ・再起動を行いません。失敗があっても残りを処理し、
最後に失敗した項目を表示して終了コード1を返します。

```bash
bash scripts/macos/apps.sh --check  # 書き込みなしで一致・差分・スキップを確認
```

iTerm2の設定が異なり、iTerm2が起動中の場合は自動終了せず失敗として報告します。
その場合はiTerm2を終了し、Terminal.appから再適用してください。

`make setup` は認証・Touch ID設定・パッケージ導入・設定適用を `[1/4]`〜`[4/4]` で
表示します。Homebrewは `--verbose` で実行し、ダウンロードやインストーラーの出力も表示します。
全体の残り時間や進捗率は表示しません。

### Ghostty（通常ウィンドウ・一時ウィンドウ）

full構成に `ghostty` を含めています。設定は `home/dot_config/ghostty/config` を
chezmoiで `~/.config/ghostty/config` へ配布します（macOSのみ）。

- Control＋バッククォート（`）: 一時ウィンドウを表示・非表示
- マウスがある画面の上端に高さ60%で表示し、フォーカスを外すと隠す
- Draculaテーマ、HackGen Console NF、12pt
- 設定再読み込み: Command＋Shift＋カンマ

初回起動時にグローバルキー用のアクセシビリティ許可が必要です。
Ghosttyを起動した状態で使用します。iTerm2の設定・アプリは併存させています。

## 個人用・仕事用・会社端末別の profile

profile 操作には **Python 3.11 以上**が必要です。新規 Mac は `make macos-init` と
Homebrew の PATH 設定後、必要なら `command brew install python` で準備します。
別の Python を使う場合は各 make に `PYTHON=/path/to/python3` を指定してください。
直接 chezmoi を実行する場合は `python3` を使います（変更は
`DOTFILES_PROFILE_PYTHON=/path/to/python3 chezmoi apply`）。

```sh
# 個人端末
make profile-select NAME=personal
make profile-show
make setup-plan                 # 実効設定と導入予定の表示のみ
make setup                      # パッケージ→設定→ランタイム→repoと開発依存

# 会社端末（IDは任意。設定ファイルはGit管理）
cp profiles/work/example.toml profiles/work/company-laptop.toml
# profiles/work/company-laptop.toml を編集
make profile-select NAME=work/company-laptop
make setup-plan
make setup
```

選択は `${XDG_CONFIG_HOME:-$HOME/.config}/dotfiles/profile` に保存します。
`profile-select` は選択の保存だけを行い、導入や設定適用はしません。
profile の TOML を編集すると、次の操作で再読込します。Git 管理する設定に認証情報を
含めず、秘密情報は既存の `~/.zshrc.local` 等に置いてください。

設定は `profiles/common.toml` → `personal.toml` / `work.toml` →
`profiles/work/<端末ID>.toml` の順に適用します。テーブルはマージし、リストは置換します。
会社ごとに複数端末がある場合も、`会社-端末` のような ID で区別できます。
端末 ID に使える文字は英数字・ハイフン・アンダースコアです。
仕事用の既定だけを使う場合は `NAME=work` を選べます。

| 設定 | 個人用 | 仕事用 |
| --- | --- | --- |
| Homebrew の構成 | full | core |
| キーボードの既定 | JIS | US |
| 追加パッケージ | gmailctl | なし |
| repo | personal-ops / personal-knowledge / mac-security-audit | なし |

端末設定では `package_profile = "core"` / `"full"`、`keyboard_layout = "jis"` /
`"us"`、追加 Homebrew formula の `packages`、`casks`、`repos`、
`knowledge_features` を指定できます。`repos` は `host/owner/repo` のリストです。
今回の3件以外の repo は checkout のみを行います。

```toml
# profiles/work/company-laptop.toml の例
packages = ["jq"]
casks = []
repos = ["github.com/example-company/example-repo"]
keyboard_layout = "us"
```

`make packages` / `make packages-check` は選択済み profile の構成と追加パッケージを使います。
`PROFILE=core/full` は従来どおり構成の明示指定として使えます（追加分は維持）。
未選択なら従来どおり core です。`make setup` は profile 未選択の場合に停止します。
選択解除は上記の `dotfiles/profile` ファイルを削除してください。
profile を切り替えても、以前に取得した repo やパッケージは削除しません。

`make init` / `make apply` では、既存の chezmoi `[data].keyboardLayout` を優先します。
profile の既定に追従させる場合は `chezmoi edit-config` でこの項目を削除してください。
profile の既定はこの項目に固定保存しないため、再初期化しても用途別の既定に追従します。

repo だけを準備する場合は、ランタイム導入後に `make repos` を使います。
`ghq list --full-path` で既存 checkout を確認し、不足分だけ `ghq get` で取得します。
既存の checkout の移動や自動 pull は行いません。

- personal-ops: `ai-tasks/` で `mise exec -- npm ci` を実行し、未導入なら gmailctl を導入します。
- personal-knowledge: `.venv` を作成し、`requirements-mcp.txt` を導入します。
  `knowledge_features = ["capture", "ledger"]` を明示すると、撮影用 Python 依存と会計用の専用環境も準備します。
  OCR バイナリ・撮影キーの生成は、別途 repo 側の `make capture-setup` で行います。
- mac-security-audit: checkout と Python の利用確認を行います。

認証設定、常駐起動、DB 初期化、Gmail 等への反映は行いません。
失敗した場合は停止するため、原因を修正して同じコマンドを再実行してください。
一括導入と profile のパッケージ導入は macOS 対応です。
Linux は既存の OS 別パッケージ導入・設定配布・ランタイム導入後に `make repos` を使えます。

profile 選択中は Homebrew ラッパーによる共通 Brewfile の自動更新・コミット・push を停止します。
追加したパッケージは profile の `packages` / `casks` に明示してください。
未選択端末では従来の自動更新が継続します。

会社端末で rust-analyzer（エディタ・Claude Code の Rust LSP）を使う場合は、
`make rust-lsp-setup` で rustup に `rust-analyzer` と `rust-src` を追加します。
`work` / `work/*` profile 専用で、rustup が未導入なら停止します。

会社端末で Claude Code からスクリーンショットを PR 本文に貼る場合は、
`make pr-screenshots-setup` で `~/.claude/skills/pr-screenshots` を導入します。
`work` / `work/*` profile 専用です。Chrome 拡張の読み込みなどは [work/pr-screenshots/README.md](work/pr-screenshots/README.md) を参照してください。
