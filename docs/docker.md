# DockerとローカルSupabase

## このプロジェクトでの用途

Dockerは、Supabase CLIがローカル開発用のPostgreSQL、Auth、Storageなどを起動するために使います。Next.js自体の開発やホスト済みSupabaseへの接続だけなら必須ではありませんが、migration、RLS、DB権限を再現可能な環境で検証するには必要です。

アプリケーションからDocker APIを直接利用する設計ではありません。

## 動作確認

Docker EngineとComposeを確認します。

```bash
docker version
docker compose version
docker run --rm hello-world
```

`docker version`でClientとServerの両方が表示され、`hello-world`が完了すれば利用できます。Clientだけが表示される場合は、daemonの停止またはsocket権限を確認します。

systemd環境では次のコマンドでdaemonの状態を確認できます。

```bash
sudo systemctl status docker
```

## Docker socketの権限

次のエラーは、Dockerのインストール失敗ではなく、現在のプロセスが`/var/run/docker.sock`へ接続できないときに発生します。

```text
permission denied while trying to connect to the docker API at unix:///var/run/docker.sock
```

ユーザーを`docker`グループへ追加します。

```bash
sudo usermod -aG docker "$USER"
```

グループ変更は、すでに動いているシェルやアプリには自動反映されません。ログアウトしてログインし直すのが確実です。現在の端末だけで反映する場合は、次を実行して新しいサブシェルを開始します。

```bash
newgrp docker
```

反映後に確認します。

```bash
id -nG
docker run --rm hello-world
```

`id -nG`に`docker`が含まれていれば正常です。`docker`グループは実質的にroot相当の操作を可能にするため、信頼できるユーザーだけを所属させてください。

## Codexや自動化プロセスでの反映

Codexなど、グループ追加前から起動していた長時間プロセスは、端末で権限が直った後も古いグループ情報を保持する場合があります。基本対応はそのプロセスの再起動です。

再起動せず、対象コマンドだけ新しいグループで実行する必要がある場合は、所属状況を確認したうえで次の形式を使えます。

```bash
getent group docker
sg docker -c 'pnpm supabase:start'
```

通常のログインシェルで`docker`が反映済みなら、`sg docker`は不要です。プロジェクトのpackage scriptには`sudo`や`sg`を埋め込みません。

## ローカルSupabaseの操作

初回起動では複数のコンテナイメージを取得するため、時間とディスク容量が必要です。

```bash
pnpm supabase:start
pnpm verify:db
```

主なコマンドは次のとおりです。

| コマンド | 用途 |
| --- | --- |
| `pnpm supabase:start` | ローカルSupabaseを起動し、未適用のmigrationとseedを適用する |
| `pnpm test:db` | pgTAPによるDB、RLS、権限テストを実行する |
| `pnpm db:reset` | ローカルDBを削除し、migrationとseedから再構築する |
| `pnpm verify:db` | fresh reset、pgTAP、DB lintをまとめて実行する |
| `pnpm supabase:stop` | ローカルSupabaseを停止する |

`db:reset`はローカルDB内のデータを消去します。共有環境やホスト済みSupabaseを対象にするコマンドではありませんが、必要な手動テストデータがある場合は先に退避してください。

標準のローカル接続先は[supabase/config.toml](../supabase/config.toml)で管理しています。

| サービス | URLまたはポート |
| --- | --- |
| API | `http://127.0.0.1:54321` |
| PostgreSQL | `127.0.0.1:54322` |
| Studio | `http://127.0.0.1:54323` |
| Mailpit | `http://127.0.0.1:54324` |

ローカルSupabaseが表示する鍵はローカル開発専用です。ホスト済みプロジェクトの`.env`値と混同せず、ログやドキュメントへ実際の秘密鍵を記載しないでください。

## サンドボックスエラーとの区別

次のエラーはDocker socketの権限エラーではなく、Codexのコマンド用サンドボックスが起動前に失敗したものです。

```text
bwrap: loopback: Failed RTM_NEWADDR: Operation not permitted
```

この場合、Dockerの再インストールやアプリケーションコードの変更は行いません。必要な操作を同じ内容のまま、承認された昇格実行で再試行します。エージェント向けの具体的な扱いは[AGENTS.md](../AGENTS.md)に記録しています。

## トラブルシューティング順序

1. `docker version`でServerへ接続できるか確認する。
2. `docker compose version`でComposeを確認する。
3. permission deniedなら`id -nG`と`ls -l /var/run/docker.sock`を確認する。
4. グループ追加直後なら再ログイン、`newgrp docker`、または対象プロセスの再起動を行う。
5. Dockerが正常なら`pnpm supabase:start`を実行する。
6. migration適用後に`pnpm verify:db`を実行する。

Dockerが正常な状態でSupabaseだけが失敗する場合は、Dockerを再設定する前にSupabase CLIのエラー、migration、ポート競合を確認します。
