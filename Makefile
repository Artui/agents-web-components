.PHONY: help init test lint check-contract lint-fix format format-check type-check deps-bump build docs docs-serve demo demo-check demo-pages demo-pages-check release-bump release-publish release-publish-prepare release-publish-finalize release-check-branch

help:
	@echo "Available targets:"
	@echo "  init             Install deps (pnpm) and install pre-commit hooks"
	@echo "  test             Run vitest with coverage (100% required)"
	@echo "  lint             Run biome check + tsc --noEmit + check-contract"
	@echo "  check-contract   Refuse a contract schema changed without a contractVersion bump"
	@echo "  lint-fix         Auto-fix lint issues with biome"
	@echo "  format           Format with biome"
	@echo "  format-check     Verify formatting"
	@echo "  type-check       Run tsc --noEmit"
	@echo "  deps-bump        Upgrade pinned dependencies (pnpm update --latest)"
	@echo "  build            Bundle to dist/ (esbuild + tsc declarations)"
	@echo "  docs             Build the mkdocs site into site/ (strict)"
	@echo "  docs-serve       Serve the docs site locally with reload"
	@echo "  release-bump     Bump version files + CHANGELOG. Usage: make release-bump VERSION=X.Y.Z"
	@echo "  release-publish  prepare → npm publish → finalize (workstation release)"
	@echo "  release-publish-prepare   Run by release.yml on push to main (no-op unless bumped)"
	@echo "  release-publish-finalize  Tag vX.Y.Z + create GitHub Release after npm publish"
	@echo "  release-check-branch      Check a release PR's bump. Usage: RELEASE_BRANCH=release/X.Y.Z[-suffix] make release-check-branch"

init:
	pnpm install
	pnpm exec pre-commit install || pre-commit install

test:
	pnpm test

lint:
	pnpm lint
	pnpm type-check
	python3 scripts/check-contract

check-contract:
	python3 scripts/check-contract --base-ref origin/main

lint-fix:
	pnpm lint:fix

format:
	pnpm format

format-check:
	pnpm format:check

type-check:
	pnpm type-check

deps-bump:
	pnpm update --latest

build:
	pnpm build

# The docs site is mkdocs-material, as in the Python family; uv supplies the pinned tools.
DOCS_RUN := uv run --no-project --with-requirements docs/requirements.txt

docs:
	$(DOCS_RUN) mkdocs build --strict

docs-serve:
	$(DOCS_RUN) mkdocs serve

# One command from a clean checkout: install (no hooks), build the bundles the
# demo imports, then serve it.
demo:
	pnpm install --frozen-lockfile
	pnpm build
	node demo/mock-server.mjs

# Every scenario's Try buttons and Reset start over (headless Chromium).
demo-check: build
	node demo/check-reset.mjs

# The demo as static files in build/pages-demo, its mock server in a service worker: what
# release.yml publishes beside the docs. `node demo/pages/static-server.mjs` serves it.
demo-pages: build
	node scripts/build-pages-demo.mjs

demo-pages-check: demo-pages
	node demo/pages/check-pages.mjs
	HOSTED=1 node demo/check-reset.mjs

# Release pipeline. Version lives in src/version.ts; package.json mirrors via
# scripts/release-bump.mjs (driven by `make release-bump VERSION=X.Y.Z`).
RELEASE_PACKAGE_NAME := @artooi/agents-web-components
RELEASE_VERSION_FILES := src/version.ts|^export const VERSION[^=]*= *

release-bump:
	@if [ -z "$(VERSION)" ]; then \
		echo "Usage: make release-bump VERSION=X.Y.Z"; exit 1; \
	fi
	node scripts/release-bump.mjs "$(VERSION)"
	@echo ""
	@echo "Bumped to $(VERSION). Edit CHANGELOG.md to fill the new section,"
	@echo "review with 'git diff', then run 'make release-publish'."

release-publish:
	@PACKAGE_NAME='$(RELEASE_PACKAGE_NAME)' \
	VERSION_FILES="$$(printf '$(RELEASE_VERSION_FILES)')" \
		bash scripts/release-publish.sh all

release-publish-prepare:
	@PACKAGE_NAME='$(RELEASE_PACKAGE_NAME)' \
	VERSION_FILES="$$(printf '$(RELEASE_VERSION_FILES)')" \
		bash scripts/release-publish.sh prepare

release-publish-finalize:
	@PACKAGE_NAME='$(RELEASE_PACKAGE_NAME)' \
	VERSION_FILES="$$(printf '$(RELEASE_VERSION_FILES)')" \
		bash scripts/release-publish.sh finalize

# The branch reaches the script through RELEASE_BRANCH in the environment, never
# spliced into this recipe: a ref name may hold quotes, `$` or backticks.
release-check-branch:
	@PACKAGE_NAME='$(RELEASE_PACKAGE_NAME)' \
	VERSION_FILES="$$(printf '$(RELEASE_VERSION_FILES)')" \
		bash scripts/release-publish.sh check-branch
