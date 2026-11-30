# @viboko/solid-accord-vocabulary

The shape a work's description in a Solid Pod meets, for Solid Accord, and a check against it. The browser client
writes every work's `meta.ttl` to meet it, so that any app, and later the dashboard, can find and list works that a
different app made. Later, this package also holds the `accord` vocabulary for consent.

## What's in it

| File | What it is |
| - | - |
| [`src/work-shapes.ttl`](src/work-shapes.ttl) | The SHACL shape `WorkV1`: what format 1 of a work's `meta.ttl` must say |
| [`src/index.ts`](src/index.ts) | The shape's IRI, `WORK_SHAPE`, and the schema.org, Dublin Core and RDF terms a description uses |
| [`src/check.ts`](src/check.ts) | `checkWorkDescription`, which checks a `meta.ttl` against the shape it names, in Node |

## A work's description

A Scratch project from solid-blocks:

```turtle
@prefix dcterms: <http://purl.org/dc/terms/> .
@prefix schema: <https://schema.org/> .
@prefix wd: <http://www.wikidata.org/entity/> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .

<https://alice.example/solid-blocks/1b9d6bcd-…/> a schema:SoftwareSourceCode ;
    dcterms:conformsTo <https://solid-accord.viboko.dev/ns/shapes/work/v1.ttl#WorkV1> ;
    schema:programmingLanguage wd:Q275131 ; # Scratch
    schema:name "Cat chases mouse" ;
    schema:encoding <https://alice.example/solid-blocks/1b9d6bcd-…/content.sb3> ;
    schema:dateModified "2026-11-12T10:05:00.000Z"^^xsd:dateTime .
```

- **`dcterms:conformsTo` marks it as a work.** It names the shape the description meets, so anything that lists works
  looks for it, and a reader knows which shape to check against. The format's version is in the shape's address.
- **The title, content file and last change** are schema.org's `name`, `encoding` and `dateModified`. A work has
  exactly one title, a string in any language or none, at least one content file, and exactly one last change.
- **Each app says what kind of work it saves**, with schema.org's types and properties and shared concepts such as
  Wikidata's. Solid Accord keeps no list of kinds of work, and the shape checks none of this. For example:
  - A Scratch project could be a `schema:SoftwareSourceCode` whose `schema:programmingLanguage` is
    [Scratch](https://www.wikidata.org/wiki/Q275131).
  - A poem could be a `schema:CreativeWork` with `schema:additionalType` [poem](https://www.wikidata.org/wiki/Q5185279),
    and a haiku could add the `schema:genre` [haiku](https://www.wikidata.org/wiki/Q37707).
  - A charcoal sketch could be a `schema:VisualArtwork` with the `schema:artform`
    [drawing](https://www.wikidata.org/wiki/Q93184) and the `schema:artMedium` "charcoal".

## Using it

The browser client writes the description, with the kind of work the app gives it as `workKind`: a class, or
`schema:CreativeWork` without one, and properties such as `schema:programmingLanguage`. It bundles the
terms it needs, so an app doesn't need this package to save work.

To check a work's `meta.ttl`, in an app's tests or a tool that reads a Pod:

```ts
import {checkWorkDescription} from '@viboko/solid-accord-vocabulary/check';

const {conforms, problems} = await checkWorkDescription(turtle, workUrl);
```

It checks the description against the shape it names, and says if it names none this package knows. It reads the
shapes from a file, so it runs in Node, not the browser.

## Design

- **A description says which shape to check it against.** A SHACL shape can name what it applies to, such as every
  `schema:CreativeWork`, and a checker then applies it to everything that matches. These shapes don't. Instead, a
  description names its shape with `dcterms:conformsTo`, and is checked against that one, as
  [Solid Memo](https://github.com/solid-memo/website/blob/main/docs/shapes.md) does. So a work saved in format 1 and
  one saved in a later format 2 can both be checked, each against its own shape.
- **The shapes are open.** They never use `sh:closed`, so an app can add its own data to a work, such as its kind or
  the sprites in a Scratch project, without making it invalid.
- **The address is for now.** The shape is at `https://solid-accord.viboko.dev/ns/shapes/work/v1.ttl#WorkV1`. Before
  v1 it may change, and work saved with it may not keep working: a lasting address is chosen for v1. Everything under
  `/ns/` is an identifier, kept apart from the docs on the same site (`/typedoc/`, `/solid-save-button/` and the viewer
  at `/vocabulary/`), so the docs can be rearranged without moving a term. The site doesn't serve the file yet, which an
  identifier doesn't need.
- **The version is in the address.** `v1.ttl` changes to `v2.ttl` only for a change that isn't compatible. The `.ttl`
  is there because GitHub Pages serves a file only at its own name, so the Turtle and the viewer can't share an
  address.

## Installing it

The package is published on [npm](https://www.npmjs.com/package/@viboko/solid-accord-vocabulary). A project that
checks descriptions in its tests installs it as a development dependency:

```bash
npm install --save-dev @viboko/solid-accord-vocabulary
```

An app that only saves work doesn't need it: the browser client bundles the terms it writes.

## Licence

The Turtle files are under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The TypeScript is MIT.
