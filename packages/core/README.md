# @viboko/solid-accord-core

The parts of Solid Accord that run outside the browser. For now, that's an app's Solid-OIDC Client ID Document, and the
[Vite](https://vite.dev/) plugin that serves it from the dev server and writes it into the build. It has no browser
dependencies, so a `vite.config.ts`, a server or a build script can import it.

An app saves with [`@viboko/solid-accord-browser`](../browser/README.md), which uses this package for the client's
URLs, and installs this one alongside it for the plugin. What Solid Accord does with a Pod lives in the browser package
for now. It moves here, behind the same interface, once something outside the browser needs it, such as the agent.

MIT licensed.

## What it exports

There's no export from the package's root, only from these two paths.

| Import from | Export | What it is |
| - | - | - |
| `@viboko/solid-accord-core/vite` | `solidClientId` | The Vite plugin that serves the Client ID Document and writes it into the build |
| `@viboko/solid-accord-core/client-id` | `clientIdDocument(...)` | Builds the Client ID Document, for an app that serves it itself |
| | `clientUrls(...)` | The app's client ID and redirect URL on a given origin |
| | `CLIENT_ID_PATH` | Where the document is served: `/solid-client-id.jsonld` |
| | `CLIENT_ID_DOCUMENT_CONTENT_TYPE` | The content type to serve it with |
| | `ClientIdentity` | Type: what an app says about itself, its name and redirect path |
| | `ClientIdDocument` | Type: the document itself |

## The Client ID Document

An app built with [Vite](https://vite.dev/) gets its Client ID Document from the plugin in
`@viboko/solid-accord-core/vite`. The plugin uses only Vite's types, not its code, so installing this package doesn't
install Vite: an app that uses the plugin already has Vite, and one that doesn't never needs it.

```ts
// vite.config.ts
import {defineConfig} from 'vite';
import {solidClientId} from '@viboko/solid-accord-core/vite';
import {IDENTITY} from './src/identity';

export default defineConfig({
    plugins: [solidClientId(IDENTITY, {
        // The address the build is deployed at, which a staging build sets to its own.
        siteUrl: process.env.SITE_URL ?? 'https://solid-blocks.example'
    })]
});
```

The dev and preview servers build the document for each request, naming whatever host and port they were asked at,
since its `client_id` must be exactly the URL it's served from. `vite build` writes it into the build for `siteUrl`, and
without `siteUrl` it warns and writes none. `@viboko/solid-accord-browser`'s `createClient` takes the same identity,
and makes its URLs on whatever origin the page is served from, so the app and its document can't disagree.

A `ClientIdentity` has two fields:

| Field | |
| - | - |
| `clientName` | The app's name, as the provider shows it when asking the user to authorise it |
| `redirectPath` | Optional. The page the provider sends the user back to after logging in, relative to the app's origin, such as `/editor`. Defaults to `/` |

The document is always served at `/solid-client-id.jsonld` (`CLIENT_ID_PATH`), and its full URL is the app's client ID.
The provider ties the user's consent to that ID, so it isn't an option: an app that moved its document would be a new
app to the provider, and every user would be asked to authorise it again.

An app built without Vite serves the document itself at `CLIENT_ID_PATH`, built with `clientIdDocument` and
`clientUrls` from `@viboko/solid-accord-core/client-id`.

## Installing it

The package is published on [npm](https://www.npmjs.com/package/@viboko/solid-accord-core). A project installs it with:

```bash
npm install @viboko/solid-accord-core
```

## Developing

From the root of the repository, `just test`, `just typecheck` and `just build` run these for every package. In this
folder, `npm test`, `npm run typecheck` and `npm run build` run them for this one.
