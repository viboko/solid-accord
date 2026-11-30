/**
 * A Vite plugin that gives an app its Solid-OIDC Client ID Document: served by the dev and preview servers, built for
 * whatever host and port they run on, and written into the build for the address the app is deployed at.
 *
 * It imports nothing from Vite at runtime, and nothing that needs a browser, so a `vite.config.ts` can import it as
 * `@viboko/solid-accord-core/vite`.
 *
 * @packageDocumentation
 */

import type {Connect, Plugin} from 'vite';

import {CLIENT_ID_DOCUMENT_CONTENT_TYPE, CLIENT_ID_PATH, clientIdDocument, clientUrls, type ClientIdentity} from './client-id';

/** Where the app is deployed, which the plugin needs to know only to write the document into a build. */
export interface SolidClientIdOptions {
    /**
     * The address the app is deployed at, such as `https://solid-blocks.example`, which the document in the build names.
     * Without it, the build has no document, and logging in won't work wherever it's deployed.
     */
    siteUrl?: string;
}

/**
 * Gives the app its Client ID Document. The dev and preview servers build it for each request, because its
 * `client_id` must be exactly the URL it's served from, whatever host and port they run on. `vite build` writes it
 * for `siteUrl`.
 * @param identity - how the app identifies itself to a Solid provider: the same object `createClient` is given
 * @param options - the address the app is deployed at
 */
export const solidClientId = (identity: ClientIdentity, {siteUrl}: SolidClientIdOptions = {}): Plugin => {
    const documentFor = (origin: string): string => {
        const {clientId, redirectUrl} = clientUrls(identity, origin);
        return JSON.stringify(clientIdDocument({clientId, clientName: identity.clientName, redirectUris: [redirectUrl]}), null, 4);
    };

    const serveDocument = (https: boolean): Connect.NextHandleFunction => (req, res, next) => {
        if (req.url !== CLIENT_ID_PATH) {
            next();
            return;
        }
        res.setHeader('Content-Type', CLIENT_ID_DOCUMENT_CONTENT_TYPE);
        res.end(documentFor(`${https ? 'https' : 'http'}://${req.headers.host}`));
    };

    return {
        name: 'solid-accord:client-id',
        configureServer (server) {
            server.middlewares.use(serveDocument(Boolean(server.config.server.https)));
        },
        configurePreviewServer (server) {
            server.middlewares.use(serveDocument(Boolean(server.config.preview.https)));
        },
        generateBundle () {
            if (!siteUrl) {
                this.warn('No siteUrl, so the build has no Client ID Document, and logging in won\'t work where it\'s deployed');
                return;
            }
            this.emitFile({type: 'asset', fileName: CLIENT_ID_PATH.replace(/^\//, ''), source: `${documentFor(siteUrl)}\n`});
        }
    };
};
