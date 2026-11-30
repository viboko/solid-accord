/**
 * The shapes a work's description meets, and the standard terms it uses, as IRIs. The shapes themselves are
 * `work-shapes.ttl` in this package.
 */

/** The document that holds the shapes for format 1 of a work's description. It's for now: it may change before v1. */
export const WORK_SHAPES_DOCUMENT = 'https://solid-accord.viboko.dev/ns/shapes/work/v1.ttl';

/**
 * The shape that format 1 of a work's description meets. A description names it with `dcterms:conformsTo`, which is
 * also what marks a container as a work.
 */
export const WORK_SHAPE = `${WORK_SHAPES_DOCUMENT}#WorkV1`;

/** The schema.org namespace, whose terms give a work's kind, title, content file and last change. */
export const SCHEMA_NAMESPACE = 'https://schema.org/';

/** The schema.org terms a work's description uses, as IRIs. */
export const SCHEMA = {
    CreativeWork: `${SCHEMA_NAMESPACE}CreativeWork`,
    name: `${SCHEMA_NAMESPACE}name`,
    encoding: `${SCHEMA_NAMESPACE}encoding`,
    dateModified: `${SCHEMA_NAMESPACE}dateModified`
} as const;

/** The Dublin Core terms namespace. */
export const DCTERMS_NAMESPACE = 'http://purl.org/dc/terms/';

/** The Dublin Core terms a work's description uses, as IRIs. */
export const DCTERMS = {
    conformsTo: `${DCTERMS_NAMESPACE}conformsTo`
} as const;

/** The RDF terms a work's description uses, as IRIs. */
export const RDF = {
    type: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type'
} as const;
