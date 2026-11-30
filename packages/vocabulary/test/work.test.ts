import {readFile} from 'node:fs/promises';

import {DataFactory, Parser, Store} from 'n3';

import {checkWorkDescription} from '../src/check';
import {RDF, WORK_SHAPE, WORK_SHAPES_DOCUMENT} from '../src/index';

const workUrl = 'https://pod.example/alice/solid-blocks/1b9d6bcd/';

/** A Scratch project's description that meets the shape, with `extra` added inside the work's own statements. */
const description = (extra = '', {conformsTo = `<${WORK_SHAPE}>`, title = '"Cat chases mouse"'} = {}) => `
@prefix dcterms: <http://purl.org/dc/terms/> .
@prefix schema: <https://schema.org/> .
@prefix wd: <http://www.wikidata.org/entity/> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .

<${workUrl}> a schema:SoftwareSourceCode ;
    dcterms:conformsTo ${conformsTo} ;
    schema:name ${title} ;
    schema:encoding <${workUrl}content.sb3> ;
    schema:dateModified "2026-11-12T10:05:00.000Z"^^xsd:dateTime ${extra} .
`;

describe('the shapes', () => {
    test('define the shape the package gives an IRI for', async () => {
        const turtle = await readFile(new URL('../src/work-shapes.ttl', import.meta.url), 'utf8');
        const shapes = new Store(new Parser({baseIRI: WORK_SHAPES_DOCUMENT}).parse(turtle));
        const {namedNode} = DataFactory;

        expect(shapes.getObjects(namedNode(WORK_SHAPE), namedNode(RDF.type), null).map((type) => type.value)).toEqual([
            'http://www.w3.org/ns/shacl#NodeShape'
        ]);
    });
});

describe('checkWorkDescription', () => {
    test('accepts a description that says everything a work must', async () => {
        expect(await checkWorkDescription(description(), workUrl)).toEqual({conforms: true, problems: []});
    });

    test("accepts the app's own kind of work and data beside it, because the shape is open", async () => {
        const kind = '; schema:programmingLanguage wd:Q275131 ; <https://solid-blocks.example/ns#sprites> 2';

        expect(await checkWorkDescription(description(kind), workUrl)).toEqual({conforms: true, problems: []});
    });

    test('says when the description names no work shape', async () => {
        const check = await checkWorkDescription(description('', {conformsTo: '<https://example.org/some-other-profile>'}), workUrl);

        expect(check).toEqual({
            conforms: false,
            problems: [`The description doesn't say that ${workUrl} meets a work shape (dcterms:conformsTo).`]
        });
    });

    test('says when the description names a format this package does not know', async () => {
        const v2 = '<https://solid-accord.viboko.dev/ns/shapes/work/v2.ttl#WorkV2>';

        expect((await checkWorkDescription(description('', {conformsTo: v2}), workUrl)).conforms).toBe(false);
    });

    test('accepts a title in a language', async () => {
        const check = await checkWorkDescription(description('', {title: '"古池や"@ja'}), workUrl);

        expect(check).toEqual({conforms: true, problems: []});
    });

    test('accepts more than one content file', async () => {
        const extra = `; schema:encoding <${workUrl}scan-2.png>`;

        expect(await checkWorkDescription(description(extra), workUrl)).toEqual({conforms: true, problems: []});
    });

    test.each([
        ['a second title', '; schema:name "Another"', 'A work has one title, a string, in any language or none.'],
        ['a second title in a language', '; schema:name "Un vieil étang"@fr', 'A work has one title, a string, in any language or none.'],
        ['a title that is a number', '; schema:name 17', 'A work has one title, a string, in any language or none.'],
        ['a content file given as text', '; schema:encoding "content.sb3"', 'A work names at least one content file, each by its IRI.'],
        ['a last change that is only a date', '; schema:dateModified "2026-11-12"^^xsd:date', 'A work has one last change, an xsd:dateTime.']
    ])('says what is wrong with %s', async (_, extra, message) => {
        const check = await checkWorkDescription(description(extra), workUrl);

        expect(check.conforms).toBe(false);
        expect(check.problems).toEqual([`${workUrl}: ${message}`]);
    });
});
