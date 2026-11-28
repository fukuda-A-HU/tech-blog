# blog

Zenn・Qiita・note の記事をこのリポジトリで一元管理する。

- `articles/`, `books/`: Zenn
- `public/`: Qiita
- `note/`: note（自動配信の対象外。原稿の置き場）

## デプロイの仕組み（main にマージすると自動配信）

| 配信先 | 対象ディレクトリ | 仕組み |
| --- | --- | --- |
| Qiita | `public/` | main への push をトリガーに GitHub Actions（`.github/workflows/publish.yml`）が `qiita-cli` の publish アクションを実行 |
| Zenn | `articles/`, `books/` | Zenn の GitHub リポジトリ連携（Zenn Connect）。zenn.dev 側が main の内容を自動で取り込む |

- Qiita 側はリポジトリの Secrets に `QIITA_TOKEN` を設定済み。
- Zenn 側は [zenn.dev のデプロイ管理](https://zenn.dev/dashboard/deploys) でこのリポジトリ（`fukuda-A-HU/blog`）を対象ブランチ `main` で連携済み。GitHub Actions は使わない（Zenn に push する API は存在しない）。
- Zenn のデプロイが「リポジトリの参照でエラー」「アクセストークンが発行できませんでした」で中断する場合は、連携が切れている。次の手順で再連携する。
  1. zenn.dev のデプロイ管理で連携を解除する。
  2. GitHub の [Installed GitHub Apps](https://github.com/settings/installations) で Zenn Connect を Uninstall する（残っていると Zenn 側が連携を認識しない）。
  3. デプロイ管理の「リポジトリを連携する」から、`fukuda-A-HU/blog` を対象ブランチ `main` で連携し直す。
- どちらも「公開」されるのは frontmatter で公開フラグが立っている記事のみ。
  - Zenn: `published: true`
  - Qiita: `private: false`（`ignorePublish: true` の記事は同期対象外）

## 記事作成フロー

作業ブランチで記事を書き、main への PR をマージすると上記の仕組みで自動配信される。

最初に依存をインストールしておく:

```bash
npm install
```

### Qiita（`public/` 配下）

```bash
npx qiita new 記事ファイルのベース名
npx qiita preview
```

### Zenn（`articles/` / `books/` 配下）

```bash
npx zenn new:article
npx zenn new:book
npx zenn preview --open
```

## 参考リンク

- [Qiita CLI の使い方](https://github.com/increments/qiita-cli?tab=readme-ov-file)
- [Qiita CLI を GitHub Actions で使う](https://qiita.com/Qiita/items/32c79014509987541130)
- [Zenn CLI の使い方](https://zenn.dev/zenn/articles/zenn-cli-guide)
- [Zenn の GitHub リポジトリ連携](https://zenn.dev/zenn/articles/connect-to-github)

## Copilot で記事を書くときのテンプレート

zenn-cliを用いてファイルを作成し、そこに下記の内容の技術記事を書いています。続きを書いてください

zenn-cliはすでにインストール済みです。
slugはテーマとなる言語・ライブラリを先頭においてください。
記事はTemplate/Try.mdにある形式に従ってください。
既存のファイルを書き換えないでください。
知らない機能に関してはネットで検索してもかまいません

初心者にもわかるようにしてください。
コードはなるべくシンプルにしてください。
