#!/usr/bin/env bash
# Usage: pr-comment.sh <pr-number> <body-file>
#
# Updates the PR's coverage comment in place if it has one, or posts a new one.
# Needs GH_TOKEN (pull-requests: write) and REPO (owner/name) in the environment.
set -euo pipefail

pr=$1
body=$2

marker="<!-- coverage-report -->"
if [ "$(head -n 1 "$body")" != "$marker" ]; then
    echo "The comment body doesn't start with the coverage report marker." >&2
    exit 1
fi

# Collected in full rather than piped into `head`, which could close the pipe
# early and fail the whole command under pipefail.
ids=$(gh api --paginate "repos/$REPO/issues/$pr/comments" --jq \
    ".[] | select(.user.login == \"github-actions[bot]\" and (.body | startswith(\"$marker\"))) | .id")
existing=${ids%%$'\n'*}

if [ -n "$existing" ]; then
    gh api -X PATCH "repos/$REPO/issues/comments/$existing" -F body=@"$body" > /dev/null
else
    gh api -X POST "repos/$REPO/issues/$pr/comments" -F body=@"$body" > /dev/null
fi
