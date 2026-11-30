# Contributing to Solid Accord

Thank you for wanting to help. Solid Accord lets an app save a child's work to their own Solid Pod, with sharing
decided by the child and their guardian together. It's at an early stage, and its interface can still change.

To report a security problem, please don't open an issue: see [SECURITY.md](SECURITY.md).

## Making a change

1. **Open an issue first** for anything bigger than a small fix, so we can agree on the approach before you spend time
   on it.
2. **Fork the repository** and branch off an up-to-date `main`.
3. **Make your change.** [README.md](README.md#developing) says how to install, test, type-check, build and lint. Keep
   the interface's documentation in each package's README in step with the code, in the same pull request.
4. **Run `just test`, `just typecheck` and `just lint`**, and check they pass.
5. **Write commit messages as plain sentences**, such as "Let the Save button show when it's disconnected", not
   Conventional Commits.
6. **Open a pull request** against `main`, saying why the change is needed as well as what it does.

## The Contributor Licence Agreement

Before your first pull request here can be merged, a bot asks you to sign the [Contributor Licence
Agreement](https://satchel.viboko.dev/cla/v1/), by posting a comment. You only do this once in this repository.

You keep the copyright in what you contribute. The agreement gives the maintainer permission to offer it under other
licences as well as this repository's own, MIT for the code and CC BY 4.0 for the vocabulary's Turtle files, which
keeps dual licensing possible.
