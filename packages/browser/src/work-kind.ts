/**
 * What kind of work an app makes, which Solid Accord writes into each work's `meta.ttl` so that other apps can find works of
 * that kind.
 */

import {DCTERMS, RDF, SCHEMA} from '@viboko/solid-accord-vocabulary';

/**
 * What kind of work an app makes, in RDF: a class, and properties that point at shared concepts, such as Wikidata's.
 * A Scratch project is a `schema:SoftwareSourceCode` whose `schema:programmingLanguage` is Wikidata's Scratch. A haiku
 * is a `schema:CreativeWork` whose `schema:additionalType` is Wikidata's poem and whose `schema:genre` is Wikidata's
 * haiku.
 */
export interface WorkKind {
    /** The URL of the RDF class a work is, written as its `rdf:type`. Defaults to `schema:CreativeWork`. */
    type?: string;

    /**
     * More about its kind: each property's URL, with the URL of a concept, or several. The values are URLs, never
     * text, so that other apps can match them. The properties Solid Accord writes itself can't be given here: `rdf:type`,
     * `dcterms:conformsTo`, `schema:name`, `schema:encoding` and `schema:dateModified`.
     */
    properties?: Record<string, string | readonly string[]>;
}

/** The properties Solid Accord writes itself, which a kind can't give. */
const OWN_PROPERTIES: ReadonlySet<string> = new Set([
    RDF.type,
    DCTERMS.conformsTo,
    SCHEMA.name,
    SCHEMA.encoding,
    SCHEMA.dateModified
]);

const isAbsoluteUrl = (value: string): boolean => {
    try {
        new URL(value);
        return true;
    } catch {
        return false;
    }
};

/**
 * Checks a kind as the app gives it, so a mistake in the app's code shows as the page loads, not in a Pod.
 * @throws TypeError if its type, a property or a value isn't an absolute URL, or it gives a property Solid Accord writes itself.
 */
export const checkWorkKind = ({type, properties = {}}: WorkKind): void => {
    if (type !== undefined && !isAbsoluteUrl(type)) {
        throw new TypeError(`The work kind's type, "${type}", isn't the absolute URL of an RDF class.`);
    }
    for (const [property, values] of Object.entries(properties)) {
        if (!isAbsoluteUrl(property)) {
            throw new TypeError(`The work kind's property "${property}" isn't an absolute URL.`);
        }
        if (OWN_PROPERTIES.has(property)) {
            throw new TypeError(`The work kind can't give ${property}: Solid Accord writes it itself.`);
        }
        for (const value of typeof values === 'string' ? [values] : values) {
            if (!isAbsoluteUrl(value)) {
                throw new TypeError(`The work kind's ${property} is "${value}", which isn't the absolute URL of a concept.`);
            }
        }
    }
};
