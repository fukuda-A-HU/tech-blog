import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import YAML from "yaml";
import {
  buildQiitaArticle,
  convertBody,
  convertFrontmatter,
  convertImages,
  generateAll,
  formatSummary,
  isGeneratedFile,
  marker,
  splitFrontmatter,
  stringifyFrontmatter,
} from "./zenn-to-qiita.mjs";

const REPO = "owner/repo";
const collect = () => {
  const warnings = [];
  return { warnings, warn: (m) => warnings.push(m) };
};
const body = (text, opts = {}) => convertBody(text, { repo: REPO, warn: () => {}, ...opts });

const zennArticle = ({ published = true, extra = "" } = {}) =>
  `---
title: "テスト記事"
emoji: "✨"
type: "tech"
topics: ["Unity", "VRChat", "C#"]
published: ${published}
qiita: true
${extra}---

本文です。
`;

describe("frontmatter 変換", () => {
  test("published: true は private: false / ignorePublish: false", () => {
    const fm = convertFrontmatter({ title: "T", topics: ["a", "b"], published: true });
    assert.equal(fm.title, "T");
    assert.deepEqual(fm.tags, ["a", "b"]);
    assert.equal(fm.private, false);
    assert.equal(fm.ignorePublish, false);
    assert.equal(fm.updated_at, "");
    assert.equal(fm.id, null);
    assert.equal(fm.organization_url_name, null);
    assert.equal(fm.slide, false);
  });

  test("published: false / 未指定は private: true / ignorePublish: true", () => {
    for (const published of [false, undefined]) {
      const fm = convertFrontmatter({ title: "T", topics: ["a"], published });
      assert.equal(fm.private, true);
      assert.equal(fm.ignorePublish, true);
    }
  });

  test("published: false + qiita_private: true は private: true / ignorePublish: false (限定共有として同期)", () => {
    const fm = convertFrontmatter({ title: "T", topics: ["a"], published: false, qiita_private: true });
    assert.equal(fm.private, true);
    assert.equal(fm.ignorePublish, false);
    // published 未指定でも同じ
    const noPublished = convertFrontmatter({ title: "T", topics: ["a"], qiita_private: true });
    assert.equal(noPublished.private, true);
    assert.equal(noPublished.ignorePublish, false);
  });

  test("published: true + qiita_private: true は従来どおり private: false / ignorePublish: false (qiita_private は無視)", () => {
    const fm = convertFrontmatter({ title: "T", topics: ["a"], published: true, qiita_private: true });
    assert.equal(fm.private, false);
    assert.equal(fm.ignorePublish, false);
  });

  test("qiita_private が無い / false / 文字列 \"true\" などは従来どおり ignorePublish: true", () => {
    for (const qiita_private of [undefined, false, "true", "yes", 1, null]) {
      const fm = convertFrontmatter({ title: "T", topics: ["a"], published: false, qiita_private });
      assert.equal(fm.private, true, `qiita_private: ${String(qiita_private)}`);
      assert.equal(fm.ignorePublish, true, `qiita_private: ${String(qiita_private)}`);
    }
  });

  test("qiita_private: true で topics が空ならエラー (publish --all 全体を壊さないため)", () => {
    assert.throws(
      () => convertFrontmatter({ title: "T", published: false, qiita_private: true }),
      /qiita_private: true.*topics/,
    );
    assert.throws(
      () => convertFrontmatter({ title: "T", topics: [], qiita_private: true }),
      /topics/,
    );
  });

  test("qiita_private が true 以外なら topics が空でもエラーにならない (従来どおり)", () => {
    for (const qiita_private of [undefined, false, "true"]) {
      assert.doesNotThrow(() => convertFrontmatter({ title: "T", published: false, qiita_private }));
    }
  });

  test("topics は先頭 5 個に切り詰め、警告を出す", () => {
    const { warnings, warn } = collect();
    const fm = convertFrontmatter(
      { title: "T", topics: ["1", "2", "3", "4", "5", "6", "7"], published: true },
      null,
      { warn },
    );
    assert.deepEqual(fm.tags, ["1", "2", "3", "4", "5"]);
    assert.equal(warnings.length, 1);
  });

  test("published: true で topics が空ならエラー (publish --all 全体を壊さないため)", () => {
    assert.throws(() => convertFrontmatter({ title: "T", published: true }), /topics/);
  });

  test("title が無ければエラー", () => {
    assert.throws(() => convertFrontmatter({ topics: ["a"] }), /title/);
  });

  test("既存の id / updated_at / organization_url_name / slide を引き継ぐ", () => {
    const fm = convertFrontmatter(
      { title: "T", topics: ["a"], published: true },
      {
        id: "abc123",
        updated_at: "2026-01-02T03:04:05+09:00",
        organization_url_name: "my-org",
        slide: true,
      },
    );
    assert.equal(fm.id, "abc123");
    assert.equal(fm.updated_at, "2026-01-02T03:04:05+09:00");
    assert.equal(fm.organization_url_name, "my-org");
    assert.equal(fm.slide, true);
  });

  test("tags は、大文字小文字だけが違う既存タグがあればその綴りを採用する (Qiita の正規化に合わせる)", () => {
    const fm = convertFrontmatter(
      { title: "T", topics: ["Unity", "VCC"], published: true },
      { tags: ["Unity", "Vcc"] },
    );
    assert.deepEqual(fm.tags, ["Unity", "Vcc"]);
  });

  test("既存タグに無い topic は topics の綴りのまま。既存だけにあるタグは足さない", () => {
    const fm = convertFrontmatter(
      { title: "T", topics: ["Unity", "VCC"], published: true },
      { tags: ["Unity"] },
    );
    assert.deepEqual(fm.tags, ["Unity", "VCC"]);

    // 順序・個数は topics に従う (既存の並び順や、topics に無い既存タグは引き継がない)
    const reordered = convertFrontmatter(
      { title: "T", topics: ["vcc", "Unity"], published: true },
      { tags: ["Unity", "Vcc", "Extra"] },
    );
    assert.deepEqual(reordered.tags, ["Vcc", "Unity"]);
  });

  test("既存タグの大文字小文字の寄せは、切り詰めたあとの topics に対して行う", () => {
    const { warnings, warn } = collect();
    const fm = convertFrontmatter(
      { title: "T", topics: ["a", "VCC", "c", "d", "e", "f"], published: true },
      { tags: ["A", "Vcc", "F"] },
      { warn },
    );
    assert.deepEqual(fm.tags, ["A", "Vcc", "c", "d", "e"]);
    assert.equal(warnings.length, 1);
  });

  test("existing が null / tags 無しなら topics の綴りのまま (従来どおり)", () => {
    assert.deepEqual(
      convertFrontmatter({ title: "T", topics: ["Unity", "VCC"], published: true }, null).tags,
      ["Unity", "VCC"],
    );
    assert.deepEqual(
      convertFrontmatter({ title: "T", topics: ["Unity", "VCC"], published: true }).tags,
      ["Unity", "VCC"],
    );
    assert.deepEqual(
      convertFrontmatter({ title: "T", topics: ["Unity", "VCC"], published: true }, { id: "x" }).tags,
      ["Unity", "VCC"],
    );
  });

  test("existing.tags が配列でない / 文字列以外を含んでいても落ちず、使える要素だけで寄せる", () => {
    const zenn = { title: "T", topics: ["Unity", "VCC"], published: true };
    for (const tags of ["Vcc", null, 123, { 0: "Vcc" }, true]) {
      const fm = convertFrontmatter(zenn, { tags });
      assert.deepEqual(fm.tags, ["Unity", "VCC"], `tags: ${JSON.stringify(tags)}`);
    }
    // 数値 / null / オブジェクト混じりの配列でも、文字列の要素だけが対象
    const mixed = convertFrontmatter(zenn, { tags: [1, null, { a: 1 }, "Vcc", undefined] });
    assert.deepEqual(mixed.tags, ["Unity", "Vcc"]);
    const allInvalid = convertFrontmatter(zenn, { tags: [1, 2, null] });
    assert.deepEqual(allInvalid.tags, ["Unity", "VCC"]);
  });
});

describe("frontmatter 出力 (stringifyFrontmatter)", () => {
  const baseFm = (overrides = {}) => ({
    title: "T",
    tags: ["a"],
    private: false,
    updated_at: "",
    id: null,
    organization_url_name: null,
    slide: false,
    ignorePublish: false,
    ...overrides,
  });

  test("ISO 8601 の updated_at はシングルクォートで囲む (qiita-cli が Date と解釈しないように)", () => {
    const out = stringifyFrontmatter(baseFm({ updated_at: "2026-11-28T11:53:31+09:00" }));
    assert.match(out, /^updated_at: '2026-11-28T11:53:31\+09:00'$/m);
    // 出力を YAML 1.1 (timestamp 型あり) で読んでも文字列のまま
    const parsed = YAML.parse(out, { version: "1.1" });
    assert.equal(typeof parsed.updated_at, "string");
    assert.equal(parsed.updated_at, "2026-11-28T11:53:31+09:00");
  });

  test("updated_at が空文字なら従来どおり ''", () => {
    assert.match(stringifyFrontmatter(baseFm({ updated_at: "" })), /^updated_at: ''$/m);
  });

  test("日付形式のタイトルもクォートされる", () => {
    assert.match(stringifyFrontmatter(baseFm({ title: "2026-11-28" })), /^title: '2026-11-28'$/m);
  });

  test("日付 / 日時に見える各種の書式をクォートする", () => {
    for (const value of [
      "2026-11-28",
      "2026-1-2",
      "2026-11-28T11:53:31Z",
      "2026-11-28t11:53:31.123Z",
      "2026-11-28 11:53:31",
      "2026-11-28 11:53:31 +9",
      "2026-11-28T11:53:31-05:00",
    ]) {
      const lines = stringifyFrontmatter(baseFm({ title: value })).split("\n");
      assert.equal(lines[0], `title: '${value}'`, value);
    }
  });

  test("日付に見えない文字列はクォートの有無を変えない", () => {
    const out = stringifyFrontmatter(
      baseFm({ title: "2026-11-28 のリリースノート", tags: ["Unity", "初心者", "C#", "2026"], id: "abc123" }),
    );
    assert.match(out, /^title: 2026-11-28 のリリースノート$/m);
    assert.match(out, /^ {2}- Unity$/m);
    assert.match(out, /^ {2}- 初心者$/m);
    assert.match(out, /^ {2}- "2026"$/m); // 数値っぽい文字列は従来どおり yaml ライブラリが二重引用符でクォートする
    assert.match(out, /^id: abc123$/m);
    const plain = stringifyFrontmatter(baseFm({ title: "テスト記事", tags: ["Unity", "VRChat", "C#"] }));
    assert.match(plain, /^title: テスト記事$/m);
    assert.match(plain, /^ {2}- Unity\n {2}- VRChat\n {2}- C#$/m);
  });
});

describe("本文変換: 囲み記法", () => {
  test(":::message / :::message alert", () => {
    assert.equal(body(":::message\nhello\n:::"), ":::note info\nhello\n:::");
    assert.equal(body(":::message alert\nhello\n:::"), ":::note warn\nhello\n:::");
  });

  test(":::details は <details> に変換する", () => {
    assert.equal(
      body(":::details 詳細タイトル\n中身\n:::"),
      "<details><summary>詳細タイトル</summary>\n\n中身\n\n</details>",
    );
  });

  test(":::details の中身が空行から始まっても空行は増えない", () => {
    assert.equal(
      body(":::details T\n\n中身\n\n:::"),
      "<details><summary>T</summary>\n\n中身\n\n</details>",
    );
  });

  test("ネスト (:::: details の中の :::message) を壊さない", () => {
    assert.equal(
      body("::::details T\n:::message\nm\n:::\n::::"),
      "<details><summary>T</summary>\n\n:::note info\nm\n:::\n\n</details>",
    );
  });

  test("未対応の :::xxx は警告してそのまま残す", () => {
    const { warnings, warn } = collect();
    assert.equal(body(":::foo\nx\n:::", { warn }), ":::foo\nx\n:::");
    assert.equal(warnings.length, 1);
  });
});

describe("本文変換: 埋め込み", () => {
  test("card / github / tweet は URL だけの行になる", () => {
    assert.equal(body("@[card](https://example.com/a)"), "https://example.com/a");
    assert.equal(body("@[github](https://github.com/o/r)"), "https://github.com/o/r");
    assert.equal(body("@[tweet](https://twitter.com/u/status/1)"), "https://twitter.com/u/status/1");
  });

  test("youtube は ID から watch URL になる", () => {
    assert.equal(body("@[youtube](abc_DEF-12)"), "https://www.youtube.com/watch?v=abc_DEF-12");
  });

  test("codepen など URL が取れるものは URL 行になる", () => {
    assert.equal(body("@[codepen](https://codepen.io/u/pen/x)"), "https://codepen.io/u/pen/x");
  });

  test("URL が取れない埋め込みは警告してそのまま残す", () => {
    const { warnings, warn } = collect();
    assert.equal(body("@[codepen](not a url)", { warn }), "@[codepen](not a url)");
    assert.equal(warnings.length, 1);
  });
});

describe("本文変換: 画像", () => {
  test("/images/ 始まりは raw.githubusercontent.com の URL になる", () => {
    assert.equal(
      body("![alt](/images/a.png)"),
      `![alt](https://raw.githubusercontent.com/${REPO}/main/images/a.png)`,
    );
  });

  test("http(s) の画像 URL は変換しない", () => {
    assert.equal(body("![a](https://example.com/a.png)"), "![a](https://example.com/a.png)");
  });

  test("サイズ指定 =250x / =x250 / =250x100 は <img> になる", () => {
    const src = `https://raw.githubusercontent.com/${REPO}/main/images/a.png`;
    assert.equal(body("![alt](/images/a.png =250x)"), `<img src="${src}" alt="alt" width="250">`);
    assert.equal(body("![alt](/images/a.png =x250)"), `<img src="${src}" alt="alt" height="250">`);
    assert.equal(
      body("![alt](/images/a.png =250x100)"),
      `<img src="${src}" alt="alt" width="250" height="100">`,
    );
  });

  test("http(s) の画像でもサイズ指定は <img> になる (URL は変えない)", () => {
    assert.equal(
      body("![a](https://example.com/a.png =100x)"),
      '<img src="https://example.com/a.png" alt="a" width="100">',
    );
  });

  test("GITHUB_REPOSITORY 相当の repo を差し替えられる", () => {
    assert.equal(
      convertImages("![a](/images/b.png)", "x/y"),
      "![a](https://raw.githubusercontent.com/x/y/main/images/b.png)",
    );
  });

  test("インラインコード内の画像記法は変換しない", () => {
    assert.equal(body("`![a](/images/a.png)` と ![b](/images/b.png)"),
      `\`![a](/images/a.png)\` と ![b](https://raw.githubusercontent.com/${REPO}/main/images/b.png)`);
  });
});

describe("本文変換: コードフェンス / 数式", () => {
  test("diff js は diff_js になり、lang:filename は維持される", () => {
    assert.equal(body("```diff js\n- a\n+ b\n```"), "```diff_js\n- a\n+ b\n```");
    assert.equal(body("```diff js:file.js\n+ b\n```"), "```diff_js:file.js\n+ b\n```");
    assert.equal(body("```js:file.js\nx\n```"), "```js:file.js\nx\n```");
    assert.equal(body("```mermaid\ngraph TD\n```"), "```mermaid\ngraph TD\n```");
  });

  test("``` の内側は一切変換しない", () => {
    const src = [
      "```md",
      ":::message",
      "@[card](https://example.com)",
      "![a](/images/a.png)",
      "$$",
      ":::",
      "```",
    ].join("\n");
    assert.equal(body(src), src);
  });

  test("~~~ の内側も変換しない。短い ``` では閉じない", () => {
    const src = "~~~md\n```\n:::message\n~~~";
    assert.equal(body(src), src);
  });

  test("フェンスを閉じたあとは再び変換される", () => {
    assert.equal(body("```\n:::message\n```\n:::message\n:::"), "```\n:::message\n```\n:::note info\n:::");
  });

  test("$$ ブロックは math フェンスになる (行内 $..$ はそのまま)", () => {
    assert.equal(body("$$\nE=mc^2\n$$"), "```math\nE=mc^2\n```");
    assert.equal(body("インライン $a+b$ です"), "インライン $a+b$ です");
  });

  test("閉じていない $$ は警告する", () => {
    const { warnings, warn } = collect();
    body("$$\nx", { warn });
    assert.equal(warnings.length, 1);
  });
});

describe("1 記事の生成 (buildQiitaArticle)", () => {
  test("qiita: true が無い記事は対象外 (null)", () => {
    const text = "---\ntitle: x\ntopics: [a]\npublished: true\n---\n\nbody\n";
    assert.equal(buildQiitaArticle({ slug: "s", zennText: text }), null);
    const off = text.replace("published: true", "published: true\nqiita: false");
    assert.equal(buildQiitaArticle({ slug: "s", zennText: off }), null);
  });

  test("qiita: true + published: true は公開用 frontmatter + マーカー付きで新規生成", () => {
    const r = buildQiitaArticle({ slug: "my-slug", zennText: zennArticle({ published: true }), repo: REPO });
    assert.equal(r.status, "generated");
    const { data, body: b } = splitFrontmatter(r.content);
    assert.equal(data.title, "テスト記事");
    assert.deepEqual(data.tags, ["Unity", "VRChat", "C#"]);
    assert.equal(data.private, false);
    assert.equal(data.ignorePublish, false);
    assert.equal(data.updated_at, "");
    assert.equal(data.id, null);
    assert.equal(data.organization_url_name, null);
    assert.equal(data.slide, false);
    assert.ok(!("qiita" in data) && !("emoji" in data) && !("published" in data));
    assert.equal(b.trim().split("\n")[0], marker("my-slug"));
    assert.ok(b.includes("本文です。"));
    assert.ok(isGeneratedFile(r.content));
  });

  test("qiita: true + published: false は private: true / ignorePublish: true", () => {
    const r = buildQiitaArticle({ slug: "s", zennText: zennArticle({ published: false }), repo: REPO });
    const { data } = splitFrontmatter(r.content);
    assert.equal(data.private, true);
    assert.equal(data.ignorePublish, true);
  });

  test("qiita: true + published: false + qiita_private: true は private: true / ignorePublish: false で、qiita_private キーは出力しない", () => {
    const r = buildQiitaArticle({
      slug: "s",
      zennText: zennArticle({ published: false, extra: "qiita_private: true\n" }),
      repo: REPO,
    });
    assert.equal(r.status, "generated");
    const { data } = splitFrontmatter(r.content);
    assert.equal(data.private, true);
    assert.equal(data.ignorePublish, false);
    assert.ok(!("qiita_private" in data));
  });

  test("qiita: true + published: true + qiita_private: true は公開 (private: false)", () => {
    const r = buildQiitaArticle({
      slug: "s",
      zennText: zennArticle({ published: true, extra: "qiita_private: true\n" }),
      repo: REPO,
    });
    const { data } = splitFrontmatter(r.content);
    assert.equal(data.private, false);
    assert.equal(data.ignorePublish, false);
  });

  test("qiita_private: false / 文字列 \"true\" の下書きは従来どおり ignorePublish: true", () => {
    for (const value of ["false", '"true"']) {
      const r = buildQiitaArticle({
        slug: "s",
        zennText: zennArticle({ published: false, extra: `qiita_private: ${value}\n` }),
        repo: REPO,
      });
      const { data } = splitFrontmatter(r.content);
      assert.equal(data.private, true, `qiita_private: ${value}`);
      assert.equal(data.ignorePublish, true, `qiita_private: ${value}`);
    }
  });

  test("qiita: true が無ければ qiita_private: true でも対象外 (null)", () => {
    const text = "---\ntitle: x\ntopics: [a]\npublished: false\nqiita_private: true\n---\n\nbody\n";
    assert.equal(buildQiitaArticle({ slug: "s", zennText: text }), null);
  });

  test("生成した frontmatter は qiita-cli の書式 (リスト形式の tags 等) になる", () => {
    const r = buildQiitaArticle({ slug: "s", zennText: zennArticle(), repo: REPO });
    assert.match(r.content, /^---\ntitle: テスト記事\ntags:\n  - Unity\n  - VRChat\n  - C#\nprivate: false\nupdated_at: ''\nid: null\n/);
  });

  test("既存 public の id / updated_at を引き継ぎ、本文変更時は更新になる", () => {
    const first = buildQiitaArticle({ slug: "s", zennText: zennArticle(), repo: REPO });
    // qiita-cli が書き戻した状態を模す
    const written = first.content
      .replace("updated_at: ''", "updated_at: 2026-03-04T05:06:07+09:00")
      .replace("id: null", "id: 0123456789abcdef0123");
    const changed = zennArticle().replace("本文です。", "本文を変えました。");
    const r = buildQiitaArticle({ slug: "s", zennText: changed, existingText: written, repo: REPO });
    assert.equal(r.status, "updated");
    const { data } = splitFrontmatter(r.content);
    assert.equal(data.id, "0123456789abcdef0123");
    assert.equal(data.updated_at, "2026-03-04T05:06:07+09:00");
    assert.ok(r.content.includes("本文を変えました。"));
  });

  test("既存の updated_at (クォートなしの ISO 8601) を引き継ぐと、出力はクォート付きになる", () => {
    const first = buildQiitaArticle({ slug: "s", zennText: zennArticle(), repo: REPO });
    const written = first.content.replace("updated_at: ''", "updated_at: 2026-11-28T11:53:31+09:00");
    const r = buildQiitaArticle({
      slug: "s",
      zennText: zennArticle().replace("本文です。", "変更"),
      existingText: written,
      repo: REPO,
    });
    assert.match(r.content, /^updated_at: '2026-11-28T11:53:31\+09:00'$/m);
    // qiita-cli (js-yaml 系 = YAML 1.1 の timestamp 型あり) が読んでも Date にならない
    const m = r.content.match(/^---\n([\s\S]*?)\n---\n/);
    assert.equal(typeof YAML.parse(m[1], { version: "1.1" }).updated_at, "string");
  });

  test("id が数値っぽくても文字列のまま引き継ぐ", () => {
    const first = buildQiitaArticle({ slug: "s", zennText: zennArticle(), repo: REPO });
    const written = first.content.replace("id: null", "id: '12345678901234567890'");
    const r = buildQiitaArticle({
      slug: "s",
      zennText: zennArticle().replace("本文です。", "変更"),
      existingText: written,
      repo: REPO,
    });
    assert.equal(splitFrontmatter(r.content).data.id, "12345678901234567890");
  });

  test("結果が既存と同じなら unchanged (書式の揺れ・CRLF を吸収する)", () => {
    const first = buildQiitaArticle({ slug: "s", zennText: zennArticle(), repo: REPO });
    const again = buildQiitaArticle({ slug: "s", zennText: zennArticle(), existingText: first.content, repo: REPO });
    assert.equal(again.status, "unchanged");
    const crlf = first.content.replace(/\n/g, "\r\n");
    assert.equal(
      buildQiitaArticle({ slug: "s", zennText: zennArticle(), existingText: crlf, repo: REPO }).status,
      "unchanged",
    );
    // gray-matter / js-yaml が書き戻す形式 (tags のインデントなし等) でも同じ
    const rewritten = first.content.replace("tags:\n  - Unity\n  - VRChat\n  - C#", "tags:\n  - Unity\n  - VRChat\n  - 'C#'");
    assert.equal(
      buildQiitaArticle({ slug: "s", zennText: zennArticle(), existingText: rewritten, repo: REPO }).status,
      "unchanged",
    );
  });

  test("マーカーの無い既存 public/<slug>.md があればエラー (上書きしない)", () => {
    const handwritten = "---\ntitle: 手書き\ntags:\n  - a\nprivate: false\nupdated_at: ''\nid: abc\norganization_url_name: null\nslide: false\nignorePublish: false\n---\n\n手書きの記事\n";
    assert.throws(
      () => buildQiitaArticle({ slug: "s", zennText: zennArticle(), existingText: handwritten, repo: REPO }),
      /自動生成されたファイルではない/,
    );
  });

  test("published を true から false に戻すと ignorePublish: true になり id は保持される", () => {
    const first = buildQiitaArticle({ slug: "s", zennText: zennArticle(), repo: REPO });
    const written = first.content.replace("id: null", "id: abc");
    const r = buildQiitaArticle({ slug: "s", zennText: zennArticle({ published: false }), existingText: written, repo: REPO });
    const { data } = splitFrontmatter(r.content);
    assert.equal(r.status, "updated");
    assert.equal(data.ignorePublish, true);
    assert.equal(data.id, "abc");
  });

  test("qiita-cli が書き戻す posting_campaign_* を保持する (差分を作らない)", () => {
    const first = buildQiitaArticle({ slug: "s", zennText: zennArticle(), repo: REPO });
    const written = first.content.replace(
      "ignorePublish: false\n",
      "ignorePublish: false\nposting_campaign_uuid: null\nagreed_posting_campaign_term: false\n",
    );
    const r = buildQiitaArticle({ slug: "s", zennText: zennArticle(), existingText: written, repo: REPO });
    assert.equal(r.status, "unchanged");
    const changed = buildQiitaArticle({
      slug: "s",
      zennText: zennArticle().replace("本文です。", "変更"),
      existingText: written,
      repo: REPO,
    });
    assert.match(changed.content, /posting_campaign_uuid: null\nagreed_posting_campaign_term: false\n/);
  });
});

describe("全記事の処理 (generateAll)", () => {
  const setup = (articles, publics = {}) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "zenn-to-qiita-"));
    fs.mkdirSync(path.join(root, "articles"));
    fs.mkdirSync(path.join(root, "public"));
    for (const [name, text] of Object.entries(articles)) {
      fs.writeFileSync(path.join(root, "articles", name), text);
    }
    for (const [name, text] of Object.entries(publics)) {
      fs.writeFileSync(path.join(root, "public", name), text);
    }
    return {
      root,
      run: (opts = {}) =>
        generateAll({
          articlesDir: path.join(root, "articles"),
          publicDir: path.join(root, "public"),
          repo: REPO,
          log: () => {},
          warn: () => {},
          ...opts,
        }),
      read: (name) => fs.readFileSync(path.join(root, "public", name), "utf8"),
      exists: (name) => fs.existsSync(path.join(root, "public", name)),
    };
  };

  test("生成 / 変更なし / スキップが集計される。2 回目は何も書き込まない", () => {
    const t = setup({
      "a.md": zennArticle(),
      "b.md": "---\ntitle: b\ntopics: [x]\npublished: true\n---\n\nqiita なし\n",
    });
    try {
      const r1 = t.run();
      assert.deepEqual([r1.generated, r1.updated, r1.unchanged, r1.skipped], [1, 0, 0, 1]);
      assert.ok(t.exists("a.md"));
      assert.ok(!t.exists("b.md"));
      assert.equal(formatSummary(r1), "生成 1 / 更新 0 / 変更なし 0 / スキップ 1");

      const mtime = fs.statSync(path.join(t.root, "public", "a.md")).mtimeMs;
      const r2 = t.run();
      assert.deepEqual([r2.generated, r2.updated, r2.unchanged, r2.skipped], [0, 0, 1, 1]);
      assert.equal(fs.statSync(path.join(t.root, "public", "a.md")).mtimeMs, mtime);
    } finally {
      fs.rmSync(t.root, { recursive: true, force: true });
    }
  });

  test("--dry-run は書き込まない", () => {
    const t = setup({ "a.md": zennArticle() });
    try {
      const logs = [];
      const r = t.run({ dryRun: true, log: (m) => logs.push(m) });
      assert.equal(r.generated, 1);
      assert.ok(!t.exists("a.md"));
      assert.ok(logs.some((l) => l.includes("[dry-run]") && l.includes("a.md")));
    } finally {
      fs.rmSync(t.root, { recursive: true, force: true });
    }
  });

  test("マーカー無しの衝突は errors に入り、ファイルは上書きされず、他の記事は処理される", () => {
    const handwritten = "---\ntitle: 手書き\ntags:\n  - a\nprivate: false\nupdated_at: ''\nid: abc\norganization_url_name: null\nslide: false\nignorePublish: false\n---\n\n手書き\n";
    const t = setup({ "a.md": zennArticle(), "c.md": zennArticle() }, { "a.md": handwritten });
    try {
      const r = t.run();
      assert.equal(r.errors.length, 1);
      assert.equal(r.errors[0].slug, "a");
      assert.equal(t.read("a.md"), handwritten);
      assert.ok(t.exists("c.md"));
      assert.equal(r.generated, 1);
    } finally {
      fs.rmSync(t.root, { recursive: true, force: true });
    }
  });

  test("qiita: true を外しても既存の public/<slug>.md は削除されない", () => {
    const t = setup({ "a.md": zennArticle() });
    try {
      t.run();
      const before = t.read("a.md");
      fs.writeFileSync(
        path.join(t.root, "articles", "a.md"),
        zennArticle().replace("qiita: true\n", ""),
      );
      const r = t.run();
      assert.equal(r.skipped, 1);
      assert.equal(t.read("a.md"), before);
    } finally {
      fs.rmSync(t.root, { recursive: true, force: true });
    }
  });

  test("書き戻された id が次回生成でも失われない", () => {
    const t = setup({ "a.md": zennArticle() });
    try {
      t.run();
      fs.writeFileSync(
        path.join(t.root, "public", "a.md"),
        t.read("a.md").replace("id: null", "id: abcdef0123456789abcd"),
      );
      fs.writeFileSync(
        path.join(t.root, "articles", "a.md"),
        zennArticle().replace("本文です。", "更新後の本文です。"),
      );
      const r = t.run();
      assert.equal(r.updated, 1);
      assert.match(t.read("a.md"), /id: abcdef0123456789abcd/);
      assert.match(t.read("a.md"), /更新後の本文です。/);
    } finally {
      fs.rmSync(t.root, { recursive: true, force: true });
    }
  });

  test("既存 public に updated_at: '…' (qiita-cli の書き戻し形式) があっても保持され、再生成は冪等 (2 回目は unchanged)", () => {
    const t = setup({ "a.md": zennArticle() });
    try {
      t.run();
      // qiita-cli が書き戻した状態を模す (updated_at はシングルクォート付き)
      fs.writeFileSync(
        path.join(t.root, "public", "a.md"),
        t
          .read("a.md")
          .replace("id: null", "id: 9a8aba783d4a5ee7b2d4")
          .replace("updated_at: ''", "updated_at: '2026-11-28T11:53:31+09:00'"),
      );
      const before = t.read("a.md");
      const mtime = fs.statSync(path.join(t.root, "public", "a.md")).mtimeMs;

      const r = t.run();
      assert.deepEqual([r.generated, r.updated, r.unchanged], [0, 0, 1]);
      assert.equal(t.read("a.md"), before);
      assert.equal(fs.statSync(path.join(t.root, "public", "a.md")).mtimeMs, mtime);

      // 本文を変えて更新しても、updated_at はクォート付きのまま。その後の再生成は unchanged
      fs.writeFileSync(
        path.join(t.root, "articles", "a.md"),
        zennArticle().replace("本文です。", "更新後の本文です。"),
      );
      const r2 = t.run();
      assert.equal(r2.updated, 1);
      assert.match(t.read("a.md"), /^updated_at: '2026-11-28T11:53:31\+09:00'$/m);
      const r3 = t.run();
      assert.deepEqual([r3.generated, r3.updated, r3.unchanged], [0, 0, 1]);
    } finally {
      fs.rmSync(t.root, { recursive: true, force: true });
    }
  });

  test("Qiita が正規化したタグの綴り (Vcc) が public に残っていれば、Zenn 側が VCC のままでも再生成は unchanged で tags も変わらない", () => {
    const zennText = zennArticle().replace('topics: ["Unity", "VRChat", "C#"]', 'topics: ["Unity", "VCC"]');
    const t = setup({ "a.md": zennText });
    try {
      t.run();
      assert.match(t.read("a.md"), /^ {2}- VCC$/m);
      // qiita-cli が Qiita の正規化結果 (VCC -> Vcc) を書き戻した状態を模す
      fs.writeFileSync(
        path.join(t.root, "public", "a.md"),
        t
          .read("a.md")
          .replace("  - VCC\n", "  - Vcc\n")
          .replace("id: null", "id: 9a8aba783d4a5ee7b2d4")
          .replace("updated_at: ''", "updated_at: '2026-12-03T23:36:05+09:00'"),
      );
      const before = t.read("a.md");
      assert.match(before, /^ {2}- Vcc$/m);
      const mtime = fs.statSync(path.join(t.root, "public", "a.md")).mtimeMs;

      const r = t.run();
      assert.deepEqual([r.generated, r.updated, r.unchanged], [0, 0, 1]);
      assert.equal(t.read("a.md"), before);
      assert.equal(fs.statSync(path.join(t.root, "public", "a.md")).mtimeMs, mtime);
      assert.deepEqual(splitFrontmatter(t.read("a.md")).data.tags, ["Unity", "Vcc"]);

      // 本文を変えて更新しても、tags は Vcc のまま。その後の再生成は unchanged
      fs.writeFileSync(
        path.join(t.root, "articles", "a.md"),
        zennText.replace("本文です。", "更新後の本文です。"),
      );
      const r2 = t.run();
      assert.equal(r2.updated, 1);
      assert.deepEqual(splitFrontmatter(t.read("a.md")).data.tags, ["Unity", "Vcc"]);
      const r3 = t.run();
      assert.deepEqual([r3.generated, r3.updated, r3.unchanged], [0, 0, 1]);
    } finally {
      fs.rmSync(t.root, { recursive: true, force: true });
    }
  });

  test("既存 public (id あり) の記事に qiita_private: true を足すと id / updated_at は保持され ignorePublish だけ false になる", () => {
    const t = setup({ "a.md": zennArticle({ published: false }) });
    try {
      t.run();
      assert.match(t.read("a.md"), /ignorePublish: true/);
      // qiita-cli が書き戻した状態を模す
      fs.writeFileSync(
        path.join(t.root, "public", "a.md"),
        t
          .read("a.md")
          .replace("id: null", "id: 9a8aba783d4a5ee7b2d4")
          .replace("updated_at: ''", "updated_at: 2026-03-04T05:06:07+09:00"),
      );
      fs.writeFileSync(
        path.join(t.root, "articles", "a.md"),
        zennArticle({ published: false, extra: "qiita_private: true\n" }),
      );
      const r = t.run();
      assert.equal(r.updated, 1);
      assert.equal(r.errors.length, 0);
      const { data } = splitFrontmatter(t.read("a.md"));
      assert.equal(data.id, "9a8aba783d4a5ee7b2d4");
      assert.equal(data.updated_at, "2026-03-04T05:06:07+09:00");
      assert.equal(data.private, true);
      assert.equal(data.ignorePublish, false);

      // 2 回目は変更なし
      const r2 = t.run();
      assert.deepEqual([r2.generated, r2.updated, r2.unchanged], [0, 0, 1]);
    } finally {
      fs.rmSync(t.root, { recursive: true, force: true });
    }
  });

  test("qiita_private: true で topics が空の記事は errors に入り、他の記事は処理される", () => {
    const noTopics = "---\ntitle: x\ntopics: []\npublished: false\nqiita: true\nqiita_private: true\n---\n\nbody\n";
    const t = setup({ "a.md": noTopics, "c.md": zennArticle() });
    try {
      const r = t.run();
      assert.equal(r.errors.length, 1);
      assert.equal(r.errors[0].slug, "a");
      assert.match(r.errors[0].message, /qiita_private: true/);
      assert.ok(!t.exists("a.md"));
      assert.ok(t.exists("c.md"));
    } finally {
      fs.rmSync(t.root, { recursive: true, force: true });
    }
  });

  test("壊れた frontmatter は qiita: true が無ければ警告してスキップ、あればエラー", () => {
    const broken = "---\ntitle: [unclosed\n---\n\nx\n";
    const brokenQiita = "---\ntitle: [unclosed\nqiita: true\n---\n\nx\n";
    const t = setup({ "x.md": broken, "y.md": brokenQiita });
    try {
      const r = t.run();
      assert.equal(r.skipped, 1);
      assert.equal(r.errors.length, 1);
      assert.equal(r.errors[0].slug, "y");
    } finally {
      fs.rmSync(t.root, { recursive: true, force: true });
    }
  });
});
