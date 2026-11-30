/**
 * Which container in the Pod holds the app's works, found through the user's private type index, so that it's never
 * a container that something else uses, and so other apps the user lets in can find the works by their kind.
 *
 * The [type index](https://solid.github.io/type-indexes/) lists where each kind of data is: a registration says
 * instances of a class (`solid:forClass`) are in a container (`solid:instanceContainer`). The private one, linked from
 * the profile's preferences file, is readable only by the user and the apps they log in to, so it tells no one else
 * what the user keeps.
 *
 * A registration is how a container is claimed. So:
 *
 * 1. If the index registers a container in this Pod for the app's kind of work, that's where works go, whatever it's
 *    called. Apps that make the same kind of work share it, as the type index intends.
 * 2. Otherwise, the app's container name is tried, then the name with `-2`, `-3` and so on. A container that doesn't
 *    exist yet is free. One that exists is taken over only if it already holds works of this kind (each work's
 *    `meta.ttl` says it conforms to the work shape), as one saved before registrations were made would. One that's
 *    empty, or holds anything else, belongs to something else, and is left alone.
 * 3. The chosen container is registered before anything is written in it, so if the save stops part way, the next one
 *    finds the registration rather than a container that looks like someone else's.
 *
 * Every read asks the Pod afresh, since each one decides what's written. If the type index can't be found or made, as
 * when the profile can't be changed, the same choice is made without registering it, and saving goes on.
 */

import {
    getContainedResourceUrlAll, getSolidDataset, getThing, getThingAll, getUrl, getUrlAll, type SolidDataset
} from '@inrupt/solid-client';
import {DCTERMS, RDF, WORK_SHAPE} from '@viboko/solid-accord-vocabulary';

import {AccordError, isNetworkFailure} from './errors';
import {freshFetch} from './fresh-fetch';

const SOLID = 'http://www.w3.org/ns/solid/terms#';
const SPACE = 'http://www.w3.org/ns/pim/space#';

/** The terms of the type index and the preferences file, as full IRIs. */
export const TYPE_INDEX_TERMS = {
    preferencesFile: `${SPACE}preferencesFile`,
    ConfigurationFile: `${SPACE}ConfigurationFile`,
    privateTypeIndex: `${SOLID}privateTypeIndex`,
    TypeIndex: `${SOLID}TypeIndex`,
    UnlistedDocument: `${SOLID}UnlistedDocument`,
    TypeRegistration: `${SOLID}TypeRegistration`,
    forClass: `${SOLID}forClass`,
    instanceContainer: `${SOLID}instanceContainer`
} as const;

/** How many numbered names to try, `<name>-2` to `<name>-9`, before a name with a random part. */
const NUMBERED_NAMES = 9;

/**
 * How many of a container's works to look at, to tell whether it holds works of this kind. Each is a request, so this
 * keeps a container holding many things from making the search slow.
 */
const WORKS_TO_CHECK = 5;

type Fetch = typeof globalThis.fetch;

/** What `findWorksContainer` needs to know. */
export interface WorksContainerQuery {
    /** The user's WebID, whose profile leads to the type index. */
    webId: string;

    /** The root of the user's Pod, where the container goes. */
    podUrl: string;

    /** The name the app would like for its container, such as `solid-blocks`. */
    containerName: string;

    /** The class of the app's works, which their `meta.ttl` gives as their `rdf:type`, and the registration is for. */
    workClass: string;

    /** The session's `fetch`, logged in to the Pod. */
    fetch: Fetch;

    /** Where a type index that can't be used is logged. */
    logger: Pick<Console, 'error'>;
}

/** Why the type index couldn't be used: something the server refused, rather than a network failure. */
class TypeIndexUnavailable extends Error {}

/**
 * Throws if the server rejected the session's token, so the save logs in again, as for a write the Pod refuses: the
 * session has lapsed, which says nothing about the type index.
 */
const checkSession = (url: string, status: number | undefined) => {
    if (status === 401) {
        throw new AccordError('pod-write-refused', `The Pod refused ${url}, as the session has lapsed (HTTP 401).`, {url, status});
    }
};

/** The answer to a read, and the dataset if there's one. */
const read = async (url: string, fetch: Fetch): Promise<SolidDataset | null> => {
    try {
        return await getSolidDataset(url, {fetch: freshFetch(fetch)});
    } catch (error) {
        const status = (error as {statusCode?: number}).statusCode;
        if (status === 404) return null;
        if (isNetworkFailure(error)) throw error;
        checkSession(url, status);
        throw new TypeIndexUnavailable(`${url} could not be read.`, {cause: error});
    }
};

/** A request that should succeed. A network failure is thrown as it is; any refusal as `TypeIndexUnavailable`. */
const send = async (url: string, init: RequestInit, fetch: Fetch): Promise<Response> => {
    const response = await fetch(url, init);
    checkSession(url, response.status);
    if (!response.ok) throw new TypeIndexUnavailable(`${init.method} ${url} was refused (HTTP ${response.status}).`);
    return response;
};

/** Adds triples, in N-Triples, to the document at `url`, creating it if it isn't there. */
const insert = (url: string, triples: string, fetch: Fetch) =>
    send(url, {method: 'PATCH', headers: {'content-type': 'application/sparql-update'}, body: `INSERT DATA {\n${triples}\n}`}, fetch);

/**
 * Writes a new document at the first of `urls` that's free, never replacing one that's there.
 * @returns the URL it was written at
 */
const createDocument = async (urls: string[], turtle: (url: string) => string, fetch: Fetch): Promise<string> => {
    for (const url of urls) {
        const response = await fetch(url, {
            method: 'PUT',
            headers: {'content-type': 'text/turtle', 'if-none-match': '*'},
            body: turtle(url)
        });
        if (response.ok) return url;
        checkSession(url, response.status);
        if (response.status !== 412) throw new TypeIndexUnavailable(`PUT ${url} was refused (HTTP ${response.status}).`);
    }
    throw new TypeIndexUnavailable(`None of ${urls.join(', ')} was free.`);
};

/** The document a WebID is in: its profile. */
const documentOf = (url: string) => url.split('#')[0];

/**
 * The URL of the user's private type index, which it makes if there isn't one, with a preferences file to link it from
 * if there isn't one of those either.
 */
export const findPrivateTypeIndex = async (webId: string, podUrl: string, fetch: Fetch): Promise<string> => {
    const profileDocument = documentOf(webId);
    const profile = await read(profileDocument, fetch);
    const me = profile && getThing(profile, webId);
    if (!me) throw new TypeIndexUnavailable(`The profile at ${webId} could not be read.`);
    // The index is linked from the preferences file, though some put the link in the profile
    let preferences = getUrl(me, TYPE_INDEX_TERMS.preferencesFile);
    const fromPreferences = async (url: string) => {
        const document = await read(url, fetch);
        const thing = document && getThing(document, webId);
        return thing && getUrl(thing, TYPE_INDEX_TERMS.privateTypeIndex);
    };
    const found = getUrl(me, TYPE_INDEX_TERMS.privateTypeIndex) ?? (preferences ? await fromPreferences(preferences) : null);
    if (found) return found;

    const unique = () => crypto.randomUUID().slice(0, 8);
    const settings = (name: string) => new URL(`settings/${name}`, podUrl).href;
    const index = await createDocument(
        [settings('privateTypeIndex.ttl'), settings(`privateTypeIndex-${unique()}.ttl`)],
        () => `<> a <${TYPE_INDEX_TERMS.TypeIndex}>, <${TYPE_INDEX_TERMS.UnlistedDocument}>.\n`,
        fetch
    );
    const link = `<${webId}> <${TYPE_INDEX_TERMS.privateTypeIndex}> <${index}>.`;
    if (preferences) {
        await insert(preferences, link, fetch);
    } else {
        preferences = await createDocument(
            [settings('prefs.ttl'), settings(`prefs-${unique()}.ttl`)],
            () => `<> a <${TYPE_INDEX_TERMS.ConfigurationFile}>.\n${link}\n`,
            fetch
        );
        await insert(profileDocument, `<${webId}> <${TYPE_INDEX_TERMS.preferencesFile}> <${preferences}>.`, fetch);
    }
    return index;
};

/**
 * The container in this Pod that the index registers for `workClass`, or null if there's none. If there are several,
 * as when two devices registered at once, it's the first by URL, so every device picks the same one.
 */
const registeredContainer = async (index: string, workClass: string, podUrl: string, fetch: Fetch): Promise<string | null> => {
    const document = await read(index, fetch);
    if (!document) return null;
    const containers = getThingAll(document)
        .filter(thing => getUrlAll(thing, TYPE_INDEX_TERMS.forClass).includes(workClass))
        .flatMap(thing => getUrlAll(thing, TYPE_INDEX_TERMS.instanceContainer))
        .filter(url => url.startsWith(podUrl) && url.endsWith('/'))
        .sort();
    return containers[0] ?? null;
};

/**
 * Whether the container at `url` already holds works of `workClass`: works this app, or one like it, saved.
 *
 * It's true as soon as one work is found whose `meta.ttl` conforms to the work shape and gives `workClass` as its
 * `rdf:type`. Anything else in the container doesn't count against it: works of another class, or files and containers
 * that aren't works. Only contained containers can be works, and only the first few the server lists are looked at
 * (`WORKS_TO_CHECK`), so a work further down the listing isn't seen, and the container is left alone.
 *
 * The limit is there because each work looked at is another request, for its `meta.ttl`, and a container that isn't
 * the app's could hold any number of things: without it, finding the container could take as long as reading them all.
 */
const holdsWorksOf = async (url: string, workClass: string, fetch: Fetch): Promise<boolean> => {
    const listing = await read(url, fetch);
    if (!listing) return false;
    const works = getContainedResourceUrlAll(listing as Parameters<typeof getContainedResourceUrlAll>[0])
        .filter(child => child.endsWith('/'))
        .slice(0, WORKS_TO_CHECK);
    for (const work of works) {
        const meta = await read(new URL('meta.ttl', work).href, fetch);
        const described = meta && getThing(meta, work);
        if (described && getUrlAll(described, DCTERMS.conformsTo).includes(WORK_SHAPE) &&
            getUrlAll(described, RDF.type).includes(workClass)) return true;
    }
    return false;
};

/** Whether the container at `url` is free to use: there's nothing there, or it holds works of this kind. */
const isFree = async (url: string, workClass: string, fetch: Fetch): Promise<boolean> => {
    const response = await fetch(url, {method: 'HEAD', cache: 'no-cache'});
    if (response.status === 404) return true;
    checkSession(url, response.status);
    if (!response.ok) throw new TypeIndexUnavailable(`HEAD ${url} was refused (HTTP ${response.status}).`);
    return holdsWorksOf(url, workClass, fetch);
};

/**
 * The URL of the container the app's works go in, ending in `/`, registered in the user's private type index: see this
 * module's description.
 * @throws a `TypeError` if the Pod can't be reached at all, which a save reports as `network-failed`, or an
 *   {@link AccordError} `pod-write-refused`: with HTTP status 401 if the session has lapsed, or with none if every name
 *   it tried belongs to something else, or the Pod wouldn't say.
 */
export const findWorksContainer = async (
    {webId, podUrl, containerName, workClass, fetch, logger}: WorksContainerQuery
): Promise<string> => {
    let index: string | null = null;
    try {
        index = await findPrivateTypeIndex(webId, podUrl, fetch);
        const registered = await registeredContainer(index, workClass, podUrl, fetch);
        if (registered) return registered;
    } catch (error) {
        if (!(error instanceof TypeIndexUnavailable)) throw error;
        logger.error(`The type index of ${webId} can't be used, so the works' container isn't registered`, error);
        index = null;
    }

    const names = [containerName, ...Array.from({length: NUMBERED_NAMES - 1}, (_, n) => `${containerName}-${n + 2}`),
        `${containerName}-${crypto.randomUUID().slice(0, 8)}`];
    for (const name of names) {
        const url = new URL(`${name}/`, podUrl).href;
        let free: boolean;
        try {
            free = await isFree(url, workClass, fetch);
        } catch (error) {
            if (!(error instanceof TypeIndexUnavailable)) throw error;
            continue;
        }
        if (!free) continue;
        if (!index) return url;
        try {
            // Another device may have registered one while this one looked
            const registered = await registeredContainer(index, workClass, podUrl, fetch);
            if (registered) return registered;
            const registration = `${index}#works-${crypto.randomUUID()}`;
            await insert(index, [
                `<${registration}> <${RDF.type}> <${TYPE_INDEX_TERMS.TypeRegistration}>.`,
                `<${registration}> <${TYPE_INDEX_TERMS.forClass}> <${workClass}>.`,
                `<${registration}> <${TYPE_INDEX_TERMS.instanceContainer}> <${url}>.`
            ].join('\n'), fetch);
        } catch (error) {
            if (!(error instanceof TypeIndexUnavailable)) throw error;
            logger.error(`The works' container ${url} couldn't be registered in ${index}`, error);
        }
        return url;
    }
    // The last name has a random part, so this is only when the server wouldn't say whether any of them is free. Never
    // the preferred name regardless, which may be something else's.
    const preferred = new URL(`${containerName}/`, podUrl).href;
    throw new AccordError('pod-write-refused', `No container for the works could be found beside ${preferred}.`, {url: preferred});
};
