/**
 * Checking a work's `meta.ttl` against the shape it says it meets, in Node: for an app's tests, or a tool that reads
 * works from a Pod.
 */

import {readFile} from 'node:fs/promises';

import {DataFactory, Parser, Store} from 'n3';
import SHACLValidator from 'rdf-validate-shacl';

import {DCTERMS, WORK_SHAPE, WORK_SHAPES_DOCUMENT} from './index';

/** What checking a work's description found. */
export interface WorkDescriptionCheck {
    /** Whether the description meets the shape it names, and names one this package knows. */
    conforms: boolean;

    /** What's wrong with it, one sentence for each problem, empty when it conforms. */
    problems: string[];
}

const {namedNode, quad} = DataFactory;

const SH_MESSAGE = 'http://www.w3.org/ns/shacl#message';

const parse = (turtle: string, baseIRI: string): Store => new Store(new Parser({baseIRI}).parse(turtle));

let shapes: Promise<Store> | undefined;

/** @returns the shapes, read once from `work-shapes.ttl` beside this module. */
const loadShapes = (): Promise<Store> => {
    shapes ??= readFile(new URL('./work-shapes.ttl', import.meta.url), 'utf8').then((turtle) =>
        parse(turtle, WORK_SHAPES_DOCUMENT)
    );
    return shapes;
};

/** The shapes a description can name, which this package can check it against. */
const KNOWN_SHAPES = [WORK_SHAPE];

/**
 * Checks a work's description, the Turtle of its `meta.ttl`, against the shape it names with `dcterms:conformsTo`.
 * @param turtle - the Turtle of the work's `meta.ttl`
 * @param workUrl - the URL of the work's container, which is what the description describes
 * @returns whether it conforms, and what's wrong with it if not
 */
export const checkWorkDescription = async (turtle: string, workUrl: string): Promise<WorkDescriptionCheck> => {
    const data = parse(turtle, new URL('meta.ttl', workUrl).href);
    const named = data.getObjects(namedNode(workUrl), namedNode(DCTERMS.conformsTo), null).map((shape) => shape.value);
    const shapesToCheck = named.filter((shape) => KNOWN_SHAPES.includes(shape));
    if (shapesToCheck.length === 0) {
        return {
            conforms: false,
            problems: [`The description doesn't say that ${workUrl} meets a work shape (dcterms:conformsTo).`]
        };
    }

    const problems: string[] = [];
    for (const shape of shapesToCheck) {
        // The shapes have no targets: the description says which one to check it against, so point that one at it.
        const shapesForWork = new Store([...(await loadShapes())]);
        shapesForWork.addQuad(quad(namedNode(shape), namedNode('http://www.w3.org/ns/shacl#targetNode'), namedNode(workUrl)));
        const report = await new SHACLValidator(shapesForWork).validate(data);
        for (const result of report.results) {
            // The shape's own message, where it has one: the validator gives its own words for some constraints.
            const own = result.sourceShape ? shapesForWork.getObjects(result.sourceShape, namedNode(SH_MESSAGE), null) : [];
            const message =
                (own.length > 0 ? own : result.message).map((term) => term.value).join(' ') || 'It does not meet the shape.';
            problems.push(`${result.focusNode?.value}: ${message}`);
        }
    }

    // A value can break more than one constraint of a property, such as its count and its datatype, which share a message.
    const unique = [...new Set(problems)];
    return {conforms: unique.length === 0, problems: unique};
};
