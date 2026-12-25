# Style Check

The checks to run on this repository before a commit. One script, Node 22 or later, no dependencies.

```bash
node tools/style-check/check.mjs <check> [paths…]
```

Run it from the root of the repository. It reads the files that `git ls-files` lists and writes nothing. Each finding is one line, `path:line: [check] message`, and each check ends with one summary line. A path or a folder after the name of the check narrows what is printed to that part of the tree.

## The Commands

| Command | What it checks | Expected output |
|---|---|---|
| `node tools/style-check/check.mjs links` | Every relative link leads to a file that exists, and its `#anchor` to a heading or an `<a id="…">` of that file. Every page is named in the trees of `README.md` and `AGENTS.md`; the `README.md` of a folder that a tree names on one line counts as named with it. | No finding |
| `node tools/style-check/check.mjs blocks` | Every fenced block closes. JSON blocks, `curl -d` bodies and bodies under a request line parse. Each `curl` command has balanced quotes, one URL and a method that fits. The `.json` files parse and the OpenAPI documents resolve their `$ref`. | No finding |
| `node tools/style-check/check.mjs gotchas` | `reference/common-gotchas.md` is numbered 1 to N without a gap or a repeat, and every "gotcha NN" on another page names a number that exists and links to the anchor of that heading. The summary line prints N. | No finding |
| `node tools/style-check/check.mjs words` | Words that speak of releases or of a state in time: "earlier release", "no longer", "currently", "deprecated", "by design", a version number, and the like. | A list to read |
| `node tools/style-check/check.mjs leaks` | Internal names, hosts and data of test servers, IDs of review items, paths of source files. | No finding |
| `node tools/style-check/check.mjs namespace` | Example identifiers in a namespace other than `com.example.` (`com.acme.` for a second system, `com.heads.` for the API's own). | No finding |
| `node tools/style-check/check.mjs spelling` | British forms in prose where the pages use the American ones: "organisation", "catalogue", "behaviour", and the like. `Cancelled` stays, as the API spells it. | No finding |
| `node tools/style-check/check.mjs status` | A status code written with its reason phrase in prose, such as "404 Not Found", where the pages write the code alone. | No finding |
| `node tools/style-check/check.mjs headings` | Headings that are not in Title Case, each with a suggested form, and pages of more than 1,000 lines without a "Table of Contents" heading. | A list to read |
| `node tools/style-check/check.mjs all` | All nine, in this order. | As above |

The exit code is 1 when a check that must print no finding prints one. `words` and `headings` never fail a run: a watched word can stand in its plain sense, and the Title Case rule is a simple one, so a person reads what they print.

## What the Checks Leave Out

- Code blocks and inline code are left out where a check is about prose: `spelling` and `headings` skip both, and `spelling` also skips link targets and text in double quotes, which is how the pages quote a description or a message of the API. `words` reads prose and the comments inside code blocks. `status` reads prose and inline code. `leaks` and `namespace` read every line.
- `words` and `leaks` also read the other text files under `tools/` and `guide/examples/payment-epi/`.
- `words` skips `reference/upgrading-to-26-2-7.md`, the one page that names versions. `STYLE.md` and this folder are skipped by every check that reads wording.

## Lines That Were Read and Are Fine

A file `<check>-allow.txt` in this folder lists lines that a check would print and that are right as they stand. One entry a line:

```
path: the text of the line, trimmed
```

A finding on a listed line is not printed; the summary line says how many were set aside. An entry stops matching when its line changes, so a changed line is read again.

```bash
# print everything, the listed lines too
node tools/style-check/check.mjs words --no-allow

# print the findings as entries, to read and then add to the file
node tools/style-check/check.mjs words --print-allow
```

`--stats` adds the counts of what `blocks` parsed.

## YAML

Node has no YAML reader of its own. Where `ruby` is installed, `blocks` uses its reader for YAML blocks and for the OpenAPI documents; where it is not, the summary line says that YAML was not read.
