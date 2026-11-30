/**
 * The `meta.ttl` beside each work's content in the Pod, which describes the work in RDF, so that other apps can find
 * and list it.
 */

import {buildThing, createSolidDataset, createThing, setThing, solidDatasetAsTurtle} from '@inrupt/solid-client';
import {DCTERMS, DCTERMS_NAMESPACE, RDF, SCHEMA, SCHEMA_NAMESPACE, WORK_SHAPE} from '@viboko/solid-accord-vocabulary';

import type {WorkKind} from './work-kind';

/** What `meta.ttl` says about a work. */
export interface WorkDescription {
    /** The URL of the work's container, which is what `meta.ttl` describes. */
    workUrl: string;

    /** The work's title. */
    title: string;

    /** When it was last changed, as an ISO 8601 date and time. */
    modified: string;

    /** The name of the file in the container that holds the work's content, such as `content.txt`. */
    contentFile: string;

    /** What kind of work it is, if the app says. Without a type, it's a `schema:CreativeWork`. */
    workKind?: WorkKind;
}

/**
 * @returns the Turtle of a work's `meta.ttl`, which describes the container it's in: its kind (the app's type, or
 *   `schema:CreativeWork`, and the kind's properties), that it meets the shape `WorkV1` (`dcterms:conformsTo`), which marks it as a work, its
 *   title (`schema:name`), which file holds its content (`schema:encoding`), and when it was last changed
 *   (`schema:dateModified`).
 */
export const describeWork = ({workUrl, title, modified, contentFile, workKind = {}}: WorkDescription): Promise<string> => {
    let work = buildThing(createThing({url: workUrl}))
        .addUrl(RDF.type, workKind.type ?? SCHEMA.CreativeWork)
        .addUrl(DCTERMS.conformsTo, WORK_SHAPE);
    for (const [property, values] of Object.entries(workKind.properties ?? {})) {
        for (const value of typeof values === 'string' ? [values] : values) work = work.addUrl(property, value);
    }
    const thing = work
        .addStringNoLocale(SCHEMA.name, title)
        .addUrl(SCHEMA.encoding, new URL(contentFile, workUrl).href)
        .addDatetime(SCHEMA.dateModified, new Date(modified))
        .build();
    return solidDatasetAsTurtle(setThing(createSolidDataset(), thing), {
        prefixes: {dcterms: DCTERMS_NAMESPACE, schema: SCHEMA_NAMESPACE, xsd: 'http://www.w3.org/2001/XMLSchema#'}
    });
};
