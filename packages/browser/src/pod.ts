/**
 * Reading a WebID's profile, and writing a work to the Pod it lists.
 */

import {getPodUrlAll, getSolidDataset, getThing, getUrl, overwriteFile, type SolidDataset} from '@inrupt/solid-client';

import {SCHEMA} from '@viboko/solid-accord-vocabulary';

import {describeWork} from './describe-work';
import {AccordError, profileFailure, writeFailure} from './errors';
import {freshFetch} from './fresh-fetch';
import {findWorksContainer} from './type-index';
import type {WorkKind} from './work-kind';

/**
 * The profile property that names the user's identity provider, `solid:oidcIssuer`, as a full IRI, which is how the
 * profile is read. The provider is where the user logs in.
 */
const SOLID_OIDC_ISSUER = 'http://www.w3.org/ns/solid/terms#oidcIssuer';

/**
 * @returns the Solid OIDC issuer that the profile at `webId` names, where its owner logs in.
 * @throws {@link AccordError} `profile-unreadable`, `network-failed` or `no-oidc-issuer`.
 */
export const resolveOidcIssuer = async (webId: string): Promise<string> => {
    let profile: SolidDataset;
    try {
        profile = await getSolidDataset(webId, {fetch: freshFetch(globalThis.fetch)});
    } catch (error) {
        throw profileFailure(webId, error);
    }
    const profileThing = getThing(profile, webId);
    const issuer = profileThing && getUrl(profileThing, SOLID_OIDC_ISSUER);
    if (!issuer) {
        throw new AccordError(
            'no-oidc-issuer',
            `The profile at ${webId} does not name a Solid OIDC issuer (solid:oidcIssuer).`,
            {webId}
        );
    }
    return issuer;
};

/** Where in the Pod an app's works go, and what their content files are. */
export interface WorkLayout {
    /**
     * The name the app would like for the container, at the root of the Pod, that its works are saved in. The
     * container is the one the user's type index registers for the app's kind of work, if there is one.
     */
    containerName: string;

    /** The name of each work's content file, such as `content.txt`. */
    contentFile: string;

    /** The media type the content file is written with. */
    contentType: string;

    /** What kind of work the app makes, if it says. */
    workKind?: WorkKind;
}

/** A work as it's written to the Pod. */
export interface WorkToWrite {
    /** The ID that names the work's container. */
    id: string;

    /** The work's title, which goes in `meta.ttl`. */
    title: string;

    /** The work's contents, written as its content file. */
    data: Blob;

    /** When it was last changed, as an ISO 8601 date and time. */
    modified: string;
}

/**
 * Writes the work to the Pod of `webId`, in a container of its own named by its ID, inside the app's works container:
 * the content first, then `meta.ttl`, so a work counts as saved only once both are there. Writing a file creates the
 * containers it's in.
 * @param fetch - the session's `fetch`, which is logged in to the Pod
 * @param containers - the works container found for each Pod, kept by the caller so it's looked for only once
 * @throws {@link AccordError} `profile-unreadable`, `no-pod-storage`, `pod-write-refused` or `network-failed`.
 */
export const writeWork = async (
    webId: string,
    fetch: typeof globalThis.fetch,
    {containerName, contentFile, contentType, workKind}: WorkLayout,
    {id, title, data, modified}: WorkToWrite,
    {containers, logger}: {containers: Map<string, string>, logger: Pick<Console, 'error'>}
): Promise<void> => {
    const writeFile = async (url: string, file: Blob, fileType: string) => {
        try {
            await overwriteFile(url, file, {contentType: fileType, fetch});
        } catch (error) {
            throw writeFailure(url, error);
        }
    };

    let podUrl: string | undefined;
    try {
        [podUrl] = await getPodUrlAll(webId, {fetch: freshFetch(fetch)});
    } catch (error) {
        throw profileFailure(webId, error);
    }
    if (!podUrl) {
        throw new AccordError(
            'no-pod-storage',
            `No Pod storage (pim:storage) is listed in the profile at ${webId}.`,
            {webId}
        );
    }

    let worksContainer = containers.get(podUrl);
    if (!worksContainer) {
        try {
            worksContainer = await findWorksContainer({
                webId, podUrl, containerName, workClass: workKind?.type ?? SCHEMA.CreativeWork, fetch, logger
            });
        } catch (error) {
            throw error instanceof AccordError ? error : writeFailure(podUrl, error);
        }
        containers.set(podUrl, worksContainer);
    }
    const workUrl = new URL(`${id}/`, worksContainer).href;
    await writeFile(new URL(contentFile, workUrl).href, data, contentType);
    const description = await describeWork({workUrl, title, modified, contentFile, workKind});
    await writeFile(new URL('meta.ttl', workUrl).href, new Blob([description]), 'text/turtle');
};
