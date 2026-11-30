#!/usr/bin/env python3
"""Turns lcov coverage into a summary, and two summaries into a PR comment.

- `--summarize <lcov>...` reduces lcov files to summary JSON: each file's
  covered and uncovered line numbers. Paths in the lcov are taken relative to
  the current directory, which should be the root of the repository, and files
  outside it are left out.
- `--summary <summary.json>` prints a per-file table, for local use.
- `--compare` prints the Markdown PR comment for the PR's summary, against the
  base commit's if there is one.

Nothing here knows about any one test runner or repository: anything that can
write lcov can use it. Standard library only, so it runs on a stock CI runner.
"""

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

# pr-comment.sh finds the comment to update by this, so a PR only ever has one.
MARKER = "<!-- coverage-report -->"


def parse_lcov(lcov_path, root, files):
    """Adds lcov_path's lines to files: {relative path: {line number: hit count}}."""
    current = None
    for line in Path(lcov_path).read_text(encoding="utf-8").splitlines():
        if line.startswith("SF:"):
            try:
                path = (root / line[3:]).resolve().relative_to(root).as_posix()
                current = files.setdefault(path, {})
            except ValueError:
                current = None  # outside the repository, e.g. a dependency
        elif line.startswith("DA:") and current is not None:
            number, count = line[3:].split(",")[:2]
            number = int(number)
            # A line can appear more than once; it's covered if any of them ran.
            current[number] = max(current.get(number, 0), int(count))
        elif line == "end_of_record":
            current = None


def summarize(lcov_paths):
    root = Path.cwd().resolve()
    files = {}
    for lcov_path in lcov_paths:
        parse_lcov(lcov_path, root, files)
    return {
        path: {
            "covered": sorted(n for n, c in hits.items() if c > 0),
            "uncovered": sorted(n for n, c in hits.items() if c == 0),
        }
        for path, hits in sorted(files.items())
        if hits
    }


def counts(entry):
    """Returns (covered, total) for one file's entry, or (0, 0) if absent."""
    if entry is None:
        return 0, 0
    covered = len(entry["covered"])
    return covered, covered + len(entry["uncovered"])


def totals(summary):
    covered = total = 0
    for entry in summary.values():
        c, t = counts(entry)
        covered += c
        total += t
    return covered, total


def percent(covered, total):
    return 100 * covered / total if total else None


def format_percent(covered, total):
    value = percent(covered, total)
    return "–" if value is None else f"{value:.1f}%"


def render_summary(summary):
    rows = [(path, counts(entry)) for path, entry in summary.items()]
    width = max([len("Overall"), *(len(path) for path, _ in rows)])
    out = [f"{path.ljust(width)}  {format_percent(*c):>6}" for path, c in rows]
    out.append("-" * (width + 8))
    covered, total = totals(summary)
    overall = format_percent(covered, total)
    out.append(f"{'Overall'.ljust(width)}  {overall:>6} ({covered}/{total} lines)")
    return "\n".join(out) + "\n"


def changed_lines(base_ref, head_ref):
    """Returns {path: set of line numbers} added or changed between the refs."""
    diff = subprocess.run(
        ["git", "diff", "-U0", "--no-color", "--no-ext-diff", base_ref, head_ref],
        check=True,
        capture_output=True,
        text=True,
    ).stdout
    changed = {}
    path = None
    for line in diff.splitlines():
        if line.startswith("+++ "):
            path = line[6:] if line.startswith("+++ b/") else None
        elif line.startswith("@@") and path is not None:
            match = re.match(r"@@ -\S+ \+(\d+)(?:,(\d+))? @@", line)
            start, length = int(match.group(1)), int(match.group(2) or 1)
            changed.setdefault(path, set()).update(range(start, start + length))
    return changed


def line_ranges(numbers):
    """[3, 4, 5, 9] -> [(3, 5), (9, 9)]."""
    ranges = []
    for n in sorted(numbers):
        if ranges and n == ranges[-1][1] + 1:
            ranges[-1] = (ranges[-1][0], n)
        else:
            ranges.append((n, n))
    return ranges


def file_link(path, blob_url, start=None, end=None):
    text = f"<code>{path}</code>"
    if start is not None:
        text = f"{start}" if start == end else f"{start}–{end}"
    if not blob_url:
        return text
    anchor = ""
    if start is not None:
        anchor = f"#L{start}" if start == end else f"#L{start}-L{end}"
    return f'<a href="{blob_url.rstrip("/")}/{path}{anchor}">{text}</a>'


def change_cell(base, pr):
    """Formats base → PR for one (covered, total) pair, marking a drop 🔴 and a rise 🟢."""
    base_pct, pr_pct = percent(*base), percent(*pr)
    if pr_pct is None:
        return "removed" if base_pct is not None else "–"
    if base_pct is None:
        return f"{format_percent(*pr)} (new)"
    # Compare exactly (cross-multiplied), not the rounded percentages, so even
    # a drop too small to show at one decimal place is flagged.
    drop = pr[0] * base[1] < base[0] * pr[1]
    rise = pr[0] * base[1] > base[0] * pr[1]
    delta = pr_pct - base_pct
    if drop:
        shown = f"{delta:.1f}" if delta <= -0.05 else "-<0.1"
        return f"🔴 {format_percent(*pr)} ({shown})"
    if rise:
        shown = f"+{delta:.1f}" if delta >= 0.05 else "+<0.1"
        return f"🟢 {format_percent(*pr)} ({shown})"
    return format_percent(*pr)


def render_comparison(base, pr, changed, title, blob_url, run_url):
    """Renders the comment. base is None if there's nothing to compare against."""
    out = [MARKER, f"## {title}", ""]

    pr_totals = totals(pr)
    base_totals = totals(base) if base is not None else None
    if base is None:
        out.append(
            f"**Overall line coverage: {format_percent(*pr_totals)}.** There's no coverage "
            "from the base commit to compare against, so this is just where things stand."
        )
    elif pr_totals[0] * base_totals[1] < base_totals[0] * pr_totals[1]:
        out.append(
            f"**🔴 Overall line coverage dropped: {format_percent(*base_totals)} → "
            f"{format_percent(*pr_totals)}.**"
        )
    elif pr_totals[0] * base_totals[1] > base_totals[0] * pr_totals[1]:
        out.append(
            f"**🟢 Overall line coverage rose: {format_percent(*base_totals)} → "
            f"{format_percent(*pr_totals)}.**"
        )
    else:
        out.append(f"**Overall line coverage is unchanged: {format_percent(*pr_totals)}.**")
    out.append("")

    uncovered = {}
    if base is not None:
        # Lines the PR adds or changes that the tests can reach at all (blank
        # lines, comments and so on aren't instrumented, so don't count).
        new_covered = 0
        for path, numbers in sorted(changed.items()):
            entry = pr.get(path)
            if entry is None:
                continue
            new_covered += len(numbers & set(entry["covered"]))
            missed = numbers & set(entry["uncovered"])
            if missed:
                uncovered[path] = missed
        new_total = new_covered + sum(len(m) for m in uncovered.values())
        if new_total:
            out.append(
                f"Lines this PR adds or changes: **{new_covered} of {new_total} covered** "
                f"({format_percent(new_covered, new_total)})."
            )
        else:
            out.append("This PR doesn't add or change any measured lines.")
        out.append("")

    if uncovered:
        out.append("<details><summary>Changed lines no test covers</summary>")
        out.append("")
        for path, missed in uncovered.items():
            ranges = ", ".join(file_link(path, blob_url, a, b) for a, b in line_ranges(missed))
            out.append(f"- {file_link(path, None)}: {ranges}")
        out.append("")
        out.append("</details>")
        out.append("")

    paths = sorted(set(pr) | set(base or {}))

    def row(path):
        pr_counts = counts(pr.get(path))
        if base is None:
            return f"| {file_link(path, blob_url)} | {format_percent(*pr_counts)} |"
        base_counts = counts(base.get(path))
        return (
            f"| {file_link(path, blob_url)} | {format_percent(*base_counts)} "
            f"| {change_cell(base_counts, pr_counts)} |"
        )

    if base is None:
        header = ["| File | Coverage |", "|---|---:|"]
        overall = f"| **Overall** | **{format_percent(*pr_totals)}** |"
    else:
        header = ["| File | Base | This PR |", "|---|---:|---:|"]
        overall = (
            f"| **Overall** | **{format_percent(*base_totals)}** "
            f"| **{change_cell(base_totals, pr_totals)}** |"
        )

    moved = []
    if base is not None:
        moved = [p for p in paths if counts(base.get(p)) != counts(pr.get(p))]
    if moved:
        out.append("Files whose coverage changed:")
        out.append("")
        out.extend(header)
        out.extend(row(p) for p in moved)
        out.append("")
    # With no comparison, the table is the whole report, so it starts open.
    out.append(f"<details{' open' if base is None else ''}><summary>All files</summary>")
    out.append("")
    out.extend(header)
    out.extend(row(p) for p in paths)
    out.append(overall)
    out.append("")
    out.append("</details>")
    out.append("")

    key = "🔴/🟢 mark any drop or rise from the base commit. " if base is not None else ""
    out.append(
        f"Line coverage, for information only: it never fails a PR. {key}"
        f'The HTML report is an artifact of the <a href="{run_url}">workflow run</a>.'
    )
    return "\n".join(out) + "\n"


def load_summary(path):
    if path is None or not Path(path).is_file():
        return None
    return json.loads(Path(path).read_text(encoding="utf-8"))


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument(
        "--summarize",
        metavar="LCOV",
        nargs="+",
        type=Path,
        help="Reduce lcov files to summary JSON (run from the root of the repository).",
    )
    mode.add_argument("--summary", metavar="SUMMARY", type=Path, help="Print a per-file table.")
    mode.add_argument("--compare", action="store_true", help="Print the PR comment.")
    parser.add_argument("--base", type=Path, help="The base commit's summary, if any (--compare).")
    parser.add_argument("--pr", type=Path, help="The PR's summary (--compare).")
    parser.add_argument("--base-ref", help="Git ref of the base commit (--compare).")
    parser.add_argument("--head-ref", default="HEAD", help="Git ref of the PR (--compare).")
    parser.add_argument("--title", default="Test coverage", help="The heading (--compare).")
    parser.add_argument("--blob-url", help="URL that the PR's files are viewable under.")
    parser.add_argument("--run-url", default="", help="URL of the workflow run.")
    args = parser.parse_args()

    if args.summarize:
        json.dump(summarize(args.summarize), sys.stdout, indent=1)
        sys.stdout.write("\n")
    elif args.summary:
        sys.stdout.write(render_summary(load_summary(args.summary)))
    else:
        pr = load_summary(args.pr)
        if pr is None:
            sys.exit(f"No PR coverage summary at {args.pr}")
        base = load_summary(args.base)
        changed = changed_lines(args.base_ref, args.head_ref) if base and args.base_ref else {}
        report = render_comparison(base, pr, changed, args.title, args.blob_url, args.run_url)
        sys.stdout.write(report)


if __name__ == "__main__":
    main()
