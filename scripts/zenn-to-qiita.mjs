// Zenn 記事 (articles/<slug>.md) をマスターに、Qiita 用記事 (public/<slug>.md) を生成する。
//
// - frontmatter に `qiita: true` が付いた記事だけが対象。
// - 変換ルールは README の「Zenn をマスターに Qiita へ同時投稿する」を参照。
// - 純粋関数は export してあり、CLI として実行されたときだけ全記事を処理する。
//
// 使い方: node scripts/zenn-to-qiita.mjs [--dry-run] [--root <dir>]

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import YAML from "yaml";

export const DEFAULT_REPO = "fukuda-A-HU/blog";
const MAX_TAGS = 5;

// 自動生成ファイルの目印。本文の先頭に置く。
export const marker = (slug) =>
  `<!-- このファイルは articles/${slug}.md から自動生成されています。直接編集しないでください。 -->`;
const MARKER_RE =
  /^<!-- このファイルは articles\/[^\s]+\.md から自動生成されています。直接編集しないでください。 -->$/;

const defaultWarn = (message) => console.error(`[warn] ${message}`);

const normalizeNewlines = (text) => text.replace(/\r\n?/g, "\n");

// ---------------------------------------------------------------------------
// frontmatter
// ---------------------------------------------------------------------------

/**
 * `---` で囲まれた frontmatter と本文に分ける。frontmatter が無ければ data は {}。
 * YAML として壊れている場合は例外を投げる。
 */
export function splitFrontmatter(text) {
  const normalized = normalizeNewlines(text).replace(/^﻿/, "");
  const m = normalized.match(/^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  if (!m) return { data: {}, body: normalized, hasFrontmatter: false };
  const parsed = YAML.parse(m[1]);
  const data = parsed && typeof parsed === "object" ? parsed : {};
  return {
    data,
    body: normalized.slice(m[0].length),
    hasFrontmatter: true,
  };
}

/** 本文の先頭が自動生成マーカーなら true。 */
export function isGeneratedFile(text) {
  const { body } = splitFrontmatter(text);
  const firstLine = body.trimStart().split("\n", 1)[0].trim();
  return MARKER_RE.test(firstLine);
}

/**
 * topics を、既存タグ (Qiita が正規化して書き戻した綴り) の大文字小文字に揃える。
 * Qiita は同じ綴りの既存タグがあるとその大文字小文字に正規化する (例: `VCC` -> `Vcc`)。
 * topics の綴りのまま再生成すると、毎回「差分あり」として再投稿 -> 書き戻しが繰り返されるため、
 * `toLowerCase()` が一致する既存タグがあればその綴りを採る。順序・個数は topics に従い、
 * 一致しない topic はそのまま。existingTags が配列でない・文字列以外の要素は無視する。
 */
function adoptExistingTagCase(topics, existingTags) {
  if (!Array.isArray(existingTags)) return topics;
  const byLower = new Map();
  for (const tag of existingTags) {
    if (typeof tag !== "string") continue;
    const lower = tag.toLowerCase();
    if (!byLower.has(lower)) byLower.set(lower, tag);
  }
  return topics.map((t) => byLower.get(t.toLowerCase()) ?? t);
}

/**
 * Zenn の frontmatter から Qiita (qiita-cli 形式) の frontmatter を作る。
 * existing が与えられたら、id / updated_at / organization_url_name / slide を引き継ぐ。
 * tags は、既存タグと大文字小文字だけが違う topic について既存の綴りを採用する (Qiita の正規化に合わせる)。
 */
export function convertFrontmatter(zenn, existing = null, { warn = defaultWarn, slug = "" } = {}) {
  const label = slug ? `${slug}: ` : "";
  const title = zenn.title;
  if (typeof title !== "string" || title.trim() === "") {
    throw new Error(`${label}title が文字列として指定されていません`);
  }

  let topics = zenn.topics ?? [];
  if (!Array.isArray(topics)) {
    throw new Error(`${label}topics は配列で指定してください`);
  }
  topics = topics.map((t) => String(t));
  if (topics.length > MAX_TAGS) {
    warn(`${label}topics が ${topics.length} 個あるため、先頭 ${MAX_TAGS} 個だけを tags にします`);
    topics = topics.slice(0, MAX_TAGS);
  }

  const published = zenn.published === true;
  // Zenn は下書きのまま Qiita へ限定共有 (private) で投稿・更新したいときの任意キー。
  // `qiita: true` の記事だけがここに来る (buildQiitaArticle が先に絞る)。published: true のときは無視される
  const qiitaPrivate = !published && zenn.qiita_private === true;
  if ((published || qiitaPrivate) && topics.length === 0) {
    // qiita-cli は tags が 0 個だと publish --all 全体を失敗させるため、先に止める
    throw new Error(
      `${label}published: true または qiita_private: true の記事には topics が 1 つ以上必要です (Qiita のタグ)`,
    );
  }

  const ex = existing ?? {};
  const pick = (key, fallback) => (ex[key] === undefined ? fallback : ex[key]);
  const asStringOrNull = (v) => (v === null || v === undefined ? null : String(v));

  const fm = {
    title,
    tags: adoptExistingTagCase(topics, ex.tags),
    private: !published,
    updated_at: asStringOrNull(pick("updated_at", "")) ?? "",
    id: asStringOrNull(pick("id", null)),
    organization_url_name: asStringOrNull(pick("organization_url_name", null)),
    slide: pick("slide", false) === true,
    // 未公開の Zenn 記事は Qiita に投稿させない (qiita-cli は ignorePublish: true を除外する)。
    // ただし qiita_private: true なら private: true のまま限定共有として投稿・更新させる
    ignorePublish: !published && !qiitaPrivate,
  };
  // qiita-cli が書き戻すキャンペーン関連キーは、あれば保持する (差分を作らないため)
  if (ex.posting_campaign_uuid !== undefined) {
    fm.posting_campaign_uuid = asStringOrNull(ex.posting_campaign_uuid);
  }
  if (ex.agreed_posting_campaign_term !== undefined) {
    fm.agreed_posting_campaign_term = ex.agreed_posting_campaign_term === true;
  }
  return fm;
}

// YAML 1.1 のタイムスタンプ / 日付に見える文字列。yaml ライブラリ (YAML 1.2 core schema) は
// これをクォートしないが、qiita-cli (js-yaml) はクォートなしだと Date として読んでしまい、
// 「updated_at は文字列で入力してください」で publish が失敗する。そのため必ずクォートする。
const YAML11_TIMESTAMP_RE =
  /^\d{4}-\d{1,2}-\d{1,2}(?:[Tt ]\d{1,2}:\d{2}:\d{2}(?:\.\d*)?(?:[ \t]*(?:Z|[+-]\d{1,2}(?::\d{2})?))?)?$/;

function yamlScalar(value) {
  if (value === null || value === undefined) return "null";
  if (typeof value === "boolean" || typeof value === "number") return String(value);
  if (value === "") return "''";
  const str = String(value);
  if (YAML11_TIMESTAMP_RE.test(str)) return `'${str.replace(/'/g, "''")}'`;
  return YAML.stringify(str, { lineWidth: 0 }).trimEnd();
}

/** qiita-cli の書式に合わせた frontmatter 文字列 (前後の `---` は含まない)。 */
export function stringifyFrontmatter(fm) {
  const lines = [`title: ${yamlScalar(fm.title)}`];
  if (fm.tags.length === 0) {
    lines.push("tags: []");
  } else {
    lines.push("tags:");
    for (const tag of fm.tags) lines.push(`  - ${yamlScalar(tag)}`);
  }
  lines.push(`private: ${fm.private}`);
  lines.push(`updated_at: ${yamlScalar(fm.updated_at)}`);
  lines.push(`id: ${yamlScalar(fm.id)}`);
  lines.push(`organization_url_name: ${yamlScalar(fm.organization_url_name)}`);
  lines.push(`slide: ${fm.slide}`);
  lines.push(`ignorePublish: ${fm.ignorePublish}`);
  if (fm.posting_campaign_uuid !== undefined) {
    lines.push(`posting_campaign_uuid: ${yamlScalar(fm.posting_campaign_uuid)}`);
  }
  if (fm.agreed_posting_campaign_term !== undefined) {
    lines.push(`agreed_posting_campaign_term: ${fm.agreed_posting_campaign_term}`);
  }
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// 本文
// ---------------------------------------------------------------------------

const escapeHtml = (s) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttr = (s) => escapeHtml(s).replace(/"/g, "&quot;");

/** インラインコード (`...`) の外側だけに fn を適用する。 */
function mapOutsideInlineCode(line, fn) {
  const codeRe = /(`+)(?!`)[\s\S]*?[^`]\1(?!`)/g;
  let result = "";
  let last = 0;
  for (const m of line.matchAll(codeRe)) {
    result += fn(line.slice(last, m.index)) + m[0];
    last = m.index + m[0].length;
  }
  return result + fn(line.slice(last));
}

/** `![alt](/images/x.png =250x)` などを Qiita 向けに変換する。 */
export function convertImages(text, repo = DEFAULT_REPO) {
  const imageRe = /!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+=(\d*)x(\d*))?\s*\)/g;
  return text.replace(imageRe, (whole, alt, src, width, height) => {
    const url = /^\/(?!\/)/.test(src)
      ? `https://raw.githubusercontent.com/${repo}/main${src}`
      : src;
    if (width || height) {
      const attrs = [`src="${escapeAttr(url)}"`, `alt="${escapeAttr(alt)}"`];
      if (width) attrs.push(`width="${width}"`);
      if (height) attrs.push(`height="${height}"`);
      return `<img ${attrs.join(" ")}>`;
    }
    return `![${alt}](${url})`;
  });
}

/** `@[kind](arg)` の変換結果。変換できなければ null。 */
function embedToUrl(kind, arg) {
  const value = arg.trim();
  if (kind === "youtube" && /^[\w-]+$/.test(value)) {
    return `https://www.youtube.com/watch?v=${value}`;
  }
  if (/^https?:\/\//.test(value)) return value;
  return null;
}

function convertFenceInfo(info) {
  // Zenn: ```diff js  ->  Qiita: ```diff_js   (```diff js:name.js -> ```diff_js:name.js)
  return info.replace(/^(\s*)diff\s+([^\s:]+)/, "$1diff_$2");
}

/**
 * Zenn 記法の本文を Qiita 記法に変換する。コードフェンス (``` / ~~~) の内側は変換しない。
 * 変換できない Zenn 独自記法は warn に通知し、そのまま残す。
 */
export function convertBody(body, { repo = DEFAULT_REPO, warn = defaultWarn } = {}) {
  const lines = normalizeNewlines(body).split("\n");
  const out = [];
  let fence = null; // { char, len }
  let inMath = false;
  let skipBlank = false;
  const containers = []; // { type: "message" | "details" | "unknown", colons: number }

  const pushBlank = () => {
    if (out.length > 0 && out[out.length - 1] !== "") out.push("");
  };

  lines.forEach((line, i) => {
    const lineNo = i + 1;

    if (skipBlank) {
      skipBlank = false;
      if (line.trim() === "") return;
    }

    // コードフェンスの内側
    if (fence) {
      const close = line.match(/^\s*(`{3,}|~{3,})\s*$/);
      if (close && close[1][0] === fence.char && close[1].length >= fence.len) fence = null;
      out.push(line);
      return;
    }

    // 数式ブロックの内側
    if (inMath) {
      if (line.trim() === "$$") {
        inMath = false;
        out.push(`${line.match(/^\s*/)[0]}\`\`\``);
      } else {
        out.push(line);
      }
      return;
    }

    // コードフェンスの開始
    const open = line.match(/^(\s*)(`{3,}|~{3,})(.*)$/);
    if (open && !(open[2][0] === "`" && open[3].includes("`"))) {
      fence = { char: open[2][0], len: open[2].length };
      out.push(`${open[1]}${open[2]}${convertFenceInfo(open[3])}`);
      return;
    }

    // 数式ブロックの開始
    if (line.trim() === "$$") {
      inMath = true;
      out.push(`${line.match(/^\s*/)[0]}\`\`\`math`);
      return;
    }

    // :::message / :::details / 閉じの :::
    const containerOpen = line.match(/^(\s*)(:{3,})([A-Za-z][\w-]*)(?:[ \t]+(.*?))?[ \t]*$/);
    if (containerOpen) {
      const [, indent, colons, name, arg = ""] = containerOpen;
      if (name === "message") {
        containers.push({ type: "message", colons: colons.length });
        out.push(`${indent}${colons}note ${arg === "alert" ? "warn" : "info"}`);
        return;
      }
      if (name === "details") {
        containers.push({ type: "details", colons: colons.length });
        out.push(`${indent}<details><summary>${escapeHtml(arg || "詳細")}</summary>`);
        out.push("");
        skipBlank = true;
        return;
      }
      warn(`${lineNo} 行目: 未対応の Zenn 記法 "${colons}${name}" をそのまま残しました`);
      containers.push({ type: "unknown", colons: colons.length });
      out.push(line);
      return;
    }
    const containerClose = line.match(/^(\s*)(:{3,})[ \t]*$/);
    if (containerClose && containers.length > 0) {
      const n = containerClose[2].length;
      let idx = containers.length - 1;
      for (let k = containers.length - 1; k >= 0; k--) {
        if (containers[k].colons === n) {
          idx = k;
          break;
        }
      }
      const closed = containers[idx];
      containers.length = idx;
      if (closed.type === "details") {
        pushBlank();
        out.push(`${containerClose[1]}</details>`);
      } else {
        out.push(line);
      }
      return;
    }

    // 埋め込み @[kind](arg)
    const embed = line.match(/^\s*@\[([A-Za-z][\w-]*)\]\((.*)\)\s*$/);
    if (embed) {
      const url = embedToUrl(embed[1], embed[2]);
      if (url) {
        out.push(url);
      } else {
        warn(`${lineNo} 行目: Zenn の埋め込み "@[${embed[1]}]" から URL を取得できないため、そのまま残しました`);
        out.push(line);
      }
      return;
    }

    // 画像
    out.push(mapOutsideInlineCode(line, (segment) => convertImages(segment, repo)));
  });

  if (inMath) warn("閉じていない $$ の数式ブロックがあります");
  if (fence) warn("閉じていないコードフェンスがあります");
  return out.join("\n");
}

// ---------------------------------------------------------------------------
// 1 記事の生成
// ---------------------------------------------------------------------------

const COMPARED_KEYS = [
  "title",
  "tags",
  "private",
  "updated_at",
  "id",
  "organization_url_name",
  "slide",
  "ignorePublish",
  "posting_campaign_uuid",
  "agreed_posting_campaign_term",
];

function comparable(text) {
  const { data, body } = splitFrontmatter(text);
  const fm = {};
  for (const key of COMPARED_KEYS) {
    const v = data[key];
    fm[key] = v === undefined || v === null ? null : Array.isArray(v) ? v.map(String) : v;
    if (key === "id" || key === "updated_at" || key === "organization_url_name") {
      fm[key] = fm[key] === null ? null : String(fm[key]);
    }
  }
  // 空文字と null は同じ扱い (updated_at: '' の揺れを吸収)
  if (fm.updated_at === "") fm.updated_at = null;
  return JSON.stringify([fm, body.trim()]);
}

/** frontmatter と本文が (書式の違いを除いて) 同じなら true。 */
export function isSameArticle(a, b) {
  return comparable(a) === comparable(b);
}

/**
 * Zenn 記事 1 本から Qiita 記事を作る。
 * - `qiita: true` でなければ null (対象外)。
 * - existingText: 既存の public/<slug>.md。自動生成マーカーが無ければ例外 (手書き記事を壊さない)。
 * @returns {null | { content: string, status: "generated" | "updated" | "unchanged" }}
 */
export function buildQiitaArticle({ slug, zennText, existingText = null, repo = DEFAULT_REPO, warn = defaultWarn }) {
  const zenn = splitFrontmatter(zennText);
  if (zenn.data.qiita !== true) return null;

  if (existingText !== null && !isGeneratedFile(existingText)) {
    throw new Error(
      `public/${slug}.md は自動生成されたファイルではない (マーカーが無い) ため上書きしません。` +
        `手書きの Qiita 記事と slug が衝突しています。Zenn 側の slug を変えるか、public/${slug}.md を確認してください`,
    );
  }

  const existing = existingText === null ? null : splitFrontmatter(existingText).data;
  const fm = convertFrontmatter(zenn.data, existing, { warn, slug });
  const body = convertBody(zenn.body, { repo, warn: (m) => warn(`${slug}: ${m}`) })
    .replace(/^\n+/, "")
    .trimEnd();
  const content = `---\n${stringifyFrontmatter(fm)}\n---\n\n${marker(slug)}\n\n${body}\n`;

  if (existingText === null) return { content, status: "generated" };
  return { content, status: isSameArticle(existingText, content) ? "unchanged" : "updated" };
}

// ---------------------------------------------------------------------------
// 全記事の処理
// ---------------------------------------------------------------------------

/**
 * articles/*.md を走査して public/<slug>.md を生成・更新する。
 * エラーのあった記事は書き込まず、他の記事の処理は続ける (errors に集約)。
 */
export function generateAll({
  articlesDir,
  publicDir,
  dryRun = false,
  repo = process.env.GITHUB_REPOSITORY || DEFAULT_REPO,
  log = console.log,
  warn = defaultWarn,
} = {}) {
  const result = { generated: 0, updated: 0, unchanged: 0, skipped: 0, errors: [] };
  const files = fs.existsSync(articlesDir)
    ? fs.readdirSync(articlesDir).filter((f) => f.endsWith(".md")).sort()
    : [];

  for (const file of files) {
    const slug = file.replace(/\.md$/, "");
    const zennText = fs.readFileSync(path.join(articlesDir, file), "utf8");
    const target = path.join(publicDir, file);

    try {
      let existingText = null;
      if (fs.existsSync(target)) existingText = fs.readFileSync(target, "utf8");

      const built = buildQiitaArticle({ slug, zennText, existingText, repo, warn });
      if (built === null) {
        result.skipped++;
        continue;
      }

      if (built.status === "unchanged") {
        result.unchanged++;
        continue;
      }
      if (built.status === "generated") {
        result.generated++;
        log(`${dryRun ? "[dry-run] 生成予定" : "生成"}: public/${file}`);
      } else {
        result.updated++;
        log(`${dryRun ? "[dry-run] 更新予定" : "更新"}: public/${file}`);
      }
      if (!dryRun) {
        fs.mkdirSync(publicDir, { recursive: true });
        fs.writeFileSync(target, built.content, "utf8");
      }
    } catch (err) {
      // frontmatter の YAML が壊れた記事は、qiita: true が書かれている場合だけエラー扱いにする
      if (err instanceof YAML.YAMLParseError && !/^qiita:\s*true\s*$/m.test(zennText)) {
        warn(`${slug}: frontmatter を解析できないためスキップしました (${err.message})`);
        result.skipped++;
      } else {
        result.errors.push({ slug, message: err.message });
      }
    }
  }
  return result;
}

export function formatSummary(result) {
  const base = `生成 ${result.generated} / 更新 ${result.updated} / 変更なし ${result.unchanged} / スキップ ${result.skipped}`;
  return result.errors.length > 0 ? `${base} / エラー ${result.errors.length}` : base;
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function main(argv) {
  const dryRun = argv.includes("--dry-run");
  const rootIdx = argv.indexOf("--root");
  const root =
    rootIdx >= 0 && argv[rootIdx + 1]
      ? path.resolve(argv[rootIdx + 1])
      : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

  const result = generateAll({
    articlesDir: path.join(root, "articles"),
    publicDir: path.join(root, "public"),
    dryRun,
  });
  for (const e of result.errors) console.error(`[error] ${e.slug}: ${e.message}`);
  console.log(`${dryRun ? "[dry-run] " : ""}${formatSummary(result)}`);
  return result.errors.length > 0 ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
