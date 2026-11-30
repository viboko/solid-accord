// checkWorkDescription reads its shapes from a file, which it can only do in Node.
// @vitest-environment node

import {getDatetime, getStringNoLocale, getThing, getUrl, getUrlAll, responseToSolidDataset} from '@inrupt/solid-client';

import {DCTERMS, RDF, SCHEMA, WORK_SHAPE} from '@viboko/solid-accord-vocabulary';
import {checkWorkDescription} from '@viboko/solid-accord-vocabulary/check';

import {describeWork, type WorkDescription} from '../src/describe-work';

const workUrl = 'https://pod.example/alice/solid-blocks/1b9d6bcd/';
const description: WorkDescription = {
    workUrl,
    title: 'Cat chases mouse',
    modified: '2026-11-12T10:05:00.000Z',
    contentFile: 'content.sb3',
    workKind: {
        type: 'https://schema.org/SoftwareSourceCode',
        properties: {'https://schema.org/programmingLanguage': 'http://www.wikidata.org/entity/Q275131'}
    }
};

/** Reads the Turtle back, as another app would from the Pod, and gives what it says about the work's container. */
const readBack = async (turtle: string) => {
    const response = new Response(turtle, {headers: {'Content-Type': 'text/turtle'}});
    Object.defineProperty(response, 'url', {value: `${workUrl}meta.ttl`});
    const work = getThing(await responseToSolidDataset(response), workUrl);
    if (!work) throw new Error(`meta.ttl says nothing about ${workUrl}`);
    return work;
};

describe('describeWork', () => {
    test("meets the shape it names, with or without the app's type", async () => {
        expect(await checkWorkDescription(await describeWork(description), workUrl)).toEqual({conforms: true, problems: []});
        expect(await checkWorkDescription(await describeWork({...description, workKind: undefined}), workUrl)).toEqual({
            conforms: true,
            problems: []
        });
    });

    test('gives the type, shape, title, content file and last change of the container it is in', async () => {
        const work = await readBack(await describeWork(description));

        expect(getUrlAll(work, RDF.type)).toEqual(['https://schema.org/SoftwareSourceCode']);
        expect(getUrlAll(work, 'https://schema.org/programmingLanguage')).toEqual(['http://www.wikidata.org/entity/Q275131']);
        expect(getUrl(work, DCTERMS.conformsTo)).toBe(WORK_SHAPE);
        expect(getStringNoLocale(work, SCHEMA.name)).toBe('Cat chases mouse');
        expect(getUrl(work, SCHEMA.encoding)).toBe(`${workUrl}content.sb3`);
        expect(getDatetime(work, SCHEMA.dateModified)).toEqual(new Date('2026-11-12T10:05:00.000Z'));
    });

    test("gives every value of the kind's properties, and meets the shape with them", async () => {
        const workKind = {
            properties: {
                'https://schema.org/additionalType': 'http://www.wikidata.org/entity/Q5185279',
                'https://schema.org/genre': ['http://www.wikidata.org/entity/Q37707', 'https://example.org/genre/nature']
            }
        };

        const turtle = await describeWork({...description, workKind});
        const work = await readBack(turtle);

        expect(getUrlAll(work, RDF.type)).toEqual([SCHEMA.CreativeWork]);
        expect(getUrlAll(work, 'https://schema.org/additionalType')).toEqual(['http://www.wikidata.org/entity/Q5185279']);
        expect(getUrlAll(work, 'https://schema.org/genre')).toEqual([
            'http://www.wikidata.org/entity/Q37707',
            'https://example.org/genre/nature'
        ]);
        expect(await checkWorkDescription(turtle, workUrl)).toEqual({conforms: true, problems: []});
    });

    test('says it is a creative work when the app gives no type', async () => {
        const work = await readBack(await describeWork({...description, workKind: undefined}));

        expect(getUrlAll(work, RDF.type)).toEqual([SCHEMA.CreativeWork]);
    });

    test('keeps a title with quotes, backslashes and line breaks as it is', async () => {
        const title = 'Say "hi"\\\nthen go';

        const work = await readBack(await describeWork({...description, title}));

        expect(getStringNoLocale(work, SCHEMA.name)).toBe(title);
    });
});
