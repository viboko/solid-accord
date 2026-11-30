# Solid Accord

Solid Accord itself, with nothing about any one tool in it. It's always "Solid Accord" in full where anyone outside the
code sees it: in docs, package names and descriptions, and messages. In the code, the API is named after what things
are, not after the brand: `createClient` returns a `Client`, which works with or without a Pod. The exception is
`AccordError`, named after the library so that a log says where an error came from. [README.md](README.md) says what's
here and how to build, test and lint it (`just install`, `just test`, `just typecheck`, `just build`, `just lint`).
Commit messages are plain sentences, not Conventional Commits.

## Who Solid Accord is for

`@viboko/solid-accord-browser`, with `@viboko/solid-accord-core` beside it, is a library for the publishers of other
apps that want to save a child's work to their Solid Pod. solid-blocks, the block-based coding editor, is the first of
them, but not the only audience: it's MIT licensed so that any app can use it. Today it's their wrapper around Solid:
finding the provider, logging in, keeping the work safe across the redirect, renewing a session, where the work lives
in the Pod, and the Client ID Document. Later, the dashboard and the agent in this repo will handle sharing,
permissions and consent for those apps' users, so that no app has to build them.

The browser package is the client a web app uses, and does all the work with the Pod. Core holds what runs outside the
browser, which for now is only the Client ID Document and its Vite plugin. The Pod code moves into core once something
outside the browser needs it, such as the agent. Until then, keep it internal to the browser package, not exported, so
that moving it, with the browser package re-exporting the same types, is no breaking change for apps.

The Audience topic in the project's notes is the record of this.

## Designing Solid Accord's interface

A change that works for solid-blocks isn't finished until it reads well to a publisher who has never seen Scratch.

- **Name things after facts about the user's work**, not after page mechanics or what one app needs. `onWorkStashed`
  says what happened to the work. A name like `beforeLeaving` would describe only the page, and leave every app to work
  out whether the work was safe.
- **Don't leave an app an undo to remember.** If a callback can be followed by a failure that the app has to reverse,
  it's called in the wrong place. Move it, or change the order inside Solid Accord, so it's only called once nothing
  else can fail.
- **Fix Solid Accord rather than hand apps a hook to work around it.** When an app needs a hook because of how Solid
  Accord behaves, first ask whether it should behave differently, and whether every other app would hit the same thing.
- **Keep Solid Accord free of any one tool.** It says "work", never "project" or "sprite", and nothing in it knows about
  Scratch.
- **Keep the interface documented.** `packages/browser/README.md` describes every option, method and result of the
  client, and `packages/core/README.md` core's own exports. Change it in the same PR as the code, and keep the doc
  comments in `src/` in step with it. Those comments are TSDoc, and become the API reference (`just docs`), so every
  export needs one; `just lint` checks their syntax.
