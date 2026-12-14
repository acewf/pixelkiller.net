#!/bin/sh
# Arms the version-controlled git hooks in .githooks/ for this clone: `core.hooksPath = .githooks`, relative, so each
# worktree runs its own checkout's copy. Idempotent. `npm install` runs it through the `prepare` script; outside a git
# work tree (a container build, a tarball) it does nothing.
#
# Do not copy the hooks into .git/hooks/ instead: that copy is unversioned, and core.hooksPath makes git ignore it.
set -eu

git rev-parse --is-inside-work-tree >/dev/null 2>&1 || exit 0
[ "$(git config --local core.hooksPath 2>/dev/null || true)" = ".githooks" ] && exit 0
git config --local core.hooksPath .githooks
echo "git hooks: core.hooksPath set to .githooks (ESLint on commit and push)"
