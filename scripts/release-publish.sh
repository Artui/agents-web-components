#!/usr/bin/env bash
#
# release-publish.sh — single source of truth for the release flow (npm variant).
#
# Mirror of the Python packages' scripts/release-publish.sh, adapted for an
# npm/pnpm package. Phases:
#   prepare   Extract version, no-op on any commit after the tagged one, run tests,
#             build dist, extract CHANGELOG section, write release metadata under
#             .release-metadata/. Emits `version=…` and one true|false gate per later
#             step to $GITHUB_OUTPUT when running under GitHub Actions: `released`
#             (npm publish), `finalize` (tag + GitHub Release) and `docs` (the hosted
#             demo and the docs deploy).
#   finalize  Tag, push the tag (retried), and create a GitHub Release. Skipped
#             automatically if prepare decided no release.
#   all       prepare → pnpm publish → finalize. Used for manual workstation
#             releases (CI does the npm publish via the workflow between prepare
#             and finalize so OIDC provenance is attached).
#   check-branch  Run on a release PR from `release/X.Y.Z` (a `-suffix` after the
#             version is allowed): fail unless src/version.ts and package.json
#             report the branch's X.Y.Z, CHANGELOG.md has a non-empty [X.Y.Z]
#             section, and tag vX.Y.Z does not exist. Otherwise `prepare` on the
#             merge finds an existing tag and ships nothing, green. Reports every
#             failure rather than the first.
#
# Re-running a failed release job is the intended recovery, at whichever step it
# failed, so no phase repeats an effect that already landed and none is skipped for
# an earlier one that did. Before the tag, a re-run is a whole release, and the
# workflow's publish skips a version npm already has. After it, the checkout is the
# tagged commit, which no ordinary merge is: `prepare` rebuilds, turns the publish off,
# and leaves `finalize` and the docs on. Behind a newer version the docs stay as they
# are and the Release is not marked latest. Never push the tag by hand: it stands for a
# finished publish, so the re-run would never make one.
#
# A merge can land between a publish and the re-run that tags it. `prepare` fails on
# that merge, because npm holds a package its commit does not build. A version that was
# never published is released by whichever merge gets its tests green, and re-running
# that merge's job finishes it, as long as it packs the same files again.
#
# Required env:
#   PACKAGE_NAME    The name on npm, for the logs and for asking npm about a version.
#   VERSION_FILES   Newline-separated `path|grep-extractor` pairs. The extractor
#                   pattern selects a line of the form `… = "X.Y.Z"`. All entries
#                   must agree; the first wins.
#
# Optional env:
#   DRY_RUN=1       Skip side-effecting steps (pnpm publish, git push, gh release).
#   GH_TOKEN        Required for `finalize` outside DRY_RUN (gh CLI auth).
#   RELEASE_BRANCH  The head branch, `release/X.Y.Z[-suffix]`, for `check-branch`.
#                   Read from env only, so no caller splices it into a shell line.

set -euo pipefail

phase="${1:-}"
if [[ -z "$phase" ]]; then
    echo "usage: $0 <prepare|finalize|all|check-branch>" >&2
    exit 2
fi

: "${PACKAGE_NAME:?PACKAGE_NAME must be set}"
: "${VERSION_FILES:?VERSION_FILES must be set}"

log() { echo "[release-publish:${phase}] $*"; }

extract_versions() {
    local first_version="" current_version=""
    local entry path pattern
    while IFS= read -r entry; do
        [[ -z "$entry" ]] && continue
        path="${entry%%|*}"
        pattern="${entry#*|}"
        if [[ ! -f "$path" ]]; then
            echo "version source not found: $path" >&2
            exit 1
        fi
        current_version="$(awk -F '"' "/${pattern}/ { print \$2; exit }" "$path")"
        if [[ -z "$current_version" ]]; then
            echo "could not extract version from $path with pattern '$pattern'" >&2
            exit 1
        fi
        if [[ -z "$first_version" ]]; then
            first_version="$current_version"
        elif [[ "$current_version" != "$first_version" ]]; then
            echo "version drift: $path reports $current_version, expected $first_version" >&2
            exit 1
        fi
    done <<<"$VERSION_FILES"
    if [[ -z "$first_version" ]]; then
        echo "VERSION_FILES yielded no versions" >&2
        exit 1
    fi
    printf '%s' "$first_version"
}

assert_package_json_matches() {
    local version="$1" pkg_version
    pkg_version="$(node -p "require('./package.json').version")"
    if [[ "$pkg_version" != "$version" ]]; then
        echo "version drift: package.json reports $pkg_version, expected $version" >&2
        exit 1
    fi
}

emit_output() {
    local key="$1" value="$2"
    if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
        printf '%s=%s\n' "$key" "$value" >>"$GITHUB_OUTPUT"
    fi
}

tag_on_origin() {
    [[ -n "$(git ls-remote --tags origin "refs/tags/$1" 2>/dev/null)" ]]
}

tag_exists() {
    git rev-parse -q --verify "refs/tags/$1" >/dev/null || tag_on_origin "$1"
}

# Whether HEAD itself set the version, rather than a commit before it. HEAD^ is main before
# the merge, since main takes squash merges only. A version file HEAD^ does not have, or
# where the pattern finds nothing, says nothing about the version: that is not setting it.
version_set_by_head() {
    local entry before
    entry="$(awk 'NF { print; exit }' <<<"$VERSION_FILES")"
    before="$(git show "HEAD^:${entry%%|*}" 2>/dev/null \
        | awk -F '"' "/${entry#*|}/ { print \$2; exit }" || true)"
    [[ -n "$before" && "$before" != "$1" ]]
}

# Whether npm has the version, saving its answer to the file given. No clear answer ends the
# run: a guess could publish.
on_registry() {
    local status
    status="$(curl -sS -o "${2:-/dev/null}" -w '%{http_code}' --max-time 30 --retry 3 \
        "https://registry.npmjs.org/${PACKAGE_NAME/\//%2F}/$1" || true)"
    case "$status" in
        200) return 0 ;;
        404) return 1 ;;
    esac
    echo "could not tell whether $PACKAGE_NAME $1 is on npm (status '$status')" >&2
    exit 1
}

# Whether the package in npm's saved answer (answer.json in the directory given) is the one
# this tree packs. The tar inside is compared, not `dist.integrity`: that hashes the gzip
# around it, whose bytes change with the zlib of the Node that packed. It has to be `pnpm
# pack`, as `npm pack` writes another tar from the same files.
registry_holds_our_build() {
    local dir="$1" url
    url="$(node -p 'JSON.parse(fs.readFileSync(process.argv[1], "utf8")).dist.tarball' \
        "$dir/answer.json" 2>/dev/null)" || return 1
    curl -sSf -o "$dir/theirs.tgz" --max-time 120 --retry 3 "$url" || return 1
    pnpm pack --out "$dir/ours.tgz" >/dev/null || return 1
    gzip -t "$dir/ours.tgz" "$dir/theirs.tgz" || return 1
    cmp -s <(gzip -dc "$dir/ours.tgz") <(gzip -dc "$dir/theirs.tgz")
}

# Whether HEAD is the commit the tag names: a re-run of its release job, never a later merge.
on_tagged_commit() {
    [[ "$(git rev-parse -q --verify "refs/tags/$1^{commit}")" == "$(git rev-parse HEAD)" ]]
}

# Whether a higher vX.Y.Z than the given version is tagged. Pre-releases do not count.
newer_version_tagged() {
    git tag --list 'v*' | awk -v ver="$1" '
        BEGIN { split(ver, own, ".") }
        /^v[0-9]+\.[0-9]+\.[0-9]+$/ {
            split(substr($0, 2), tag, ".")
            for (i = 1; i <= 3; i++) {
                if (tag[i] + 0 > own[i] + 0) newer = 1
                if (tag[i] + 0 != own[i] + 0) break
            }
        }
        END { exit !newer }'
}

push_tag() {
    # Retried, because the failure it protects against is transport rather than
    # state. GitHub rejects a healthy tag push with a server-side
    # `remote: fatal error in commit_refs` often enough to have cost a release:
    # the package was already on the registry, so the tag, the GitHub Release and
    # the docs deploy were all lost to one flake. Seconds of retry buys back a re-run.
    local tag="$1" attempt=1 delay=5
    until git push origin "$tag"; do
        # A push can land and still report failure. Ask the remote rather than
        # retrying into a "tag already exists" error and reporting that instead.
        if tag_on_origin "$tag"; then
            log "$tag reached the remote despite the error, continuing"
            return 0
        fi
        if ((attempt >= 3)); then
            echo "tag push of $tag failed after $attempt attempts" >&2
            return 1
        fi
        log "tag push failed (attempt $attempt of 3), retrying in ${delay}s"
        sleep "$delay"
        attempt=$((attempt + 1))
        delay=$((delay * 2))
    done
}

extract_changelog_section() {
    local version="$1" out_file="$2"
    awk -v ver="$version" '
        BEGIN { capture = 0 }
        /^## \[/ {
            if (capture) { exit }
            if (index($0, "[" ver "]") == 4) { capture = 1; next }
        }
        capture { print }
    ' CHANGELOG.md \
        | awk 'NF { found = 1 } found { lines[++n] = $0 }
               END { last = n; while (last > 0 && lines[last] ~ /^[[:space:]]*$/) last--;
                     for (i = 1; i <= last; i++) print lines[i] }' \
        >"$out_file"
    if [[ ! -s "$out_file" ]]; then
        echo "CHANGELOG.md has no [$version] section" >&2
        exit 1
    fi
}

do_prepare() {
    local version asked docs=true may_be_published=false
    released=true
    version="$(extract_versions)"
    assert_package_json_matches "$version"
    log "package=$PACKAGE_NAME version=$version"

    if [[ -z "${GITHUB_ACTIONS:-}" ]]; then
        rm -rf dist .release-metadata
    fi

    git fetch --tags --quiet origin || true
    if tag_exists "v$version"; then
        released=false
        if ! on_tagged_commit "v$version"; then
            log "v$version already released, nothing to publish"
            emit_output released false
            emit_output finalize false
            emit_output docs false
            emit_output version "$version"
            return 0
        fi
        if ! tag_on_origin "v$version" && ! on_registry "$version"; then
            released=true
        fi
        log "v$version is tagged on this commit, finishing its release (publish: $released)"
    elif ! version_set_by_head "$version"; then
        may_be_published=true
    fi
    if newer_version_tagged "$version"; then
        log "a newer version is tagged, leaving its docs in place"
        docs=false
    fi

    log "running final test gate"
    pnpm test

    log "building distributions"
    pnpm build

    if [[ "$may_be_published" == true ]]; then
        asked="$(mktemp -d)"
        if on_registry "$version" "$asked/answer.json" && ! registry_holds_our_build "$asked"; then
            echo "$PACKAGE_NAME $version is on npm, but not known to be this commit's build:" \
                "re-run the release job that published it, or release a new version" >&2
            exit 1
        fi
        rm -rf "$asked"
    fi

    mkdir -p .release-metadata
    extract_changelog_section "$version" .release-metadata/release-notes.md
    printf '%s\n' "$version" >.release-metadata/RELEASE_VERSION

    emit_output released "$released"
    emit_output finalize true
    emit_output docs "$docs"
    emit_output version "$version"
    log "prepared release v$version"
}

do_finalize() {
    if [[ ! -f .release-metadata/RELEASE_VERSION ]]; then
        log "no .release-metadata/RELEASE_VERSION — prepare did not run or short-circuited; nothing to finalize"
        return 0
    fi
    local version
    version="$(cat .release-metadata/RELEASE_VERSION)"
    log "finalizing v$version"

    if [[ "${DRY_RUN:-}" == "1" ]]; then
        log "DRY_RUN=1, skipping tag push and gh release create"
        return 0
    fi

    if tag_on_origin "v$version"; then
        log "tag v$version already exists, skipping push"
    else
        if ! tag_exists "v$version"; then
            git config user.name 'github-actions[bot]'
            git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
            git tag -a "v$version" -m "$version"
        fi
        push_tag "v$version"
    fi

    # A run killed mid-create can leave a draft, which nobody can see: that is not a release.
    if [[ "$(gh release view "v$version" --json isDraft --jq .isDraft 2>/dev/null)" == false ]]; then
        log "GitHub Release v$version already exists, skipping create"
    else
        local latest=()
        if newer_version_tagged "$version"; then
            latest=(--latest=false)
        fi
        gh release create "v$version" \
            --title "v$version" \
            ${latest[@]+"${latest[@]}"} \
            --notes-file .release-metadata/release-notes.md
    fi
}

do_check_branch() {
    local branch="${RELEASE_BRANCH:-}" pattern='^release/([0-9]+\.[0-9]+\.[0-9]+)(-.*)?$'
    if [[ ! "$branch" =~ $pattern ]]; then
        echo "branch '$branch' is not release/X.Y.Z[-suffix]" >&2
        exit 1
    fi
    local expected="${BASH_REMATCH[1]}" failures=0 version notes
    log "checking $branch for a release of $expected"

    # Each check runs where its own exit cannot end the phase, so one failure
    # does not hide the others: a stale version file is the usual first of several.
    if ! version="$(extract_versions)"; then
        failures=$((failures + 1))
    elif [[ "$version" != "$expected" ]]; then
        echo "version files report $version, expected $expected" >&2
        failures=$((failures + 1))
    fi

    if ! (assert_package_json_matches "$expected"); then
        failures=$((failures + 1))
    fi

    notes="$(mktemp)"
    if ! (extract_changelog_section "$expected" "$notes"); then
        failures=$((failures + 1))
    fi
    rm -f "$notes"

    git fetch --tags --quiet origin 2>/dev/null || true
    if tag_exists "v$expected"; then
        echo "tag v$expected already exists, so the merge would release nothing" >&2
        failures=$((failures + 1))
    fi

    if ((failures > 0)); then
        exit 1
    fi
    log "$branch is ready to release $expected"
}

do_publish_npm() {
    if [[ "${DRY_RUN:-}" == "1" ]]; then
        log "DRY_RUN=1, skipping pnpm publish"
        return 0
    fi
    log "publishing to npm"
    pnpm publish --no-git-checks --access public
}

case "$phase" in
    prepare)
        do_prepare
        ;;
    finalize)
        do_finalize
        ;;
    check-branch)
        do_check_branch
        ;;
    all)
        do_prepare
        if [[ -f .release-metadata/RELEASE_VERSION ]]; then
            if [[ "$released" == true ]]; then
                do_publish_npm
            fi
            do_finalize
        fi
        ;;
    *)
        echo "unknown phase: $phase (expected prepare|finalize|all|check-branch)" >&2
        exit 2
        ;;
esac
