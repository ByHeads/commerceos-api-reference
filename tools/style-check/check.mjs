#!/usr/bin/env node
// The style checks of this repository, in one script without dependencies (Node 22 or later).
//
//   node tools/style-check/check.mjs <check> [paths…] [--no-allow] [--print-allow] [--stats]
//
// Run it from the root of the repository. <check> is one of: links, blocks, gotchas, words, leaks, namespace,
// spelling, status, headings, or `all`. Paths (files or folders) narrow the findings that are printed; every
// check still reads the whole tree, because a link on one page is checked against the headings of another.
//
// Output: one line a finding, `path:line: [check] message`, then one summary line a check. The exit code is 1
// when a check that is an error has findings. `words` and `headings` are lists to read and never fail the run.
//
// A file `tools/style-check/<check>-allow.txt` holds the lines that were read and are fine. Each entry is
// `path: the text of the line, trimmed`; a finding on such a line is not printed. `--no-allow` prints them
// all the same, and `--print-allow` prints the findings as entries for such a file.
//
// The checks read the files of `git ls-files`. They write nothing.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";

const posix = path.posix;
const SELF = "tools/style-check/";
const GOT = "reference/common-gotchas.md";
const UPGRADING = "reference/upgrading-to-26-2-7.md";
const STYLE = "STYLE.md";
const TEMPLATES = "reference/integration-templates/";

// ------------------------------------------------------------------ the tree
const root = process.cwd();
let files;
try {
    files = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 }).split("\0").filter(Boolean);
} catch {
    console.error("check.mjs: run it from the root of the repository (git ls-files gave no answer)");
    process.exit(2);
}
const fileset = new Set(files);
const dirs = new Set();
for (const f of files) {
    let d = posix.dirname(f);
    while (d && d !== ".") {
        dirs.add(d);
        d = posix.dirname(d);
    }
}
const textCache = new Map();
function read(rel) {
    if (!textCache.has(rel)) {
        let text = null;
        try {
            text = readFileSync(path.join(root, rel), "utf8");
        } catch {
            text = null;
        }
        textCache.set(rel, text);
    }
    return textCache.get(rel);
}
const linesCache = new Map();
function linesOf(rel) {
    if (!linesCache.has(rel)) linesCache.set(rel, (read(rel) ?? "").split("\n"));
    return linesCache.get(rel);
}
// tracked files that are gone from the working tree are left out
const mds = files.filter((f) => f.endsWith(".md") && read(f) !== null);
const TEXT_EXT = [".mjs", ".js", ".json", ".yaml", ".yml", ".txt"];
// the pages, and the other text files of the tool and of the payment EPI material
const textFiles = files.filter(
    (f) =>
        read(f) !== null &&
        (f.endsWith(".md") ||
            ((f.startsWith("tools/") || f.startsWith("guide/examples/payment-epi/")) && TEXT_EXT.some((e) => f.endsWith(e)))),
);
const notSelf = (f) => !f.startsWith(SELF);

// ------------------------------------------------------------------ findings
const findings = [];
const notes = {}; // check -> text for the summary line
const statLines = {}; // check -> lines printed with --stats
function out(check, file, line, msg) {
    findings.push({ check, file, line, msg });
}

// ------------------------------------------------------------------ fences
const FENCE = /^(\s*)(`{3,}|~{3,})(.*)$/s;

/** Every line as [number, line, inCode, lang]. The fence lines themselves are code. */
function scan(text) {
    const res = [];
    let inCode = false;
    let marker = null;
    let lang = null;
    const lines = text.split("\n");
    for (let k = 0; k < lines.length; k++) {
        const line = lines[k];
        const m = FENCE.exec(line);
        if (m && m[1].length <= 8) {
            if (!inCode) {
                inCode = true;
                marker = m[2];
                lang = m[3].trim();
                res.push([k + 1, line, true, lang]);
                continue;
            } else if (m[2][0] === marker[0] && m[2].length >= marker.length && m[3].trim() === "") {
                res.push([k + 1, line, true, lang]);
                inCode = false;
                marker = null;
                lang = null;
                continue;
            }
        }
        res.push([k + 1, line, inCode, lang]);
    }
    return res;
}
const scanCache = new Map();
function scanOf(rel) {
    if (!scanCache.has(rel)) scanCache.set(rel, scan(read(rel) ?? ""));
    return scanCache.get(rel);
}

/** Every fenced block as { lang, start (line of its first content line), lines, closed, indent }. */
function blocksOf(text) {
    const res = [];
    let cur = null;
    let inCode = false;
    let marker = null;
    const lines = text.split("\n");
    for (let k = 0; k < lines.length; k++) {
        const line = lines[k];
        const m = FENCE.exec(line);
        if (m && m[1].length <= 8) {
            if (!inCode) {
                inCode = true;
                marker = m[2];
                cur = { lang: m[3].trim(), start: k + 2, lines: [], closed: false, indent: m[1].length };
                continue;
            } else if (m[2][0] === marker[0] && m[2].length >= marker.length && m[3].trim() === "") {
                cur.closed = true;
                res.push(cur);
                cur = null;
                inCode = false;
                continue;
            }
        }
        if (inCode) cur.lines.push(line);
    }
    if (cur !== null) res.push(cur);
    return res;
}

const blank = (m) => " ".repeat(m.length);
const stripInlineCode = (line) => line.replace(/`[^`]*`/g, blank);

// ------------------------------------------------------------------ 1. links
function slug(heading) {
    let h = heading.trim();
    h = h.replace(/\s+#+\s*$/, "");
    h = h.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
    h = h.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
    // HTML tags go, but not what stands inside a code span
    h = h
        .split(/(`[^`]*`)/)
        .map((p) => (p.startsWith("`") && p.endsWith("`") && p.length > 1 ? p.slice(1, -1) : p.replace(/<[^>]+>/g, "")))
        .join("");
    h = h.replaceAll("`", "").toLowerCase();
    let res = "";
    for (const ch of h) if (/[\p{L}\p{N}]/u.test(ch) || "-_ ".includes(ch)) res += ch;
    return res.replaceAll(" ", "-");
}

const anchorsCache = new Map();
/** { anchors: Set, headings: [{ line, text, anchor, level }] } of one page. */
function pageAnchors(f) {
    if (anchorsCache.has(f)) return anchorsCache.get(f);
    const seen = new Map();
    const anchors = new Set();
    const headings = [];
    for (const [no, line, code] of scanOf(f)) {
        if (code) continue;
        const m = /^ {0,3}(#{1,6})\s+(.*)$/s.exec(line);
        if (m) {
            const s = slug(m[2]);
            const n = seen.get(s) ?? 0;
            seen.set(s, n + 1);
            const final = n === 0 ? s : `${s}-${n}`;
            anchors.add(final);
            headings.push({ line: no, text: m[2].trim(), anchor: final, level: m[1].length });
        }
        for (const a of line.matchAll(/<a\s+(?:name|id)=["']([^"']+)["']/g)) anchors.add(a[1]);
        for (const a of line.matchAll(/\sid=["']([^"']+)["']/g)) anchors.add(a[1]);
    }
    const res = { anchors, headings };
    anchorsCache.set(f, res);
    return res;
}

function levenshtein(a, b) {
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const cur = [i];
        for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = cur;
    }
    return prev[b.length];
}
function nearest(frag, anchors) {
    let best = null;
    let bestScore = 0.6;
    for (const a of anchors) {
        const score = 1 - levenshtein(frag, a) / Math.max(frag.length, a.length, 1);
        if (score >= bestScore) {
            best = a;
            bestScore = score;
        }
    }
    return best;
}
function unquote(s) {
    try {
        return decodeURIComponent(s);
    } catch {
        return s;
    }
}
function normpath(p) {
    const n = posix.normalize(p);
    return n.length > 1 && n.endsWith("/") ? n.slice(0, -1) : n;
}

const LINK = /(!?)\[((?:[^\[\]]|\[[^\[\]]*\])*)\]\(\s*(<[^>]*>|(?:[^()\s]|\((?:[^()]|\([^()]*\))*\))*)(?:\s+"[^"]*")?\s*\)/dg;
const REFDEF = /^\s{0,3}\[([^\]]+)\]:\s*(\S+)/;
const HTMLREF = /(?:href|src)=["']([^"']+)["']/g;
const TREE = /^((?:[│ ]\s{3}|\s{4})*)[├└]── (\S+)/;
const PATHLIKE = /`([A-Za-z0-9_./-]+\.(?:md|mjs|json|yaml|yml|png|py))`/g;

function parseTree(f) {
    const res = [];
    let stack = [];
    for (const [no, line, code] of scanOf(f)) {
        if (!code) {
            stack = [];
            continue;
        }
        const m = TREE.exec(line);
        if (!m) continue;
        const depth = Math.floor(m[1].length / 4);
        const name = m[2];
        stack = stack.slice(0, depth);
        const isDir = name.endsWith("/");
        const bare = name.replace(/\/+$/, "");
        res.push({ line: no, path: [...stack, bare].join("/"), isDir });
        if (isDir) stack.push(bare);
    }
    return res;
}

function checkLinks() {
    const C = "links";
    let nlinks = 0;
    let ngot = 0;

    function check(f, no, target) {
        nlinks++;
        let t = target.trim();
        if (t.startsWith("<") && t.endsWith(">")) t = t.slice(1, -1);
        if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(t) || t.startsWith("//")) return;
        const hash = t.indexOf("#");
        let p = hash < 0 ? t : t.slice(0, hash);
        let frag = hash < 0 ? "" : t.slice(hash + 1);
        p = unquote(p.split("?")[0]);
        frag = unquote(frag);
        let dest;
        if (p === "") dest = f;
        else if (p.startsWith("/")) {
            dest = normpath(p.replace(/^\/+/, ""));
            out(C, f, no, `link with an absolute path: (${t})`);
        } else {
            const dir = posix.dirname(f);
            dest = normpath(dir === "." ? p : `${dir}/${p}`);
        }
        if (dest.startsWith("..")) {
            out(C, f, no, `link leaves the repository: (${t})`);
            return;
        }
        if (!fileset.has(dest)) {
            if (dirs.has(dest) || dest === ".") {
                if (frag) out(C, f, no, `link to a folder with an anchor: (${t})`);
                return;
            }
            if (existsSync(path.join(root, dest))) out(C, f, no, `link to a file that exists on disk but is not tracked: (${t})`);
            else out(C, f, no, `broken link, no such file: (${t}) -> ${dest}`);
            return;
        }
        if (frag) {
            if (!dest.endsWith(".md")) {
                if (!/^L\d+/.test(frag)) out(C, f, no, `anchor on a non-Markdown file: (${t})`);
                return;
            }
            const anchors = pageAnchors(dest).anchors;
            if (!anchors.has(frag)) {
                let hint = "";
                if (anchors.has(frag.toLowerCase())) hint = " (differs only in case)";
                else {
                    const lead = frag.split("-")[0];
                    let cand = /^\d+$/.test(lead) ? [...anchors].find((a) => a.split("-")[0] === lead) : undefined;
                    cand ??= nearest(frag, anchors);
                    if (cand) hint = ` (nearest: #${cand})`;
                }
                out(C, f, no, `broken anchor: (${t}) no heading #${frag} in ${dest}${hint}`);
            }
        }
    }

    for (const f of mds) {
        for (const [no, line, code] of scanOf(f)) {
            if (code) continue;
            const bare = stripInlineCode(line);
            LINK.lastIndex = 0;
            // the target is taken from the line as written, at the same offsets
            for (const m of bare.matchAll(LINK)) check(f, no, line.slice(m.indices[3][0], m.indices[3][1]));
            const r = REFDEF.exec(bare);
            if (r && !bare.trimStart().startsWith("[^")) check(f, no, r[2]);
            for (const m of bare.matchAll(HTMLREF)) check(f, no, m[1]);
            if (/\]\([^)]*$/.test(bare) && !/\]\([^)]*\([^)]*\)/.test(bare)) {
                out(C, f, no, `link target does not close on its line: ${bare.trim().slice(-80)}`);
            }
        }
    }

    // links into the gotchas page: the number in the words and the number of the heading the link points at
    if (fileset.has(GOT)) {
        for (const f of mds) {
            for (const [no, line, code] of scanOf(f)) {
                if (code) continue;
                for (const m of line.matchAll(/\[([^\]]*)\]\(([^)\s]*common-gotchas\.md)?#([^)\s]+)\)/g)) {
                    const [, text, pth, frag] = m;
                    if (!pth && f !== GOT) continue;
                    if (!/[Gg]otcha/.test(text)) continue;
                    ngot++;
                    const nums = [...text.matchAll(/[Gg]otchas?\s+#?(\d+)/g)].map((x) => x[1]);
                    if (!nums.length) continue;
                    const lead = /^(\d+)-/.exec(frag);
                    if (!lead) out(C, f, no, `gotcha link [${text}] points at an anchor without a number: #${frag}`);
                    else if (Number(lead[1]) !== Number(nums[0]) && !nums.includes(String(Number(lead[1])))) {
                        out(C, f, no, `gotcha link says ${nums[0]} but points at #${frag}`);
                    }
                }
                for (const m of line.matchAll(/[Gg]otcha\s+#?(\d+)\s*[:(,]?\s*\[[^\]]*\]\(([^)\s]*common-gotchas\.md)?#(\d+)-/g)) {
                    if (Number(m[1]) !== Number(m[3])) out(C, f, no, `text says gotcha ${m[1]}, the link beside it points at #${m[3]}-...`);
                }
            }
        }
    }

    // the trees of README.md and AGENTS.md
    const rootName = path.basename(root);
    for (const f of ["README.md", "AGENTS.md"]) {
        if (!mds.includes(f)) continue;
        const tree = parseTree(f);
        const named = new Set();
        for (const entry of tree) {
            let p = entry.path;
            if (p.startsWith(rootName + "/")) p = p.slice(rootName.length + 1);
            named.add(p);
            if (entry.isDir) {
                if (!dirs.has(p)) out(C, f, entry.line, `tree names a folder that does not exist: ${p}/`);
            } else if (!fileset.has(p)) {
                if (dirs.has(p)) continue;
                out(C, f, entry.line, `tree names a file that does not exist: ${p}`);
            }
        }
        if (!tree.length) continue;
        const listedUnder = (d) => [...named].some((n) => n.startsWith(d + "/"));
        for (const g of mds) {
            if (named.has(g)) continue;
            // a page inside a folder that the tree describes on one line, without listing what it holds
            let parent = posix.dirname(g);
            let covered = null;
            while (parent && parent !== ".") {
                if (named.has(parent)) {
                    if (!listedUnder(parent)) covered = parent;
                    break;
                }
                parent = posix.dirname(parent);
            }
            if (covered) {
                // the README.md of such a folder counts as named with it
                if (posix.basename(g) === "README.md") continue;
                out(C, f, 0, `page not named in the tree (its folder ${covered}/ is named as one line): ${g}`);
            } else out(C, f, 0, `page not named in the tree: ${g}`);
        }
        for (const d of [...dirs].sort()) {
            if (named.has(d)) continue;
            const parent = posix.dirname(d) === "." ? "" : posix.dirname(d);
            if (parent === "" || (named.has(parent) && listedUnder(parent))) out(C, f, 0, `folder not named in the tree: ${d}/`);
            else if (named.has(parent)) out(C, f, 0, `folder not named in the tree (its parent ${parent}/ is named as one line): ${d}/`);
        }
    }

    // paths in backticks on the pages that are lists of pages
    for (const f of ["README.md", "AGENTS.md", "getting-started/learning-path.md"]) {
        if (!mds.includes(f)) continue;
        for (const [no, line, code] of scanOf(f)) {
            if (code) continue;
            for (const m of line.matchAll(PATHLIKE)) {
                const p = m[1];
                const dir = posix.dirname(f);
                if (fileset.has(normpath(p)) || fileset.has(normpath(dir === "." ? p : `${dir}/${p}`))) continue;
                if (files.some((g) => g.endsWith("/" + p) || posix.basename(g) === p)) continue;
                out(C, f, no, `names a file that does not exist: \`${p}\``);
            }
        }
    }
    notes[C] = `${nlinks} links in ${mds.length} pages, ${ngot} links to a numbered gotcha`;
}

// ------------------------------------------------------------------ 2. blocks
class JErr extends Error {
    constructor(line, msg) {
        super(msg);
        this.line = line;
        this.msg = msg;
    }
}
const REQLINE = /^(GET|PUT|POST|PATCH|DELETE|HEAD|OPTIONS)\s+\S+.*$|^HTTP\/\d(\.\d)?\s+\d{3}.*$|^\d{3}(\s+[A-Za-z ]+)?$/s;
const HEADERLINE = /^[A-Za-z][A-Za-z0-9-]*:\s+\S.*$/s;
const isAlnum = (ch) => /[\p{L}\p{N}]/u.test(ch);
function at(re, text, i) {
    re.lastIndex = i;
    return re.exec(text);
}
const Y_ARROW = /[→←]\s*(\d{3}\b)?\s*/y;
const Y_PLACEHOLDER = /<[^<>\n]{1,80}>/y;
const Y_NUMBER = /-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/y;
const Y_LITERAL = /(true|false|null)\b/y;
const Y_NONSPACE = /\S{1,40}/y;
const Y_REST = /[^\n]{1,50}/y;

function tokenize(text, conv) {
    const toks = [];
    const n = text.length;
    let i = 0;
    let line = 1;
    let depth = 0;
    let atLineStart = true;
    const eolFrom = (k) => {
        const e = text.indexOf("\n", k);
        return e < 0 ? n : e;
    };
    while (i < n) {
        const c = text[i];
        if (c === "\n") {
            line++;
            i++;
            atLineStart = true;
            continue;
        }
        if (c === " " || c === "\t" || c === "\r") {
            i++;
            continue;
        }
        if (atLineStart && depth === 0) {
            const eol = eolFrom(i);
            const seg = text.slice(i, eol).trim();
            if (REQLINE.test(seg)) {
                conv.add("request or status line above the body");
                toks.push(["reqline", seg, line]);
                i = eol;
                continue;
            }
            const m = /^(?:\d{3}|(?:GET|PUT|POST|PATCH|DELETE)\s+\S+)\s+(?=[{\[])/.exec(text.slice(i, eol));
            if (m) {
                conv.add("request or status line above the body");
                toks.push(["reqline", m[0], line]);
                i += m[0].length;
                atLineStart = false;
                continue;
            }
            if (HEADERLINE.test(seg) && !seg.startsWith('"')) {
                conv.add("header line above the body");
                i = eol;
                continue;
            }
        }
        if (atLineStart && c === "#") {
            conv.add("# comment");
            i = eolFrom(i);
            continue;
        }
        atLineStart = false;
        if (c === "#" && i > 0 && (text[i - 1] === " " || text[i - 1] === "\t")) {
            conv.add("# comment");
            i = eolFrom(i);
            continue;
        }
        if (c === "→" || c === "←") {
            conv.add("arrow to the answer");
            i += at(Y_ARROW, text, i)[0].length;
            const eol = eolFrom(i);
            const next = text.slice(i, i + 1);
            if (next !== "{" && next !== "[" && next !== '"' && !/^(true|false|null|-?\d+(\.\d+)?)\s*($|\/\/)/.test(text.slice(i, eol))) {
                i = eol; // words, not a value
            }
            toks.push(["reqline", "→", line]);
            continue;
        }
        if (text.startsWith("//", i)) {
            conv.add("// comment");
            i = eolFrom(i);
            continue;
        }
        if (text.startsWith("/*", i)) {
            const end = text.indexOf("*/", i);
            if (end < 0) throw new JErr(line, "comment /* does not close");
            conv.add("/* comment */");
            line += countNl(text, i, end);
            i = end + 2;
            continue;
        }
        if (c === '"') {
            let j = i + 1;
            while (j < n) {
                if (text[j] === "\\") {
                    j += 2;
                    continue;
                }
                if (text[j] === '"') break;
                if (text[j] === "\n") throw new JErr(line, `string does not close on its line: ${text.slice(i, j).slice(0, 50)}`);
                j++;
            }
            if (j >= n) throw new JErr(line, `string does not close: ${text.slice(i, i + 50)}`);
            const raw = text.slice(i, j + 1);
            try {
                JSON.parse(raw);
            } catch (e) {
                throw new JErr(line, `bad string ${raw.slice(0, 50)}: ${e.message}`);
            }
            toks.push(["str", raw, line]);
            i = j + 1;
            continue;
        }
        if (c === "'") throw new JErr(line, `single quote where JSON takes a double quote: ${text.slice(i, i + 40).split("\n")[0]}`);
        if (text.startsWith("...", i) || c === "…") {
            conv.add("elision");
            let j = i + (c === "." ? 3 : 1);
            while (j < n && (text[j] === "." || text[j] === "…")) j++;
            toks.push(["elide", "...", line]);
            i = j;
            // an elision that says in words what it leaves out
            const m = /^[ \t]*[A-Za-z(][^\n]*?(\.\.\.|…)/.exec(text.slice(i, eolFrom(i)));
            if (m) {
                conv.add("elision with words");
                i += m[0].length;
            }
            continue;
        }
        if (c === "<") {
            const m = at(Y_PLACEHOLDER, text, i);
            if (m) {
                conv.add("<placeholder>");
                toks.push(["ph", m[0], line]);
                i += m[0].length;
                continue;
            }
        }
        if ("{}[],:".includes(c)) {
            if (c === "{" || c === "[") depth++;
            else if (c === "}" || c === "]") depth--;
            toks.push(["punct", c, line]);
            i++;
            continue;
        }
        let m = at(Y_NUMBER, text, i);
        if (m && m[0]) {
            const j = i + m[0].length;
            if (j < n && (isAlnum(text[j]) || "._-".includes(text[j])) && !text.startsWith("...", j)) {
                throw new JErr(line, `bad number or bare word: ${at(Y_NONSPACE, text, i)[0]}`);
            }
            toks.push(["num", m[0], line]);
            i = j;
            continue;
        }
        m = at(Y_LITERAL, text, i);
        if (m) {
            toks.push(["lit", m[0], line]);
            i += m[0].length;
            continue;
        }
        throw new JErr(line, `unexpected text: ${at(Y_REST, text, i)[0]}`);
    }
    return toks;
}

function countNl(text, a, b) {
    let c = 0;
    for (let k = text.indexOf("\n", a); k >= 0 && k < b; k = text.indexOf("\n", k + 1)) c++;
    return c;
}

/** The tolerant JSON reader: JSON, and the conventions the pages use around it. */
class Parser {
    constructor(toks, conv) {
        this.t = toks;
        this.i = 0;
        this.conv = conv;
        this.dups = [];
    }
    peek() {
        return this.i < this.t.length ? this.t[this.i] : ["eof", "", this.t.length ? this.t[this.t.length - 1][2] : 1];
    }
    next() {
        const tok = this.peek();
        this.i++;
        return tok;
    }
    value() {
        const [k, v, ln] = this.next();
        if (k === "str" || k === "num" || k === "lit" || k === "ph" || k === "elide") return;
        if (k === "punct" && v === "{") return this.obj(ln);
        if (k === "punct" && v === "[") return this.arr(ln);
        if (k === "eof") throw new JErr(ln, "the value is missing at the end of the block");
        throw new JErr(ln, `a value is expected, found ${v}`);
    }
    obj(openLine) {
        const keys = new Set();
        let prev = "open"; // open, member, comma, elide
        for (;;) {
            const [k, v, ln] = this.peek();
            if (k === "eof") throw new JErr(openLine, "{ opened here does not close");
            if (k === "punct" && v === "}") {
                this.next();
                if (prev === "comma") throw new JErr(ln, "trailing comma before }");
                return;
            }
            if (k === "punct" && v === ",") {
                this.next();
                if (prev === "open" || prev === "comma") throw new JErr(ln, "comma with no member before it");
                prev = prev === "member" ? "comma" : "elide";
                continue;
            }
            if (k === "elide") {
                this.next();
                prev = "elide";
                continue;
            }
            if (k === "str" || k === "ph") {
                if (prev === "member") throw new JErr(ln, `comma missing before ${v.slice(0, 40)}`);
                this.next();
                const [k2, v2, ln2] = this.peek();
                const colon = k2 === "punct" && v2 === ":";
                if (prev === "elide" && !colon) {
                    this.conv.add("elided member, only its value shown");
                    prev = "member";
                    if (this.peek()[0] === "elide") {
                        this.next();
                        prev = "elide";
                    }
                    continue;
                }
                this.next();
                if (!colon) throw new JErr(ln2, `colon expected after key ${v.slice(0, 40)}, found ${v2.slice(0, 20) || "end of block"}`);
                if (k === "str") {
                    if (keys.has(v)) this.dups.push([ln, v]);
                    keys.add(v);
                }
                this.value();
                prev = "member";
                continue;
            }
            if (k === "punct" && v === "]") throw new JErr(ln, `] closes an object opened with { on line +${openLine - 1}`);
            throw new JErr(ln, `a key in double quotes is expected, found ${v.slice(0, 40)}`);
        }
    }
    arr(openLine) {
        let prev = "open";
        for (;;) {
            const [k, v, ln] = this.peek();
            if (k === "eof") throw new JErr(openLine, "[ opened here does not close");
            if (k === "punct" && v === "]") {
                this.next();
                if (prev === "comma") throw new JErr(ln, "trailing comma before ]");
                return;
            }
            if (k === "punct" && v === ",") {
                this.next();
                if (prev === "open" || prev === "comma") throw new JErr(ln, "comma with no element before it");
                prev = prev === "member" ? "comma" : "elide";
                continue;
            }
            if (k === "elide") {
                this.next();
                prev = "elide";
                continue;
            }
            if (k === "punct" && v === "}") throw new JErr(ln, `} closes an array opened with [ on line +${openLine - 1}`);
            if (prev === "member") throw new JErr(ln, `comma missing before ${v.slice(0, 40)}`);
            this.value();
            prev = "member";
        }
    }
    document() {
        let nvals = 0;
        for (;;) {
            const [k, v, ln] = this.peek();
            if (k === "eof") break;
            if (k === "reqline" || k === "elide") {
                this.next();
                continue;
            }
            if (k === "punct" && (v === "}" || v === "]")) throw new JErr(ln, `${v} with nothing open`);
            if (k === "punct" && v === "," && nvals) {
                this.next();
                this.conv.add("values or members in a row without the enclosing brackets");
                continue;
            }
            if (k === "punct" && (v === "," || v === ":")) throw new JErr(ln, `${v} outside any value`);
            this.value();
            const [k2, v2] = this.peek();
            if ((k === "str" || k === "ph") && k2 === "punct" && v2 === ":") {
                this.next();
                this.value();
                this.conv.add("values or members in a row without the enclosing brackets");
            }
            nvals++;
        }
        if (nvals > 1) this.conv.add("several values in one block");
        return nvals;
    }
}

function tparse(text) {
    const conv = new Set();
    try {
        const p = new Parser(tokenize(text, conv), conv);
        const n = p.document();
        return { conv, err: null, dups: p.dups, n };
    } catch (e) {
        if (!(e instanceof JErr)) throw e;
        return { conv, err: e, dups: [], n: 0 };
    }
}

const ARG_SHORT = new Set("XHduowmAbceFTxDrKCEQYyz");
const ARG_LONG = new Set(
    (
        "request header data data-raw data-binary data-urlencode data-ascii json user output write-out max-time " +
        "connect-timeout user-agent cookie cookie-jar referer form form-string upload-file proxy dump-header range " +
        "config cacert cert key url retry retry-delay retry-max-time oauth2-bearer resolve limit-rate max-redirs " +
        "stderr trace trace-ascii interface noproxy ciphers request-target url-query variable expand-url expand-data " +
        "expand-header aws-sigv4 unix-socket connect-to"
    ).split(" "),
);
const DATA_OPTS = new Set(["d", "data", "data-raw", "data-binary", "data-ascii", "json"]);
const Y_SUBST = /\$\{[^}]*\}|\$[A-Za-z_][A-Za-z0-9_]*|\$\((?:[^()]|\([^()]*\))*\)/y;
const Y_BS_SPACES = /\\[ \t]+\n/y;
const Y_DIGIT_REDIR = /\d[<>]/y;
const Y_REDIR = /\d?(<<-?|<<<|>>|>&|&>|<|>)\s*/y;
const Y_HEREDOC_TAG = /['"]?([A-Za-z_][A-Za-z0-9_]*)['"]?/y;
const Y_REDIR_TARGET = /('[^']*'|"[^"]*"|[^\s|;&)]+)/y;

/** One simple shell command from text[pos]: its words, where it ends, what is wrong with its quoting. */
function shellCommand(text, pos, baseLine) {
    const n = text.length;
    let i = pos;
    let line = baseLine + countNl(text, 0, pos);
    const toks = [];
    const problems = [];
    let cur = null;
    let curLine = line;
    let subst = false;
    let quoted = false;
    let heredocTag = null;
    const push = () => {
        if (cur !== null) toks.push([cur, curLine, subst, quoted]);
        cur = null;
        subst = false;
        quoted = false;
    };
    const start = () => {
        if (cur === null) {
            cur = "";
            curLine = line;
        }
    };
    while (i < n) {
        const c = text[i];
        if (c === "\\") {
            if (i + 1 < n && text[i + 1] === "\n") {
                const restStart = i + 2;
                const eol = text.indexOf("\n", restStart);
                const nxt = text.slice(restStart, eol >= 0 ? eol : n);
                if (nxt.trim() === "") problems.push([line, "line continuation \\ is followed by an empty line or the end of the block"]);
                else if (nxt.trimStart().startsWith("#")) problems.push([line + 1, "comment line inside a continued command (the shell ends the command here)"]);
                line++;
                i += 2;
                continue;
            }
            const m = at(Y_BS_SPACES, text, i);
            if (m) {
                problems.push([line, "backslash followed by spaces before the line end: it does not continue the line"]);
                i += m[0].length - 1;
                continue;
            }
            start();
            cur += text.slice(i + 1, i + 2);
            i += 2;
            continue;
        }
        if (c === "'") {
            start();
            quoted = true;
            const j = text.indexOf("'", i + 1);
            if (j < 0) {
                problems.push([line, "single quote opened here does not close"]);
                push();
                return { tokens: toks, end: n, problems, heredoc: null, endline: line };
            }
            cur += text.slice(i + 1, j);
            line += countNl(text, i, j);
            i = j + 1;
            continue;
        }
        if (c === '"') {
            start();
            quoted = true;
            const openLine = line;
            let j = i + 1;
            let closed = false;
            while (j < n) {
                const d = text[j];
                if (d === "\\" && j + 1 < n) {
                    if ('"\\$`'.includes(text[j + 1])) cur += text[j + 1];
                    else if (text[j + 1] === "\n") line++;
                    else cur += d + text[j + 1];
                    j += 2;
                    continue;
                }
                if (d === '"') {
                    closed = true;
                    break;
                }
                if (d === "$") {
                    const m = at(Y_SUBST, text, j);
                    if (m) {
                        cur += "\x00" + m[0] + "\x01";
                        subst = true;
                        line += countNl(m[0], 0, m[0].length);
                        j += m[0].length;
                        continue;
                    }
                }
                if (d === "\n") line++;
                cur += d;
                j++;
            }
            if (!closed) {
                problems.push([openLine, "double quote opened here does not close"]);
                push();
                return { tokens: toks, end: n, problems, heredoc: null, endline: line };
            }
            i = j + 1;
            continue;
        }
        if (c === "$") {
            const m = at(Y_SUBST, text, i);
            if (m) {
                start();
                cur += "\x00" + m[0] + "\x01";
                subst = true;
                line += countNl(m[0], 0, m[0].length);
                i += m[0].length;
                continue;
            }
        }
        if (c === " " || c === "\t") {
            push();
            i++;
            continue;
        }
        if (cur === null && c === "#") {
            const eol = text.indexOf("\n", i);
            i = eol >= 0 ? eol : n;
            continue;
        }
        const ampRedirect = c === "&" && text.startsWith("&>", i);
        if (c === "\n" || "|;)".includes(c) || (c === "&" && !ampRedirect) || c === "`") {
            push();
            break;
        }
        if (c === "<" || c === ">" || ampRedirect || (/\d/.test(c) && cur === null && at(Y_DIGIT_REDIR, text, i))) {
            push();
            const m = at(Y_REDIR, text, i);
            const op = m[1];
            i += m[0].length;
            if (op.startsWith("<<") && op !== "<<<") {
                const m2 = at(Y_HEREDOC_TAG, text, i);
                if (m2) {
                    heredocTag = m2[1];
                    i += m2[0].length;
                }
                continue;
            }
            const m2 = at(Y_REDIR_TARGET, text, i);
            if (m2) i += m2[0].length;
            continue;
        }
        start();
        cur += c;
        i++;
    }
    push();
    let heredoc = null;
    if (heredocTag) {
        const eol = text.indexOf("\n", i);
        if (eol >= 0) {
            const bodyStart = eol + 1;
            const rest = text.slice(bodyStart);
            const m = new RegExp(`^\\s*${heredocTag}\\s*$`, "m").exec(rest);
            const hl = baseLine + countNl(text, 0, bodyStart);
            if (m) {
                heredoc = [heredocTag, rest.slice(0, m.index), hl];
                i = bodyStart + m.index + m[0].length;
            } else {
                problems.push([line, `here-document <<${heredocTag} does not end`]);
                i = n;
            }
        }
    }
    return { tokens: toks, end: i, problems, heredoc, endline: line };
}

const VAR = /\x00[^\x01]*\x01/g;
const plain = (s, repl = "0") => s.replace(VAR, repl);
const show = (s) => s.replace(VAR, (m) => m.slice(1, -1));
const URLISH = /^(https?:\/\/|\.\.\.\/|…\/|\x00|localhost|\{\{|<[a-z-]+>|\/v1\/|[a-z0-9.-]+\.(com|example|test|local)(:\d+)?\/)/i;
const CURL_START = /(?:^|(?<=[\s(|;&`=]))curl(?=\s)/g;
const REQ = /^\s*(GET|PUT|POST|PATCH|DELETE)\s+(\/\S*|https?:\/\/\S+|\{\{\S+|\$\S+)\s*(?:HTTP\/\d\.\d)?\s*$/;
const SHELL_LANGS = new Set(["", "bash", "sh", "shell", "zsh", "console", "http", "text"]);
const METHODS = ["GET", "PUT", "POST", "PATCH", "DELETE", "HEAD", "OPTIONS"];

function balancedSpan(lines, k) {
    let depth = 0;
    for (let j = k; j < lines.length; j++) {
        let instr = false;
        let esc = false;
        for (const ch of lines[j]) {
            if (instr) {
                if (esc) esc = false;
                else if (ch === "\\") esc = true;
                else if (ch === '"') instr = false;
                continue;
            }
            if (ch === '"') instr = true;
            else if (ch === "{" || ch === "[") depth++;
            else if (ch === "}" || ch === "]") depth--;
        }
        if (depth <= 0) return j + 1;
    }
    return null;
}

function checkBlocks() {
    const C = "blocks";
    const stats = new Map();
    const convStats = new Map();
    const bump = (map, key, by = 1) => map.set(key, (map.get(key) ?? 0) + by);
    const seen = new Set();
    const put = (f, line, msg) => {
        const key = `${f}\0${line}\0${msg}`;
        if (seen.has(key)) return;
        seen.add(key);
        out(C, f, line, msg);
    };

    function checkJson(f, start, text, what) {
        bump(stats, what);
        let strict = true;
        try {
            JSON.parse(text);
        } catch {
            strict = false;
        }
        const { conv, err, dups, n } = tparse(text);
        for (const [ln, k] of dups) put(f, start + ln - 1, `${what}: key ${k} stands twice in one object`);
        if (err) {
            bump(stats, what + " with an error");
            put(f, start + err.line - 1, `${what}: ${err.msg}`);
            return;
        }
        if (!strict) {
            const beyondLines = [...conv].filter((c) => c !== "request or status line above the body" && c !== "header line above the body");
            if (n === 0 && !beyondLines.length) {
                bump(stats, what + " holding no JSON value");
                return;
            }
            for (const c of conv) bump(convStats, c);
            bump(stats, what + " parsing only with conventions");
            if (!conv.size) put(f, start, `${what}: strict parser refuses it and no convention explains why`);
        }
    }

    function checkCurl(f, cmd, cmdLine) {
        bump(stats, "curl commands");
        for (const [ln, msg] of cmd.problems) put(f, ln, `curl: ${msg}`);
        const toks = cmd.tokens.slice(1);
        let method = null;
        const datas = [];
        const urls = [];
        const flags = new Set();
        const headers = [];
        for (let i = 0; i < toks.length; i++) {
            const [v, ln, , quoted] = toks[i];
            if (v.startsWith("--") && v.length > 2 && !quoted) {
                const eq = v.indexOf("=");
                const name = eq < 0 ? v.slice(2) : v.slice(2, eq);
                if (ARG_LONG.has(name)) {
                    let val = eq < 0 ? "" : v.slice(eq + 1);
                    let vln = ln;
                    if (eq < 0) {
                        i++;
                        if (i >= toks.length) {
                            put(f, ln, `curl: option --${name} has no argument`);
                            break;
                        }
                        [val, vln] = toks[i];
                    }
                    if (name === "request") method = plain(val);
                    else if (DATA_OPTS.has(name) || name === "data-urlencode") datas.push([name, val, vln]);
                    else if (name === "url") urls.push([val, vln]);
                    else if (name === "header") headers.push(val);
                    else if (name === "form" || name === "form-string" || name === "upload-file") flags.add(name);
                } else flags.add(name);
            } else if (v.startsWith("-") && v.length > 1 && !quoted && !v.startsWith("--")) {
                for (let j = 1; j < v.length; j++) {
                    const ch = v[j];
                    if (!ARG_SHORT.has(ch)) {
                        flags.add(ch);
                        continue;
                    }
                    let val = v.slice(j + 1);
                    let vln = ln;
                    if (val === "") {
                        i++;
                        if (i >= toks.length) {
                            put(f, ln, `curl: option -${ch} has no argument`);
                            break;
                        }
                        [val, vln] = toks[i];
                        if (val.startsWith("-") && !toks[i][3] && "XHu".includes(ch) && val.length > 1) {
                            put(f, vln, `curl: option -${ch} is followed by another option (${show(val).slice(0, 30)}), its argument is missing`);
                        }
                    }
                    if (ch === "X") method = plain(val);
                    else if (ch === "d") datas.push(["d", val, vln]);
                    else if (ch === "H") headers.push(val);
                    else if (ch === "F") flags.add("form");
                    else if (ch === "T") flags.add("upload-file");
                    break;
                }
            } else if (v !== "--") urls.push([v, ln]);
        }
        if (!urls.length) put(f, cmdLine, "curl: no URL in the command");
        else if (urls.length > 1) {
            put(f, urls[1][1], `curl: more than one URL or a stray word: ${urls.map(([u]) => show(u).slice(0, 60)).join(" | ")}`);
        }
        for (const [u, ln] of urls) {
            if (!URLISH.test(u)) put(f, ln, `curl: this word stands where the URL is expected: ${show(u).slice(0, 80)}`);
            const pu = plain(u, "");
            const count = (ch) => pu.split(ch).length - 1;
            if (count("(") !== count(")")) put(f, ln, `curl: parentheses do not balance in the URL: ${show(u).slice(0, 160)}`);
            if (count("{") !== count("}") || count("[") !== count("]")) {
                put(f, ln, `curl: braces or brackets do not balance in the URL: ${show(u).slice(0, 160)}`);
            }
            if (/\s/.test(pu.replace(/<[^<>]*>/g, ""))) put(f, ln, `curl: white space inside the URL: ${show(u).slice(0, 160)}`);
            if ((pu.includes("(") || pu.includes("~")) && !toks.find((t) => t[0] === u)[3]) {
                put(f, ln, `curl: URL with ( or ~ is not quoted: ${show(u).slice(0, 120)}`);
            }
        }
        const hasData = datas.length > 0 || flags.has("form") || flags.has("upload-file");
        const m = (method ?? "").toUpperCase();
        const getFlag = flags.has("G") || flags.has("get");
        if (method !== null && !METHODS.includes(m)) put(f, cmdLine, `curl: method '${method}' is not an HTTP method`);
        if (method !== null && method !== m) put(f, cmdLine, `curl: method written '${method}', not upper case`);
        if (datas.length && (m === "GET" || m === "HEAD") && !getFlag) put(f, cmdLine, `curl: -d on a ${m}`);
        if (m === "DELETE" && datas.length) put(f, cmdLine, "curl: -d on a DELETE (judge: a body on DELETE)");
        if ((m === "PUT" || m === "PATCH") && !hasData) put(f, cmdLine, `curl: -X ${m} without a body`);
        if (getFlag && (m === "PUT" || m === "POST" || m === "PATCH")) put(f, cmdLine, `curl: -G with -X ${m}`);
        const jsonCt = headers.some((h) => /content-type:\s*application\/json/i.test(plain(h)));
        for (const [name, val, ln] of datas) {
            bump(stats, "curl -d bodies");
            const pv = plain(val);
            const s = pv.trim();
            if (s.startsWith("@")) {
                if (s === "@-" && cmd.heredoc) checkJson(f, cmd.heredoc[2], plain(cmd.heredoc[1]), "curl here-document body");
                continue;
            }
            if (s === "" && !jsonCt) continue;
            if (s === "" || s[0] === "{" || s[0] === "[" || (jsonCt && name !== "data-urlencode" && !/^[A-Za-z_]+=/.test(s) && s !== "0")) {
                checkJson(f, ln, pv, "curl -d body");
            }
        }
    }

    function checkShellBlock(f, lang, start, lines) {
        const text = lines.join("\n");
        let consumedUntil = 0;
        for (const m of text.matchAll(CURL_START)) {
            if (m.index < consumedUntil) continue;
            const ls = text.lastIndexOf("\n", m.index - 1) + 1;
            const prefix = m.index === 0 ? "" : text.slice(ls, m.index).trimStart();
            if (prefix.startsWith("#") || prefix.startsWith("//")) continue;
            // the word curl inside the prose of an unlabelled block: an option or a URL must follow
            if ((lang === "" || lang === "text") && !/^curl\s+(-|"?https?:\/\/|"?\$|'http)/.test(text.slice(m.index, m.index + 200))) continue;
            const cmd = shellCommand(text, m.index, start);
            checkCurl(f, cmd, start + countNl(text, 0, m.index));
            consumedUntil = cmd.end;
            const after = text.slice(cmd.end);
            if (after.startsWith("\n")) {
                const nxt = after.slice(1).split("\n", 1)[0];
                if (/^\s+(-[A-Za-z]\b|--[a-z])/.test(nxt) || /^(-H|-d|-X|-u|--data|--header)\b/.test(nxt)) {
                    put(f, cmd.endline + 1, `curl: this line of options follows a line that did not end with \\ : ${nxt.trim().slice(0, 60)}`);
                }
            }
        }
        // request lines with a body under them
        let k = 0;
        while (k < lines.length) {
            const m = REQ.exec(lines[k]);
            if (m) {
                bump(stats, "request lines in blocks");
                let j = k + 1;
                while (j < lines.length && HEADERLINE.test(lines[j].trim()) && !/^[{\["]/.test(lines[j].trim())) j++;
                while (j < lines.length && lines[j].trim() === "") j++;
                if (j < lines.length && /^[{\[]/.test(lines[j].trimStart()) && j - k <= 12) {
                    let end = balancedSpan(lines, j);
                    if (end === null) {
                        end = j + 1;
                        while (end < lines.length && !REQ.test(lines[end])) end++;
                    }
                    if (m[1] === "GET") bump(stats, "GET request line followed by JSON (answer printed under it, or a body on a GET)");
                    checkJson(f, start + j, lines.slice(j, end).join("\n"), `body under a ${m[1]} request line`);
                    k = end;
                    continue;
                }
            }
            k++;
        }
    }

    const yamlJobs = [];
    for (const f of mds) {
        for (const block of blocksOf(read(f))) {
            const l0 = (block.lang.split(/\s+/).filter(Boolean)[0] ?? "").toLowerCase();
            bump(stats, "fenced blocks");
            if (!block.closed) put(f, block.start - 1, "fenced block opened here does not close");
            let lines = block.lines;
            if (block.indent) lines = lines.map((ln) => (ln.slice(0, block.indent).trim() === "" ? ln.slice(block.indent) : ln));
            const body = lines.join("\n");
            if (l0 === "json" || l0 === "jsonc" || l0 === "json5") checkJson(f, block.start, body, `${l0} block`);
            else if (l0 === "yaml" || l0 === "yml") yamlJobs.push([f, block.start, body]);
            else if (SHELL_LANGS.has(l0)) {
                checkShellBlock(f, l0, block.start, lines);
                if (l0 === "" && /^\s*(\{|\[\s*[{"\n\]])/.test(body) && !REQ.test(lines[0] ?? "")) {
                    const { err, dups } = tparse(body);
                    bump(stats, "unlabelled blocks that open with { or [");
                    if (err) put(f, block.start + err.line - 1, `unlabelled block that opens like JSON: ${err.msg}`);
                    for (const [ln, k] of dups) put(f, block.start + ln - 1, `unlabelled block: key ${k} stands twice in one object`);
                }
            }
        }
    }

    // YAML: Node has no YAML reader of its own. Where `ruby` is installed its reader is used; where it is not,
    // the YAML blocks and files are counted and left unread.
    const RUBY = `
require "yaml"; require "json"
ARGV.each do |p|
  begin
    d = YAML.safe_load(File.read(p), aliases: true, permitted_classes: [Date, Time, Symbol])
    puts "OK\\t#{p}\\t#{JSON.generate(d) rescue 'null'}"
  rescue Psych::SyntaxError => e
    puts "ERR\\t#{p}\\t#{e.line}\\t#{e.problem} #{e.context}"
  rescue => e
    puts "ERR\\t#{p}\\t0\\t#{e.class}: #{e.message.gsub(/\\s+/, ' ')}"
  end
end
`;
    let rubyMissing = false;
    function rubyYaml(paths) {
        const res = new Map();
        if (!paths.length) return res;
        const r = spawnSync("ruby", ["-rdate", "-e", RUBY, ...paths], { encoding: "utf8", maxBuffer: 1 << 28 });
        if (r.error || (r.status !== 0 && !r.stdout)) {
            rubyMissing = true;
            return null;
        }
        for (const line of r.stdout.split("\n")) {
            const parts = line.split("\t");
            if (parts[0] === "OK") res.set(parts[1], ["OK", parts.slice(2).join("\t")]);
            else if (parts[0] === "ERR") res.set(parts[1], ["ERR", Number(parts[2]), parts.slice(3).join("\t")]);
        }
        return res;
    }
    if (yamlJobs.length) {
        const td = mkdtempSync(path.join(tmpdir(), "style-check-"));
        try {
            const paths = yamlJobs.map((job, n) => {
                const p = path.join(td, `b${String(n).padStart(4, "0")}.yaml`);
                writeFileSync(p, job[2] + "\n");
                return p;
            });
            const res = rubyYaml(paths);
            if (res) {
                yamlJobs.forEach(([f, start], n) => {
                    bump(stats, "yaml blocks");
                    const r = res.get(paths[n]);
                    if (!r) put(f, start, "yaml block: the loader gave no answer");
                    else if (r[0] === "ERR") put(f, start + Math.max(r[1] - 1, 0), `yaml block: ${r[2]}`);
                });
            }
        } finally {
            rmSync(td, { recursive: true, force: true });
        }
    }
    const yamls = files.filter((f) => (f.endsWith(".yaml") || f.endsWith(".yml")) && read(f) !== null);
    const res = rubyYaml(yamls.map((f) => path.join(root, f)));
    if (res) {
        for (const f of yamls) {
            bump(stats, "YAML files");
            const r = res.get(path.join(root, f));
            if (!r) {
                put(f, 0, "YAML file: the loader gave no answer");
                continue;
            }
            if (r[0] === "ERR") {
                put(f, r[1], `YAML file does not load: ${r[2]}`);
                continue;
            }
            const doc = JSON.parse(r[1]);
            if (doc === null || typeof doc !== "object" || Array.isArray(doc)) {
                put(f, 0, "YAML file: the top level is not a mapping");
                continue;
            }
            if (!("openapi" in doc) && !("paths" in doc)) continue;
            for (const key of ["openapi", "info", "paths"]) if (!(key in doc)) put(f, 0, `OpenAPI document: no top-level ${key}`);
            let nref = 0;
            const walk = (node, where) => {
                if (Array.isArray(node)) node.forEach((v, i) => walk(v, `${where}/${i}`));
                else if (node && typeof node === "object") {
                    for (const [k, v] of Object.entries(node)) {
                        if (k === "$ref" && typeof v === "string") {
                            nref++;
                            if (!v.startsWith("#/")) {
                                put(f, 0, `OpenAPI document: $ref ${v} at ${where} leaves the document`);
                                continue;
                            }
                            let cur = doc;
                            for (const raw of v.slice(2).split("/")) {
                                const part = raw.replaceAll("~1", "/").replaceAll("~0", "~");
                                if (cur && typeof cur === "object" && !Array.isArray(cur) && part in cur) cur = cur[part];
                                else {
                                    put(f, 0, `OpenAPI document: $ref ${v} at ${where} does not resolve`);
                                    break;
                                }
                            }
                        } else walk(v, `${where}/${k}`);
                    }
                }
            };
            walk(doc, "");
            bump(stats, "$ref in OpenAPI documents", nref);
            for (const [pth, item] of Object.entries(doc.paths ?? {})) {
                if (!pth.startsWith("/")) put(f, 0, `OpenAPI document: path ${pth} does not start with /`);
                for (const [meth, op] of Object.entries(item ?? {})) {
                    if (["get", "put", "post", "patch", "delete"].includes(meth) && op && typeof op === "object" && !("responses" in op)) {
                        put(f, 0, `OpenAPI document: ${meth.toUpperCase()} ${pth} has no responses`);
                    }
                }
            }
        }
    }

    for (const f of files) {
        if (!f.endsWith(".json") || read(f) === null) continue;
        bump(stats, "JSON files");
        const text = read(f);
        try {
            JSON.parse(text);
        } catch (e) {
            const m = /line (\d+)/.exec(e.message);
            const pos = /position (\d+)/.exec(e.message);
            put(f, m ? Number(m[1]) : pos ? countNl(text, 0, Number(pos[1])) + 1 : 0, `JSON file does not parse: ${e.message}`);
            continue;
        }
        for (const [ln, k] of tparse(text).dups) put(f, ln, `JSON file: key ${k} stands twice in one object`);
    }

    const g = (k) => stats.get(k) ?? 0;
    notes[C] =
        `${g("fenced blocks")} fenced blocks, ${g("curl commands")} curl commands, ${g("curl -d bodies")} curl bodies, ` +
        `${g("request lines in blocks")} request lines, ${g("JSON files")} JSON files, ` +
        (rubyMissing ? "YAML not read: no ruby on this machine" : `${g("YAML files")} YAML files`);
    const pad = (v) => String(v).padStart(8);
    statLines[C] = [
        ...[...stats.keys()].sort().map((k) => `${pad(stats.get(k))}  ${k}`),
        "  conventions tolerated (blocks using each):",
        ...[...convStats.keys()].sort().map((k) => `${pad(convStats.get(k))}  ${k}`),
    ];
}

// ------------------------------------------------------------------ 3. gotchas
function checkGotchas() {
    const C = "gotchas";
    if (!mds.includes(GOT)) {
        notes[C] = `no ${GOT}`;
        return;
    }
    const nums = []; // [line, number]
    const other = [];
    for (const [no, line, code] of scanOf(GOT)) {
        if (code) continue;
        const m = /^(#{1,6})\s+(.*)$/s.exec(line);
        if (!m) continue;
        const n = /^(\d+)\.\s/.exec(m[2]);
        if (n && m[1].length === 2) nums.push([no, Number(n[1])]);
        else if (n) out(C, GOT, no, `numbered heading at level ${m[1].length}: ${m[2].slice(0, 70)}`);
        else if (m[1].length === 2) other.push([no, m[2]]);
    }
    let expect = 1;
    const seen = new Map();
    for (const [no, n] of nums) {
        if (seen.has(n)) out(C, GOT, no, `gotcha number ${n} repeats (first at line ${seen.get(n)})`);
        else seen.set(n, no);
        if (n !== expect) out(C, GOT, no, `gotcha heading ${n} where ${expect} is expected`);
        expect = n + 1;
    }
    for (const [no, h] of other) out(C, GOT, no, `level-2 heading without a number: ${h.slice(0, 70)}`);
    const N = nums.reduce((max, [, n]) => Math.max(max, n), 0);
    // the anchors each number has: the one of its heading, and an explicit `<a id="…">` that stands right above it
    const anchorsOf = new Map();
    let pending = [];
    for (const [, line, code] of scanOf(GOT)) {
        if (code) continue;
        const ids = [...line.matchAll(/<a\s+(?:name|id)=["']([^"']+)["']/g)].map((a) => a[1]);
        const h = /^##\s+(\d+)\.\s/.exec(line);
        if (h) {
            const n = Number(h[1]);
            if (!anchorsOf.has(n)) anchorsOf.set(n, []);
            anchorsOf.get(n).push(...pending);
            pending = [];
        } else if (ids.length) pending.push(...ids);
        else if (line.trim() !== "") pending = [];
    }
    for (const h of pageAnchors(GOT).headings) {
        const n = /^(\d+)\.\s/.exec(h.text);
        if (n && h.level === 2) anchorsOf.get(Number(n[1]))?.unshift(h.anchor);
    }
    let mentions = 0;
    let links = 0;
    for (const f of mds) {
        for (const [no, line, code] of scanOf(f)) {
            // a number named in words, also in the comment of a code block
            for (const m of line.matchAll(/[Gg]otchas?\s+#?(\d+(?:(?:\s*,\s*|\s+and\s+|\s+or\s+|\s*-\s*|\s+to\s+)\d+)*)/g)) {
                for (const n of m[1].match(/\d+/g)) {
                    mentions++;
                    if (!seen.has(Number(n))) out(C, f, no, `names gotcha ${n}; the page ends at ${N}`);
                }
            }
            if (code) continue;
            for (const m of line.matchAll(/\[([^\]]*)\]\(([^)\s#]*common-gotchas\.md)?#((\d+)-[^)\s]*)\)/g)) {
                if (!m[2] && f !== GOT) continue;
                links++;
                const target = Number(m[4]);
                const text = m[1];
                const before = line.slice(Math.max(0, m.index - 40), m.index);
                const inText = /[Gg]otchas?\s+#?(\d+)/.exec(text);
                const said = inText ?? /[Gg]otchas?\s+#?(\d+)[^\p{L}\p{N}_]*$/u.exec(before);
                if (said && Number(said[1]) !== target) out(C, f, no, `says gotcha ${said[1]}, link points at #${target}-...`);
                if (!said && /^\s*#?\d+\s*$/.test(text) && Number(text.trim().replace(/^#+/, "")) !== target) {
                    out(C, f, no, `link text ${text}, link points at #${target}-...`);
                }
                // the link carries the anchor of the heading with that number
                if (!anchorsOf.has(target)) out(C, f, no, `link points at #${m[3]}; there is no gotcha ${target}, the page ends at ${N}`);
                else if (!anchorsOf.get(target).includes(unquote(m[3]))) {
                    out(C, f, no, `link points at #${m[3]}; the heading of gotcha ${target} has the anchor #${anchorsOf.get(target)[0]}`);
                }
            }
        }
    }
    notes[C] = `N = ${N}: ${nums.length} numbered headings, the last is ${N}; ${mentions} mentions of a number, ${links} numbered links`;
}

// ------------------------------------------------------------------ prose helpers
/** The comment a line of a code block carries, as a string of the same length with the code blanked. */
function commentPart(line) {
    const m = /(^|\s)(#|\/\/)(\s|$)/.exec(line);
    if (!m) return "";
    const from = m.index + m[1].length;
    return " ".repeat(from) + line.slice(from);
}
function context(line, a, b, width = 60) {
    const s = Math.max(0, a - width);
    const e = Math.min(line.length, b + width);
    return (s > 0 ? "…" : "") + line.slice(s, e).trim() + (e < line.length ? "…" : "");
}

// ------------------------------------------------------------------ 4. words
const WORDS = [
    [/\b(earlier|older|previous|prior|next|later|newer|future|upcoming|coming|recent|latest|current|new) (release|version|build)s?\b/gi, null],
    [/\bin (a|the) future\b/gi, null],
    [/(?<!\b(?:is|are|be|been|was|were|being) )\bused to\b/gi, null],
    [/\bno longer\b/gi, null],
    [/\bpreviously\b/gi, null],
    [/\bformerly\b/gi, null],
    [/\blegacy\b/gi, null],
    [/\bdeprecated?\b|\bdeprecation\b/gi, null],
    [/\bnot yet\b/gi, null],
    [/\bfor now\b/gi, null],
    [/\bat the moment\b|\bat present\b/gi, null],
    [/\bplanned\b|\broadmap\b/gi, null],
    [/\bfixed in\b|\buntil fixed\b|\bwill be fixed\b|\bto be fixed\b|\bonce fixed\b|\bwhen fixed\b|\bis fixed\b|\bwas fixed\b|\bbeen fixed\b/gi, null],
    [/\bby design\b/gi, null],
    [/\bknown (bug|issue|limitation|defect|fault|problem)s?\b/gi, null],
    [/\bcurrently\b/gi, null],
    [/\bhistorical(ly)?\b/gi, null],
    [/(?<![\w.])v?2[0-9]\.\d{1,2}\.\d{1,3}\b/g, "version number"],
    [/(?<![\w.])v2[0-9]\.\d+\b(?!\.\d)/g, "version number"],
    [/\b(release|version|build)s?\s+(of\s+)?v?2[56]\.\d+/gi, "version number"],
    [/\b(since|as of|from|before|after|in|with)\s+(version|release|build)\s+v?\d[\w.]*/gi, "version number"],
];
function checkWords() {
    const C = "words";
    const skip = (f) => f === UPGRADING || f === STYLE || !notSelf(f);
    for (const f of textFiles) {
        if (skip(f)) continue;
        const rows = f.endsWith(".md") ? scanOf(f).map(([no, line, code]) => [no, code ? commentPart(line) : stripInlineCode(line), line]) : linesOf(f).map((line, k) => [k + 1, line, line]);
        for (const [no, line, written] of rows) {
            if (!line) continue;
            const hits = [];
            for (const [rx, name] of WORDS) {
                for (const m of line.matchAll(rx)) {
                    if (hits.some((h) => m.index < h.b && h.a < m.index + m[0].length)) continue;
                    hits.push({ a: m.index, b: m.index + m[0].length, name, text: m[0] });
                }
            }
            for (const h of hits.sort((x, y) => x.a - y.a)) {
                out(C, f, no, `${h.name ? h.name + " " : ""}"${h.text}": ${context(written, h.a, h.b)}`);
            }
        }
    }
}

// ------------------------------------------------------------------ 5. leaks
// The names are put together from pieces, so that a search of the tree for them does not stop at this file.
const glue = (...parts) => parts.join("");
const LEAKS = [
    [new RegExp(glue("(?<![xX]-)", "pil", "low"), "gi"), "the name of an internal framework", (f) => f !== "AGENTS.md"],
    [new RegExp(glue("poly", "juice"), "gi"), "the name of an internal product"],
    [new RegExp(glue("local", "host", ":5\\d{3}(?!\\d)"), "g"), "the host of a test server"],
    [new RegExp(glue("com\\.", "rup", "ert-"), "gi"), "the namespace of test data"],
    [new RegExp(glue("com\\.", "do", "cs-"), "gi"), "the namespace of test data"],
    [new RegExp(glue("open", "ses", "ame"), "gi"), "the key of a test server"],
    [new RegExp(glue("Sha", "de (AB|Stockholm|Göteborg|Floby)"), "g"), "a company of the demo data"],
    [
        /(?<![A-Za-z0-9=\/_.\-])(?:D(?:1[0-2]|[1-9])-\d{3}|(?:PT|DC)-\d{2}|[SN]-0\d{2}|(?:R\d{1,2}|[XWM]\d)-\d{3})(?![A-Za-z0-9_\-])/g,
        "the ID of a review item",
    ],
    [/(?<![\w.\-\/])src\/[\w.\/-]+\.tsx?\b/g, "a path of the platform's source"],
];
function checkLeaks() {
    const C = "leaks";
    for (const f of textFiles) {
        if (f === STYLE || !notSelf(f)) continue;
        linesOf(f).forEach((line, k) => {
            for (const [rx, name, applies] of LEAKS) {
                if (applies && !applies(f)) continue;
                for (const m of line.matchAll(rx)) out(C, f, k + 1, `${name}, "${m[0]}": ${context(line, m.index, m.index + m[0].length, 40)}`);
            }
        });
    }
}

// ------------------------------------------------------------------ 6. namespace
function checkNamespace() {
    const C = "namespace";
    const NS = /(?<![A-Za-z0-9.@_-])com\.([a-z0-9-]+)\.([A-Za-z0-9_\/-]*)/g;
    for (const f of mds) {
        if (f === STYLE || !notSelf(f)) continue;
        linesOf(f).forEach((line, k) => {
            for (const m of line.matchAll(NS)) {
                const label = m[1];
                if (label === "example" || label === "heads" || label === "acme") continue;
                if (label === "northwind-retail" && f.startsWith(TEMPLATES)) continue;
                // the two the pages quote: a key in a description of the API, and the example of a key that is refused
                if (label === "partner" && /^[a-z]+\//.test(m[2]) && f === "reference/sync-webhooks.md") continue;
                if (label === "mycompany" && f === "reference/primitives.md" && line.includes("com.mycompany.erp.id")) continue;
                out(C, f, k + 1, `namespace com.${label}. where an example takes com.example.: ${context(line, m.index, m.index + m[0].length, 40)}`);
            }
        });
    }
}

// ------------------------------------------------------------------ 7. spelling
const keep = (...groups) => groups.map((g) => g ?? "").join("");
const BRITISH = [
    [/\b((?:re|dis|un)?organi)s(e[drs]?|ing|ations?|ational)\b/gi, (m) => keep(m[1], zLike(m[0]), m[2])],
    [/\b(fulfil)(s|ments?)?\b/gi, (m) => keep(m[1], lLike(m[0]), m[2])],
    [/\b(catalog)ue(s|d)?\b/gi, (m) => keep(m[1], m[2])],
    [/\b(catalog)u(ing)\b/gi, (m) => keep(m[1], m[2])],
    [/\b(behavio)u(rs?|ral|rally)\b/gi, (m) => keep(m[1], m[2])],
    [/\b(analy)s(e[drs]?|ing)\b/gi, (m) => keep(m[1], zLike(m[0]), m[2])],
    [/\b((?:mis|un)?recogni)s(e[drs]?|ing|able)\b/gi, (m) => keep(m[1], zLike(m[0]), m[2])],
    [/\b((?:multi)?colo)u(r(?:s|ed|ing|ful)?)\b/gi, (m) => keep(m[1], m[2])],
    [/\b((?:un)?favo)u(r(?:s|ed|ing|ites?|able|ably)?)\b/gi, (m) => keep(m[1], m[2])],
    [/\b((?:re|un)?label)l(ed|ing)\b/gi, (m) => keep(m[1], m[2])],
    [/\b((?:re)?model)l(ed|ing)\b/gi, (m) => keep(m[1], m[2])],
    [/\b(program)me(s)?\b/gi, (m) => keep(m[1], m[2])],
    [/\b(gr)e(y(?:s|ed|ish)?)\b/gi, (m) => keep(m[1], m[0][2] === "E" ? "A" : "a", m[2])],
    [/\b((?:de)?seriali)s(e[drs]?|ing|ations?|able)\b/gi, (m) => keep(m[1], zLike(m[0]), m[2])],
    [/\b((?:de)?normali)s(e[drs]?|ing|ations?)\b/gi, (m) => keep(m[1], zLike(m[0]), m[2])],
];
const isUpper = (word) => word === word.toUpperCase();
const zLike = (word) => (isUpper(word) ? "Z" : "z");
const lLike = (word) => (isUpper(word) ? "L" : "l");
/** Prose with everything blanked that is not the page's own wording: code, link targets, URLs, quotes. */
function proseOnly(line) {
    return stripInlineCode(line)
        .replace(/\]\([^)]*\)/g, (m) => "]" + " ".repeat(m.length - 1))
        .replace(/^\s{0,3}\[[^\]]+\]:.*$/, blank)
        .replace(/<[^<>\s][^<>]*>/g, blank)
        .replace(/\bhttps?:\/\/\S+/g, blank)
        .replace(/"[^"]*"/g, blank)
        .replace(/“[^”]*”/g, blank);
}
function checkSpelling() {
    const C = "spelling";
    for (const f of mds) {
        if (f === STYLE || !notSelf(f)) continue;
        for (const [no, line, code] of scanOf(f)) {
            if (code) continue;
            const prose = proseOnly(line);
            for (const [rx, american] of BRITISH) {
                for (const m of prose.matchAll(rx)) out(C, f, no, `"${m[0]}" -> "${american(m)}": ${context(line, m.index, m.index + m[0].length, 40)}`);
            }
        }
    }
}

// ------------------------------------------------------------------ 8. status
const REASONS_ONE = "OK|Created|Accepted|Found|Unauthorized|Forbidden|Conflict|Gone|Locked";
const REASONS_MANY =
    "No Content|Partial Content|Multi-Status|Moved Permanently|See Other|Not Modified|Temporary Redirect|Permanent Redirect|" +
    "Bad Request|Payment Required|Not Found|Method Not Allowed|Not Acceptable|Request Timeout|Length Required|Precondition Failed|" +
    "Payload Too Large|Content Too Large|URI Too Long|Unsupported Media Type|Range Not Satisfiable|Expectation Failed|" +
    "Unprocessable Entity|Unprocessable Content|Too Many Requests|Precondition Required|Internal Server Error|Not Implemented|" +
    "Bad Gateway|Service Unavailable|Gateway Timeout";
const STATUS = [
    new RegExp(`(?<![\\w.-])[1-5]\\d\\d\\s+(?:${REASONS_ONE})\\b`, "g"),
    new RegExp(`(?<![\\w.-])[1-5]\\d\\d\\s+(?:${REASONS_MANY})\\b`, "gi"),
    /\bHTTP(?:\/\d(?:\.\d)?)?\s+[1-5]\d\d\b(?!\s+(?:No |Not |Bad |[A-Z][a-z]+ [A-Z]))/g,
];
function checkStatus() {
    const C = "status";
    for (const f of mds) {
        if (f === STYLE || !notSelf(f)) continue;
        for (const [no, line, code] of scanOf(f)) {
            if (code) continue;
            // the utility's own output, quoted
            const text = f === "features/config-import-export.md" ? line.replace(/"error":\s*"HTTP \d{3}"/g, blank) : line;
            const hits = [];
            for (const rx of STATUS) {
                for (const m of text.matchAll(rx)) {
                    if (!hits.some((h) => m.index < h.b && h.a < m.index + m[0].length)) hits.push({ a: m.index, b: m.index + m[0].length, text: m[0] });
                }
            }
            // "HTTP 404 Not Found" is one hit: the wider of the two
            for (const h of hits.sort((x, y) => x.a - y.a)) {
                const code3 = /[1-5]\d\d/.exec(h.text)[0];
                out(C, f, no, `status with words, "${h.text}", where the code alone is written (\`${code3}\`): ${context(line, h.a, h.b, 40)}`);
            }
        }
    }
}

// ------------------------------------------------------------------ 9. headings
// lower case inside a heading: articles, conjunctions and prepositions of three letters or fewer, and "with", "from", "into"
const SMALL = new Set("a an the and but or nor of for at by to vs via per as with from into".split(" "));
// short words that are a preposition in one heading and an adverb in the next ("Sign In"): left as written
const EITHER = new Set("in on up off out so yet if".split(" "));
// words that are written in lower case wherever they stand
const LOWER_NAMES = new Set("curl jq npm npx git epi-check localhost stdin stdout".split(" "));
function titleCase(heading) {
    const spans = [];
    // code spans and link targets are kept as they are
    const masked = heading
        .replace(/`[^`]*`/g, (m) => {
            spans.push(m);
            return `\x00${spans.length - 1}\x01`;
        })
        .replace(/\]\([^)]*\)/g, (m) => {
            spans.push(m);
            return `\x00${spans.length - 1}\x01`;
        });
    const parts = masked.split(/(\s+)/);
    const wordIdx = parts.map((p, i) => (i % 2 === 0 && p !== "" ? i : -1)).filter((i) => i >= 0);
    const last = wordIdx[wordIdx.length - 1];
    let first = true;
    for (const i of wordIdx) {
        const word = parts[i];
        const isFirst = first;
        // the word after a number ("12."), a colon or a dash opens a part of the heading
        first = /[:—–.?!]$/.test(word) || word === "-" || word === "/" || word === "|";
        const m = /^([(\["'“‘*_]*)(.*?)([)\]"'”’*_.,:;!?…]*)$/s.exec(word);
        const core = m[2];
        if (!core || core.includes("\x00")) continue;
        if (!/^\p{L}/u.test(core)) continue; // a number, a path, a symbol
        if (/[\d_\/.=~@${}<>()\\]/.test(core)) continue; // code-like
        if (/\p{Ll}.*\p{Lu}/u.test(core)) continue; // camelCase, iOS
        const lower = core.toLowerCase();
        if (LOWER_NAMES.has(lower) || lower.startsWith("x-")) continue;
        if (EITHER.has(lower) && !isFirst && i !== last) continue;
        const cap = (w) => (/^\p{Ll}/u.test(w) ? w[0].toUpperCase() + w.slice(1) : w);
        let fixed = core;
        // a letter that is a label ("Part A:") is not the article
        if (SMALL.has(lower) && !isFirst && i !== last) fixed = m[3] === "" || m[3] === "," ? lower : core;
        else if (core.includes("-")) {
            // "Key-Value", "End-to-End"; after one letter the word goes on: "E-mail"
            const [head, ...tail] = core.split("-");
            fixed = [cap(head), ...tail.map((w) => (head.length === 1 || SMALL.has(w) || EITHER.has(w) ? w : cap(w)))].join("-");
        } else fixed = cap(core);
        parts[i] = m[1] + fixed + m[3];
    }
    return parts.join("").replace(/\x00(\d+)\x01/g, (_, n) => spans[Number(n)]);
}
function checkHeadings() {
    const C = "headings";
    let total = 0;
    for (const f of mds) {
        if (f === STYLE || !notSelf(f)) continue;
        let hasToc = false;
        for (const [no, line, code] of scanOf(f)) {
            if (code) continue;
            const m = /^ {0,3}(#{1,6})\s+(.*?)(\s+#+)?\s*$/s.exec(line);
            if (!m || !m[2]) continue;
            total++;
            const heading = m[2];
            if (/^table of contents$/i.test(heading.replace(/[*_`]/g, "").trim())) hasToc = true;
            const wanted = titleCase(heading);
            if (wanted !== heading) out(C, f, no, `heading not in Title Case: "${heading}" -> "${wanted}"`);
        }
        const lines = linesOf(f);
        const count = lines[lines.length - 1] === "" ? lines.length - 1 : lines.length;
        if (count > 1000 && !hasToc && f !== GOT) out(C, f, 1, `${count} lines and no "Table of Contents" heading`);
    }
    notes[C] = `${total} headings in ${mds.length} pages`;
}

// ------------------------------------------------------------------ run
const CHECKS = {
    links: { run: checkLinks, error: true },
    blocks: { run: checkBlocks, error: true },
    gotchas: { run: checkGotchas, error: true },
    words: { run: checkWords, error: false },
    leaks: { run: checkLeaks, error: true },
    namespace: { run: checkNamespace, error: true },
    spelling: { run: checkSpelling, error: true },
    status: { run: checkStatus, error: true },
    headings: { run: checkHeadings, error: false },
};

const args = process.argv.slice(2);
const options = new Set(args.filter((a) => a.startsWith("--")));
const [which, ...only] = args.filter((a) => !a.startsWith("--"));
const KNOWN = ["--no-allow", "--print-allow", "--stats"];
const unknown = [...options].filter((o) => !KNOWN.includes(o));
if (!which || (which !== "all" && !CHECKS[which]) || unknown.length) {
    console.error(`usage: node tools/style-check/check.mjs <${Object.keys(CHECKS).join("|")}|all> [paths…] [${KNOWN.join("] [")}]`);
    process.exit(2);
}
const selected = which === "all" ? Object.keys(CHECKS) : [which];
const scopes = only.map((p) => normpath(posix.normalize(p.split(path.sep).join("/"))));
const inScope = (f) => !scopes.length || scopes.some((s) => s === "." || f === s || f.startsWith(s + "/"));

function allowed(check) {
    const set = new Set();
    if (options.has("--no-allow")) return set;
    const file = path.join(root, SELF, `${check}-allow.txt`);
    if (!existsSync(file)) return set;
    for (const raw of readFileSync(file, "utf8").split("\n")) {
        const entry = raw.trim();
        if (!entry || entry.startsWith("#")) continue;
        const cut = entry.indexOf(": ");
        if (cut > 0) set.add(`${entry.slice(0, cut)}\0${entry.slice(cut + 2).trim()}`);
    }
    return set;
}
const lineText = (f, line) => (line > 0 ? (linesOf(f)[line - 1] ?? "").trim() : "");

let failed = false;
const summary = [];
for (const name of selected) {
    const from = findings.length;
    CHECKS[name].run();
    const allow = allowed(name);
    let mine = findings.slice(from).filter((x) => inScope(x.file));
    const before = mine.length;
    mine = mine.filter((x) => !allow.has(`${x.file}\0${lineText(x.file, x.line)}`));
    mine.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line || (a.msg < b.msg ? -1 : a.msg > b.msg ? 1 : 0)));
    if (options.has("--print-allow")) {
        const entries = new Set(mine.filter((x) => x.line > 0).map((x) => `${x.file}: ${lineText(x.file, x.line)}`));
        for (const e of entries) console.log(e);
    } else for (const x of mine) console.log(`${x.file}:${x.line}: [${name}] ${x.msg}`);
    const isError = CHECKS[name].error;
    if (isError && mine.length) failed = true;
    const count = isError ? `${mine.length} finding${mine.length === 1 ? "" : "s"}` : `${mine.length} to read`;
    const set = before - mine.length ? `, ${before - mine.length} set aside by ${name}-allow.txt` : "";
    summary.push(`${name}: ${count}${set}${notes[name] ? ` (${notes[name]})` : ""}`);
    if (options.has("--stats") && statLines[name]) summary.push(...statLines[name]);
}
const say = options.has("--print-allow") ? console.error : console.log;
for (const line of summary) say(line);
process.exit(failed ? 1 : 0);
