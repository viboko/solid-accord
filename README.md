<img src="assets/solid-accord-icon.svg" alt="" width="96" height="96">

# Solid Accord

Solid Accord lets a child's work be saved to their own [Solid](https://solidproject.org/) Pod, and shared only when the
child and their guardian agree. Nothing here is specific to any one tool: an app, such as solid-blocks for block-based
coding, uses Solid Accord to save its work.

**Read the docs, with the API reference and a playground for the Save button, at
[solid-accord.viboko.dev](https://solid-accord.viboko.dev).**

## Packages

| Package | What it is |
| - | - |
| [`packages/core`](packages/core) | `@viboko/solid-accord-core`: the parts that run outside the browser. For now, an app's Client ID Document and the Vite plugin that serves and builds it |
| [`packages/browser`](packages/browser) | `@viboko/solid-accord-browser`: the client a web app saves with, in the browser and to a Pod, loading the work back after the Solid login. It does all the work with the Pod: writing a work, finding its container through the type index, and the failures |
| [`packages/vocabulary`](packages/vocabulary) | `@viboko/solid-accord-vocabulary`: the shape a work's `meta.ttl` meets, and a check against it |
| [`packages/save-button`](packages/save-button) | `@viboko/solid-save-button`: a Save button that saves, says where saves go, and connects a Pod, themed with CSS |

Still to come, alongside it: the dashboard where a child and their guardian decide on shares, the agent that carries
those decisions out, and the `accord` vocabulary for guardianship and consent, in the vocabulary package.

Each package is versioned and released on its own, and everything new starts at 0.1.0.

## Developing

You need [mise](https://mise.jdx.dev/) and [just](https://just.systems/). This is an npm workspaces repository: install
once, at the root.

```bash
just install
just test
just typecheck
just build
```

`just install` installs the lint tools with mise, at the versions [`mise.toml`](mise.toml) pins, then every package's
dependencies. Each recipe runs across every package. To work on one, run its scripts in its folder, or from the root with
`--workspace`, for example `npm test --workspace=packages/browser`.

## Linting

```bash
just lint
```

`just lint` runs every lint check, and the [CI](.github/workflows/ci.yml) workflow's Lint job runs the same. Each check
is a recipe of its own, such as `just biome`:

- `flint` checks every file and folder against the allow-list in [`.flint`](.flint), so a new kind of file goes in
  there in the same PR that adds it.
- `actionlint` and `zizmor` check the GitHub Actions workflows, and `shellcheck` the shell scripts.
- `ruff` lints and format-checks the Python script, and `markdownlint` the Markdown.
- `biome` lints the packages' TypeScript and CSS.
- `eslint` checks the syntax of the packages' doc comments, with ESLint's
  [TSDoc rule](https://tsdoc.org/pages/packages/eslint-plugin-tsdoc/), and that each doc comment has a blank line
  before it, with [`@stylistic/lines-around-comment`](https://eslint.style/rules/lines-around-comment), so it's plain
  which member it belongs to. `just eslint --fix` adds the lines.

[`mise.toml`](mise.toml) pins each standalone tool's version, and [`mise.lock`](mise.lock) its checksums. After
changing a version, run `mise lock` and commit both. The lint tools that are npm packages, ESLint and markdownlint, are
in [`docs/`](docs) instead, pinned by its lockfile, and `just install` installs them.

## Docs site

```bash
just docs
just docs-serve
```

`just docs` builds the packages, then the docs site into `docs/out/`, and `just docs-serve` serves it on
<http://localhost:4003>. The site is to be published at `solid-accord.viboko.dev`, with:

| Address | What | Made from |
| - | - | - |
| `/` | A short home page linking to the rest | [`docs/site/index.html`](docs/site/index.html) |
| `/typedoc/` | The API reference | The doc comments in each package's `src/`, by [TypeDoc](https://typedoc.org) |
| `/vocabulary/` | The vocabulary viewer, a page for people | Each Turtle file in [`packages/vocabulary/src`](packages/vocabulary/src) |
| `/ns/` | The vocabularies and shapes themselves, as Turtle, each at the address its `@base` gives | The same Turtle files, as they are |
| `/solid-save-button/` | A playground for the save button: each state and theme, with every custom property and its words to change, and the CSS and TypeScript for them | [`docs/site/solid-save-button/`](docs/site/solid-save-button), and the package's build |

[`docs/build-site.js`](docs/build-site.js) builds it. It also draws the PNG icons, for browser tabs and phones' home
screens, from [`assets/solid-accord-icon.svg`](assets/solid-accord-icon.svg) each time, with
[resvg](https://github.com/thx/resvg-js), so none are committed. The API reference fails on a warning, such as an export
with no doc comment or a link that doesn't resolve, and CI's Test job builds the whole site to check.

The output isn't committed. The [Docs](.github/workflows/docs.yml) workflow deploys it to GitHub Pages. It runs by hand
after a release, with a ref for each part, so each matches a release of its own package: the API reference from a
`core-v*` tag, the vocabulary and the save button from theirs. Until there are tags, each defaults to `main`. Pages
needs the repo to be public, so it waits for the first public version, and for **Settings → Pages** to use GitHub
Actions, with `solid-accord.viboko.dev` as the custom domain.

TypeDoc and ESLint's TSDoc rule read the code with TypeScript's compiler API, which TypeScript 7 doesn't have, so they
can't use the workspace's TypeScript. They're in [`docs/`](docs), with their own `package.json` and lockfile, and
TypeScript 6. Once both support TypeScript 7, they can move into the workspace.

## Test coverage

`just coverage` measures every package's unit tests, prints a table per file, and writes an HTML report to each
package's `coverage/` folder.

On a PR, the [Coverage](.github/workflows/coverage.yml) workflow measures the PR and its base commit, and
[Coverage (publish)](.github/workflows/coverage-publish.yml) posts the comparison as a comment, marking each rise 🟢
and drop 🔴. It's for information only, with no thresholds, and isn't a required check. A PR that changes nothing
under `packages/` or the coverage tooling isn't measured.

The work is in two composite actions that know nothing about this repository, so that another repository can use them
if it can write lcov: [`coverage-measure`](.github/actions/coverage-measure/action.yml) and
[`coverage-publish`](.github/actions/coverage-publish/action.yml). While this repository is private, that needs
**Settings → Actions → General → Access** to allow it.

## Dependencies

[Dependabot](.github/dependabot.yml) opens a PR each week for newer npm packages, in the workspace and in `docs/`, and
for newer GitHub Actions, waiting a week after each release. Its security updates and alerts are on too. It doesn't
read `mise.toml`, so the lint tools are bumped by hand, then `mise lock`.

## How this is built

Solid Accord is written with an AI coding assistant, [Claude Code](https://claude.com/claude-code). Every change
reaches `main` through a pull request that the maintainer reviews and merges, once the type checks, tests and linters
pass. Commits made with Claude Code say so, in a `Co-Authored-By` line.

## Licence

MIT, except where a package says otherwise. The vocabulary's Turtle files are under CC BY 4.0.

Contributions need a Contributor Licence Agreement: see [CONTRIBUTING.md](CONTRIBUTING.md).
