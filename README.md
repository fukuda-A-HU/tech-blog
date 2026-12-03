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

## Zenn をマスターに Qiita へ同時投稿する

`articles/<slug>.md`（Zenn）を唯一のマスターにして、Qiita 用の記事 `public/<slug>.md` を GitHub Actions で自動生成・投稿できる。同じ内容を 2 か所で書き直す必要がない。

### 使い方

1. Zenn 記事の frontmatter に `qiita: true` を追加する（例は `Template/Zenn-Qiita.md`）。
2. `published: true` にして main へマージする。
3. Actions（`.github/workflows/publish.yml`）が `scripts/zenn-to-qiita.mjs` で `public/<slug>.md` を生成し、`qiita-cli` の publish アクションが Qiita へ投稿する。投稿時に Qiita から返ってきた `id` は publish アクションが `public/<slug>.md` へ書き戻して main に commit する。

```yaml
---
title: "記事タイトル"
emoji: "✨"
type: "tech"
topics: ["Unity", "VRChat"] # Qiita のタグになる（最大 5 個。超えた分は切り捨て）
published: true
qiita: true # これを付けた記事だけ Qiita にも出す
---
```

### 公開条件

| Zenn の `published` | Qiita 側の frontmatter | Qiita への投稿 |
| --- | --- | --- |
| `true` | `private: false` / `ignorePublish: false` | 公開される |
| `false`（または未指定） | `private: true` / `ignorePublish: true` | 投稿されない（ファイルだけ生成される） |
| `false`（または未指定）+ `qiita_private: true` | `private: true` / `ignorePublish: false` | 限定共有（private）で投稿・更新される |

- Zenn は下書き（`published: false`）のまま Qiita に限定共有で投稿・更新したいときは、Zenn 側の frontmatter に `qiita_private: true` を足す。限定共有は URL を知っている人だけが見られ、公開一覧や下書き一覧には出ない。`published: true` にすると `qiita_private` は無視されて公開になる。`true` 以外（`false` や文字列 `"true"`）は付けていないのと同じ扱い。
- `qiita_private: true` の記事も、`published: true` のときと同じく `topics` が 1 つ以上必要（0 個だと qiita-cli の publish が全体で失敗するため、生成時にエラーで止める）。
- `qiita: true` が無い記事は一切処理されない。
- `qiita: true` を後から外しても、既存の `public/<slug>.md` も Qiita 上の記事も削除されない（何もしないだけ）。Qiita 側の記事は Qiita の画面から手動で削除する。
- 一度公開した記事を `published: false` に戻しても、Qiita 上の記事は非公開にならない（以後の更新が投稿されなくなるだけ）。

### 注意

- `public/<slug>.md` は自動生成ファイル。先頭に「自動生成されています」というコメントが入る。**直接編集しない**（次回の生成で上書きされる）。
- `id` / `updated_at` / `organization_url_name` / `slide` は既存の `public/<slug>.md` から引き継ぐ。
- 同じ slug でマーカーの無い手書きの `public/<slug>.md` がある場合は、上書きせずエラーで止まる。
- 既存の手書き Qiita 記事（`public/` 配下の 14 本）はこの仕組みの対象外。触らない。

### 変換される記法

コードフェンス（` ``` ` / `~~~`）の内側は変換しない。

| Zenn | Qiita |
| --- | --- |
| `:::message` / `:::message alert` | `:::note info` / `:::note warn` |
| `:::details タイトル` … `:::` | `<details><summary>タイトル</summary>` … `</details>` |
| `@[card](URL)` / `@[github](URL)` / `@[tweet](URL)` など URL を持つ埋め込み | URL だけの行 |
| `@[youtube](ID)` | `https://www.youtube.com/watch?v=ID` |
| `![alt](/images/x.png)` | `![alt](https://raw.githubusercontent.com/<owner>/<repo>/main/images/x.png)` |
| `![alt](URL =250x)` / `=x250` / `=250x100` | `<img src="…" alt="alt" width="250">` |
| ` ```diff js ` | ` ```diff_js ` |
| `$$` で囲んだ数式ブロック | ` ```math ` ブロック |

- `<owner>/<repo>` は環境変数 `GITHUB_REPOSITORY`、無ければ `fukuda-A-HU/blog`。
- 変換できない Zenn 独自記法は警告（標準エラー）を出して、そのまま残す。

### ローカルで確認する

```bash
npm ci
npm test                                # 変換ロジックのテスト
npm run qiita:generate -- --dry-run     # 書き込まずに、生成・更新予定のファイルだけ表示
npm run qiita:generate                  # public/<slug>.md を実際に生成（Qiita へは投稿しない）
```

`--dry-run` の最後に「生成 N / 更新 N / 変更なし N / スキップ N」が表示される。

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
