/*
 * Builds the docs site, solid-accord.viboko.dev, into one folder that GitHub Pages serves as it is:
 *
 *   /                    the home page, from site/index.html
 *   /typedoc/            the API reference, built by TypeDoc from the packages' doc comments
 *   /vocabulary/         the vocabulary viewer, a page for people, made here from the Turtle
 *   /ns/                 the vocabularies and shapes themselves, as Turtle, each at the address its @base gives
 *   /solid-save-button/  a preview of @viboko/solid-save-button, from site/solid-save-button/ and the package's build
 *
 * Each part can come from a different checkout of the repo, so that it matches a release of its own package:
 *
 *   node build-site.js --out <folder> [--core <checkout>] [--vocabulary <checkout>] [--save-button <checkout>]
 *
 * Each checkout defaults to this one. The core checkout needs `npm ci`, `npm run build` and `npm ci --prefix docs`
 * first, for TypeDoc, and the save button's needs `npm run build --workspace=packages/save-button`, for its bundle.
 * The vocabulary's needs nothing: its Turtle is read as it is.
 */

import {execFileSync} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';

import {Resvg} from '@resvg/resvg-js';
import {Parser, Store} from 'n3';

/** The site's own address. Everything under it in a Turtle file's @base is served from the same path here. */
const SITE = 'https://solid-accord.viboko.dev/';

const here = dirname(fileURLToPath(import.meta.url));
const thisCheckout = resolve(here, '..');

const {values} = parseArgs({
    options: {
        out: {type: 'string', default: join(here, 'out')},
        core: {type: 'string', default: thisCheckout},
        vocabulary: {type: 'string', default: thisCheckout},
        'save-button': {type: 'string', default: thisCheckout}
    }
});
const out = resolve(values.out);

/** Fails the build with a sentence saying what's missing, rather than a stack trace. */
const fail = (message) => {
    console.error(`build-site: ${message}`);
    process.exit(1);
};


/*
 * The icons, for browser tabs and phones' home screens, drawn from the Solid Accord icon each build.
 */

/** The site's paper colour, behind the icon where a platform wants it opaque. */
const ICON_PAPER = '#fbfaf7';

/**
 * Writes the PNG icons beside the SVG one: a tab's icon, iOS's home screen icon, and Android's, plain and maskable.
 * They're drawn by resvg, which knows SVG's masks, from the icon with its CSS custom properties replaced by their
 * defaults, since only a browser reads those.
 */
function writeIcons (svg, out) {
    const plain = svg.replace(/var\(--[\w-]+,\s*([^)]+)\)/g, '$1');
    const root = /<svg\b[^>]*>/.exec(plain)[0];
    const viewBox = /viewBox="([^"]+)"/.exec(root)[1];
    const content = plain.slice(plain.indexOf(root) + root.length, plain.lastIndexOf('</svg>'));

    /** The icon `across` pixels wide, in the middle of a square `size` pixels wide, on `background` if one is given. */
    const draw = (size, across, background) => {
        const offset = (size - across) / 2;
        const ground = background ? `<rect width="${size}" height="${size}" fill="${background}"/>` : '';
        return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
            `${ground}<svg x="${offset}" y="${offset}" width="${across}" height="${across}" viewBox="${viewBox}">` +
            `${content}</svg></svg>`;
    };
    const icons = {
        // A tab's icon: the rings alone, on nothing.
        'favicon-32x32.png': draw(32, 32),
        // iOS fills anything see-through with black, so its icon is the rings on paper, with a margin.
        'apple-touch-icon.png': draw(180, 136, ICON_PAPER),
        // Android's: the rings on paper, and a maskable one that keeps them inside the circle any launcher's mask leaves.
        'icon-192.png': draw(192, 144, ICON_PAPER),
        'icon-512.png': draw(512, 384, ICON_PAPER),
        'icon-maskable-512.png': draw(512, 300, ICON_PAPER)
    };
    for (const [name, source] of Object.entries(icons)) {
        writeFileSync(join(out, name), new Resvg(source).render().asPng());
    }
}

/*
 * The vocabulary viewer.
 */

const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const RDFS = 'http://www.w3.org/2000/01/rdf-schema#';
const OWL = 'http://www.w3.org/2002/07/owl#';
const SH = 'http://www.w3.org/ns/shacl#';

/** The kinds of term, other than shapes, that the viewer lists, for vocabularies such as `accord` to come. */
const TERM_TYPES = {
    [`${RDFS}Class`]: 'Class',
    [`${OWL}Class`]: 'Class',
    [`${RDF}Property`]: 'Property',
    [`${OWL}ObjectProperty`]: 'Property',
    [`${OWL}DatatypeProperty`]: 'Property'
};

/**
 * Reads what the viewer shows from a Turtle document: the comment at its top, its shapes with their properties, and
 * any classes and properties it defines.
 */
function describeDocument (turtle, base, path) {
    const prefixes = {};
    const store = new Store(new Parser({baseIRI: base}).parse(turtle, null, (prefix, iri) => {
        prefixes[prefix] = typeof iri === 'string' ? iri : iri.value;
    }));
    const one = (subject, predicate) => store.getObjects(subject, `${predicate}`, null)[0];
    const label = (subject) => (one(subject, `${SH}name`) ?? one(subject, `${RDFS}label`))?.value;
    const comment = (subject) => one(subject, `${RDFS}comment`)?.value;

    // The comment at the top of the file, up to its first line that isn't one, in paragraphs at its blank lines.
    const header = [];
    for (const line of turtle.split('\n')) {
        if (!line.startsWith('#')) break;
        header.push(line.replace(/^# ?/, ''));
    }
    const intro = header.join('\n').split(/\n\s*\n/).map((paragraph) => paragraph.replace(/\s+/g, ' ').trim()).filter(Boolean);

    const shapes = store.getSubjects(`${RDF}type`, `${SH}NodeShape`, null).map((shape) => ({
        iri: shape.value,
        name: label(shape) ?? shape.value,
        comment: comment(shape),
        nodeKind: one(shape, `${SH}nodeKind`)?.value,
        closed: one(shape, `${SH}closed`)?.value === 'true',
        message: one(shape, `${SH}message`)?.value,
        properties: store.getObjects(shape, `${SH}property`, null).map((property) => ({
            path: one(property, `${SH}path`)?.value,
            minCount: one(property, `${SH}minCount`)?.value,
            maxCount: one(property, `${SH}maxCount`)?.value,
            datatypes: datatypesOf(store, property),
            uniqueLang: one(property, `${SH}uniqueLang`)?.value === 'true',
            nodeKind: one(property, `${SH}nodeKind`)?.value,
            hasValue: one(property, `${SH}hasValue`)?.value,
            message: one(property, `${SH}message`)?.value
        }))
    }));

    const terms = Object.entries(TERM_TYPES).flatMap(([type, kind]) =>
        store.getSubjects(`${RDF}type`, type, null).map((term) => ({
            iri: term.value, kind, name: label(term) ?? term.value, comment: comment(term)
        }))
    );

    return {base, path, turtle, prefixes, intro, shapes, terms};
}

/** A property's datatypes: its sh:datatype, or each one in an sh:or of shapes that only give one. */
function datatypesOf (store, property) {
    const own = store.getObjects(property, `${SH}datatype`, null).map((datatype) => datatype.value);
    const list = store.getObjects(property, `${SH}or`, null)[0];
    if (!list) return own;
    const alternatives = [];
    for (let node = list; node.value !== `${RDF}nil`; node = store.getObjects(node, `${RDF}rest`, null)[0]) {
        alternatives.push(store.getObjects(node, `${RDF}first`, null)[0]);
    }
    return [...own, ...alternatives.flatMap((shape) => store.getObjects(shape, `${SH}datatype`, null).map((d) => d.value))];
}

/** Escapes text for HTML. */
const h = (text) => String(text).replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);

/** The anchor on the viewer's page for a term in one of the documents: its fragment. */
const anchor = (iri) => iri.split('#')[1];

/** A link to an IRI, written short: a term of this document by its name, anything else by its prefix where it has one. */
function iriLink (iri, document) {
    if (iri.startsWith(`${document.base}#`)) return `<a href="#${h(anchor(iri))}"><code>${h(anchor(iri))}</code></a>`;
    const prefixed = Object.entries(document.prefixes).find(([, namespace]) => iri.startsWith(namespace));
    const text = prefixed ? `${prefixed[0]}:${iri.slice(prefixed[1].length)}` : iri;
    return `<a href="${h(iri)}"><code>${h(text)}</code></a>`;
}

/** How many values a property takes, from its sh:minCount and sh:maxCount, and at least one if it has to have a value. */
function count ({minCount, maxCount, hasValue}) {
    const min = minCount ?? (hasValue ? '1' : '0');
    if (min === maxCount) return `exactly ${min}`;
    if (maxCount === undefined) return min === '0' ? 'any number' : `at least ${min}`;
    return min === '0' ? `at most ${maxCount}` : `${min} to ${maxCount}`;
}

/** What a property's values must be. */
function valuesOf (property, document) {
    if (property.hasValue) return `must be ${iriLink(property.hasValue, document)}`;
    const kinds = [];
    if (property.datatypes.length > 0) {
        kinds.push(`a literal of type ${property.datatypes.map((datatype) => iriLink(datatype, document)).join(' or ')}`);
    }
    if (property.nodeKind) kinds.push(nodeKind(property.nodeKind));
    if (property.uniqueLang) kinds.push('at most one in each language');
    return kinds.join(', ') || 'anything';
}

/** A node kind in words. */
const nodeKind = (iri) => ({
    [`${SH}IRI`]: 'an IRI',
    [`${SH}BlankNode`]: 'a blank node',
    [`${SH}Literal`]: 'a literal',
    [`${SH}BlankNodeOrIRI`]: 'a blank node or an IRI',
    [`${SH}IRIOrLiteral`]: 'an IRI or a literal',
    [`${SH}BlankNodeOrLiteral`]: 'a blank node or a literal'
})[iri] ?? iri;

function documentSection (document) {
    const turtleHref = `../${document.path}`;
    const shapes = document.shapes.map((shape) => `
        <section class="term" id="${h(anchor(shape.iri) ?? shape.name)}">
          <h3>${h(shape.name)} <span class="kind">SHACL node shape</span></h3>
          <p class="iri"><code>${h(shape.iri)}</code></p>
          ${shape.comment ? `<p>${h(shape.comment)}</p>` : ''}
          <p class="facts">${[
              shape.nodeKind ? `Describes ${nodeKind(shape.nodeKind)}.` : '',
              shape.message ? `Rule: ${h(shape.message)}` : '',
              shape.closed ? 'Closed: nothing else may be said about it.' : 'Open: an app may add data of its own.'
          ].filter(Boolean).join(' ')}</p>
          <div class="table-scroll">
            <table>
              <thead><tr><th>Property</th><th>How many</th><th>Value</th><th>Rule</th></tr></thead>
              <tbody>${shape.properties.map((property) => `
                <tr>
                  <td>${property.path ? iriLink(property.path, document) : '—'}</td>
                  <td>${h(count(property))}</td>
                  <td>${valuesOf(property, document)}</td>
                  <td>${property.message ? h(property.message) : ''}</td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </section>`).join('');
    const terms = document.terms.length === 0 ? '' : `
        <div class="table-scroll">
          <table>
            <thead><tr><th>Term</th><th>Kind</th><th>What it means</th></tr></thead>
            <tbody>${document.terms.map((term) => `
              <tr id="${h(anchor(term.iri) ?? '')}">
                <td><code>${h(term.name)}</code></td><td>${h(term.kind)}</td><td>${h(term.comment ?? '')}</td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>`;
    return `
      <section class="document">
        <h2><a href="${h(turtleHref)}"><code>${h(document.base)}</code></a></h2>
        ${document.intro.map((paragraph) => `<p>${h(paragraph)}</p>`).join('\n        ')}
        <p><a class="button" href="${h(turtleHref)}">Open the Turtle</a></p>
        ${shapes}
        ${terms}
        <details>
          <summary>The Turtle</summary>
          <pre><code>${h(document.turtle)}</code></pre>
        </details>
      </section>`;
}

function vocabularyPage (documents) {
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Vocabulary · Solid Accord</title>
  <meta name="description" content="The shapes and vocabularies Solid Accord uses to describe a child's work in their Solid Pod.">
  <link rel="icon" href="../solid-accord-icon.svg" type="image/svg+xml">
  <link rel="icon" href="../favicon-32x32.png" type="image/png" sizes="32x32">
  <link rel="apple-touch-icon" href="../apple-touch-icon.png">
  <link rel="manifest" href="../site.webmanifest">
  <meta name="apple-mobile-web-app-title" content="Solid Accord">
  <meta name="theme-color" content="#fbfaf7">
  <link rel="stylesheet" href="../site.css">
</head>
<body>
  <header class="site-header">
    <a class="brand" href="../"><img src="../solid-accord-icon.svg" alt="" width="28" height="28"> Solid Accord</a>
  </header>
  <main>
    <h1>Vocabulary</h1>
    <p class="lede">
      The shapes a work's description in a Solid Pod meets, so that any app can find and list works another app made.
      Each document below is also served as Turtle, at its own address, under <a href="../ns/"><code>/ns/</code></a>.
    </p>
    <p class="note">
      These addresses are for now. Before version 1 they may change, and work saved with them may not keep working.
    </p>
    ${documents.map(documentSection).join('\n')}
  </main>
</body>
</html>
`;
}

/** The page at /ns/: what's under it, since the addresses there are names, and the viewer explains them. */
function namespacePage (documents) {
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Namespaces · Solid Accord</title>
  <link rel="icon" href="../solid-accord-icon.svg" type="image/svg+xml">
  <link rel="icon" href="../favicon-32x32.png" type="image/png" sizes="32x32">
  <link rel="apple-touch-icon" href="../apple-touch-icon.png">
  <link rel="manifest" href="../site.webmanifest">
  <meta name="apple-mobile-web-app-title" content="Solid Accord">
  <meta name="theme-color" content="#fbfaf7">
  <link rel="stylesheet" href="../site.css">
</head>
<body>
  <header class="site-header">
    <a class="brand" href="../"><img src="../solid-accord-icon.svg" alt="" width="28" height="28"> Solid Accord</a>
  </header>
  <main>
    <h1>Namespaces</h1>
    <p class="lede">
      Everything under <code>/ns/</code> is an identifier, served as Turtle. The
      <a href="../vocabulary/">vocabulary viewer</a> explains each one.
    </p>
    <ul>${documents.map((document) => `
      <li><a href="../${h(document.path)}"><code>${h(document.base)}</code></a></li>`).join('')}
    </ul>
  </main>
</body>
</html>
`;
}

/** Builds the site: called last, once everything above is defined. */
function build () {
    rmSync(out, {recursive: true, force: true});
    mkdirSync(out, {recursive: true});

    // The home page, the shared stylesheet, the save button's preview page, and the icon.
    cpSync(join(here, 'site'), out, {recursive: true});
    cpSync(join(thisCheckout, 'assets', 'solid-accord-icon.svg'), join(out, 'solid-accord-icon.svg'));
    writeIcons(readFileSync(join(thisCheckout, 'assets', 'solid-accord-icon.svg'), 'utf8'), out);

    // The API reference, by the core checkout's own TypeDoc and typedoc.json, so it's built as that release was.
    {
        const docs = join(resolve(values.core), 'docs');
        const typedoc = join(docs, 'node_modules', '.bin', 'typedoc');
        if (!existsSync(typedoc)) fail(`TypeDoc isn't installed in ${docs}. Run \`npm ci --prefix docs\` in that checkout.`);
        execFileSync(typedoc, ['--out', join(out, 'typedoc')], {cwd: docs, stdio: 'inherit'});
    }

    // The save button's bundle and stylesheet, beside the preview page that loads them.
    {
        const dist = join(resolve(values['save-button']), 'packages', 'save-button', 'dist');
        for (const file of ['index.js', 'style.css']) {
            if (!existsSync(join(dist, file))) fail(`${dist} has no ${file}. Build the save button first.`);
        }
        cpSync(join(dist, 'index.js'), join(out, 'solid-save-button', 'solid-save-button.js'));
        cpSync(join(dist, 'style.css'), join(out, 'solid-save-button', 'style.css'));

        // The themes' fonts, the rounded theme's Fredoka and the playful theme's bubbly Bubblegum Sans, served from the
        // site itself rather than a font service, each with its licence.
        mkdirSync(join(out, 'solid-save-button', 'fonts'), {recursive: true});
        for (const [name, title] of [['fredoka', 'Fredoka'], ['bubblegum-sans', 'Bubblegum Sans']]) {
            const font = join(here, 'node_modules', '@fontsource', name);
            if (!existsSync(font)) fail(`${title} isn't installed in ${here}. Run \`npm ci --prefix docs\`.`);
            cpSync(join(font, 'files', `${name}-latin-400-normal.woff2`), join(out, 'solid-save-button', 'fonts', `${name}.woff2`));
            cpSync(join(font, 'LICENSE'), join(out, 'solid-save-button', 'fonts', `${name}-OFL.txt`));
        }
    }

    // The vocabularies and shapes, each copied to the address it declares, and the viewer made from them.
    {
        const src = join(resolve(values.vocabulary), 'packages', 'vocabulary', 'src');
        const documents = readdirSync(src).filter((name) => name.endsWith('.ttl')).sort().map((name) => {
            const turtle = readFileSync(join(src, name), 'utf8');
            const base = /^@base\s+<([^>]+)>/m.exec(turtle)?.[1];
            if (!base?.startsWith(`${SITE}ns/`)) fail(`${name} needs an @base under ${SITE}ns/, to say where it's served.`);
            const path = base.slice(SITE.length);
            mkdirSync(dirname(join(out, path)), {recursive: true});
            writeFileSync(join(out, path), turtle);
            return describeDocument(turtle, base, path);
        });
        mkdirSync(join(out, 'vocabulary'), {recursive: true});
        writeFileSync(join(out, 'vocabulary', 'index.html'), vocabularyPage(documents));
        writeFileSync(join(out, 'ns', 'index.html'), namespacePage(documents));
    }

    console.log(`build-site: built the docs site in ${out}`);
}

build();
