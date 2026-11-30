import {checkWorkKind} from '../src/work-kind';

const SCHEMA = 'https://schema.org/';
const WIKIDATA = 'http://www.wikidata.org/entity/';

describe('checkWorkKind', () => {
    test.each([
        ['a Scratch project', {type: `${SCHEMA}SoftwareSourceCode`, properties: {[`${SCHEMA}programmingLanguage`]: `${WIKIDATA}Q275131`}}],
        ['a haiku', {properties: {[`${SCHEMA}additionalType`]: `${WIKIDATA}Q5185279`, [`${SCHEMA}genre`]: `${WIKIDATA}Q37707`}}],
        ['a property with several values', {properties: {[`${SCHEMA}genre`]: [`${WIKIDATA}Q37707`, 'https://example.org/nature']}}],
        ['nothing at all', {}]
    ])('accepts %s', (_, kind) => {
        expect(() => checkWorkKind(kind)).not.toThrow();
    });

    test.each([
        ['a type that is not a URL', {type: 'Poem'}, 'The work kind\'s type, "Poem", isn\'t the absolute URL of an RDF class.'],
        ['a property that is not a URL', {properties: {genre: `${WIKIDATA}Q37707`}}, 'The work kind\'s property "genre" isn\'t an absolute URL.'],
        [
            'a value that is text',
            {properties: {[`${SCHEMA}artMedium`]: 'charcoal'}},
            `The work kind's ${SCHEMA}artMedium is "charcoal", which isn't the absolute URL of a concept.`
        ],
        [
            'one text value among URLs',
            {properties: {[`${SCHEMA}genre`]: [`${WIKIDATA}Q37707`, 'nature']}},
            `The work kind's ${SCHEMA}genre is "nature", which isn't the absolute URL of a concept.`
        ]
    ])('refuses %s', (_, kind, message) => {
        expect(() => checkWorkKind(kind)).toThrow(new TypeError(message));
    });

    test.each([
        'http://www.w3.org/1999/02/22-rdf-syntax-ns#type',
        'http://purl.org/dc/terms/conformsTo',
        `${SCHEMA}name`,
        `${SCHEMA}encoding`,
        `${SCHEMA}dateModified`
    ])('refuses %s, which Solid Accord writes itself', (property) => {
        expect(() => checkWorkKind({properties: {[property]: 'https://example.org/x'}})).toThrow(
            new TypeError(`The work kind can't give ${property}: Solid Accord writes it itself.`)
        );
    });
});
