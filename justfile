# List available recipes
default:
    @just --list

# Install the lint tools at the versions mise.toml pins, dependencies for every package, and the docs tools in docs/
install:
    mise install
    npm ci
    npm ci --prefix docs

# Build every package
build:
    npm run build

# Run every package's tests
test:
    npm test

# Typecheck every package
typecheck:
    npm run typecheck

# Build the docs site into docs/out: the home page, the API reference, the vocabulary viewer and Turtle, and the save button preview
docs: build
    node docs/build-site.js

# Serve the docs site, once built, on http://localhost:4003
docs-serve:
    python3 -m http.server --directory docs/out 4003

# Measure every package's unit test coverage, and print a table of it per file
coverage:
    npm run coverage
    python3 .github/actions/coverage-measure/coverage-report.py --summarize packages/*/coverage/lcov.info > coverage-summary.json
    python3 .github/actions/coverage-measure/coverage-report.py --summary coverage-summary.json
    rm coverage-summary.json

# Each lint recipe runs its tool at the version mise.toml pins, whatever else
# is on the PATH, so `just lint` checks exactly what CI's Lint job does.
pinned := "mise exec --"

# Run every lint check, at the versions mise.toml pins
lint: flint actionlint zizmor shellcheck ruff markdownlint biome eslint

# Check the repo's files and folders against .flint
flint:
    {{ pinned }} flint

# Lint the GitHub Actions workflows, and the shell scripts inside them
actionlint:
    {{ pinned }} actionlint

# Audit the GitHub Actions workflows for security problems
zizmor:
    {{ pinned }} zizmor --offline .github

# Lint the standalone shell scripts
shellcheck:
    {{ pinned }} shellcheck .github/actions/*/*.sh

# Lint and format-check the Python scripts
ruff:
    {{ pinned }} ruff check
    {{ pinned }} ruff format --check

# Lint every Markdown file
markdownlint:
    {{ pinned }} docs/node_modules/.bin/markdownlint-cli2

# Lint the packages' TypeScript and CSS
biome:
    {{ pinned }} biome lint --error-on-warnings

# Check the packages' doc comments: their syntax, and a blank line before each one (after `npm ci --prefix docs`)
eslint *args:
    {{ pinned }} docs/node_modules/.bin/eslint --config docs/eslint.config.js 'packages/*/src/**/*.ts' 'packages/*/test/**/*.ts' {{ args }}
