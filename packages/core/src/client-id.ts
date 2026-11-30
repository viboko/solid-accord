/**
 * Builds Solid-OIDC Client ID Documents. A Solid provider reads this document, at the URL that is also the client's
 * ID, to learn which app is logging in and where it may redirect back to. An app identified this way never registers
 * itself with the provider, so there is no stored registration for the browser and the provider to disagree about.
 *
 * This module has no browser dependencies, so a dev server or build script can import it on its own, as
 * `@viboko/solid-accord-core/client-id`.
 *
 * @packageDocumentation
 */

/**
 * How an app identifies itself to a Solid provider. An app writes it once and gives the same object to `createClient`
 * and to the Vite plugin, which make full URLs from it: the client on the page's origin, and the plugin on the dev
 * server's, or the address the app is deployed at.
 */
export interface ClientIdentity {
    /** The app's name, as the provider shows it when asking the user to authorise it. */
    clientName: string;

    /**
     * Optional. The page the provider sends the user back to after logging in, relative to the app's origin, such as
     * `/editor`. Defaults to `/`.
     */
    redirectPath?: string;
}

/**
 * Where an app's Client ID Document is served, relative to its origin. Its full URL is the app's client ID, which the
 * provider ties the user's consent to, so it's the same for every app and never changes.
 */
export const CLIENT_ID_PATH = '/solid-client-id.jsonld';

/** The page the provider sends the user back to after logging in, when the app's identity doesn't name one. */
const DEFAULT_REDIRECT_PATH = '/';

/**
 * The full URLs an app identifies itself with on `origin`: its client ID, and the page the provider sends the user
 * back to. The client and the Vite plugin both use it, so the app logs in with the URLs its document names.
 * @param identity - how the app identifies itself
 * @param origin - the origin the app is served from, such as `https://solid-blocks.example`
 */
export const clientUrls = ({redirectPath = DEFAULT_REDIRECT_PATH}: ClientIdentity, origin: string): {
    /** The app's client ID: the URL its Client ID Document is served from. */
    clientId: string;

    /** The page the provider sends the user back to after logging in. */
    redirectUrl: string;
} => ({
    clientId: new URL(CLIENT_ID_PATH, origin).href,
    redirectUrl: new URL(redirectPath, origin).href
});

/** A Solid-OIDC Client ID Document, as `clientIdDocument` builds it, ready to serve as JSON-LD. */
export interface ClientIdDocument {
    '@context': string[];
    client_id: string;
    client_name: string;
    redirect_uris: string[];
    scope: string;
    grant_types: string[];
    response_types: string[];
    token_endpoint_auth_method: 'none';
}

/**
 * Builds the app's Client ID Document, for the app to serve at `clientId`.
 * @param options - what the document says about the app
 */
export const clientIdDocument = ({clientId, clientName, redirectUris}: {
    /** The URL the document is served from, which Solid-OIDC requires to be its `client_id`. */
    clientId: string;

    /** The app's name, as the provider shows it when asking the user to authorise it. */
    clientName: string;

    /** Every page that starts a login, since each one is where the provider sends the user back. */
    redirectUris: string[];
}): ClientIdDocument => ({
    '@context': ['https://www.w3.org/ns/solid/oidc-context.jsonld'],
    'client_id': clientId,
    'client_name': clientName,
    'redirect_uris': redirectUris,
    // `offline_access` and `refresh_token` let a session outlive its access token, so a later save needs no login.
    'scope': 'openid webid offline_access',
    'grant_types': ['authorization_code', 'refresh_token'],
    'response_types': ['code'],
    'token_endpoint_auth_method': 'none'
});

/** The media type a Client ID Document must be served with. */
export const CLIENT_ID_DOCUMENT_CONTENT_TYPE = 'application/ld+json';
