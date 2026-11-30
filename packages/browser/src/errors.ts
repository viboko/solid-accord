/**
 * Every failure Solid Accord reports is an `AccordError`, with a code an app can describe in its own words. This
 * module defines them, and turns what the libraries throw into them.
 */

import {FetchError} from '@inrupt/solid-client';

import type {FailedStatus} from './state';

/** The values that an app's description of each kind of failure may want to mention, by its code. */
export interface AccordErrorParamsByCode {
    /** The WebID isn't a web address (an `http` or `https` URL), so it has no profile to read. */
    'invalid-web-id': {webId: string};

    /** The WebID's profile couldn't be read. `status` is the HTTP status the server answered with, if it answered. */
    'profile-unreadable': {webId: string, status?: number};

    /** The profile names no Solid OIDC issuer to log in with. */
    'no-oidc-issuer': {webId: string};

    /** The profile lists no Pod storage to write to. */
    'no-pod-storage': {webId: string};

    /** The login was started, but the page came back from the provider without a session. */
    'login-not-completed': Record<string, never>;

    /** The login couldn't start with the provider, or couldn't be finished when the page came back. */
    'login-failed': {webId: string};

    /** The Pod didn't accept a file of the work. `status` is the HTTP status it answered with, if it answered. */
    'pod-write-refused': {url: string, status?: number};

    /** A server couldn't be reached at all, as when the network is down. */
    'network-failed': {url: string};

    /** The browser's storage, IndexedDB or localStorage, couldn't be read or written. */
    'browser-storage-failed': Record<string, never>;
}

/** Identifies a kind of failure, so an app can describe it in the user's language. */
export type AccordErrorCode = keyof AccordErrorParamsByCode;

/** The values that an app's description of a failure may want to mention: those of its code, or of any code. */
export type AccordErrorParams<C extends AccordErrorCode = AccordErrorCode> = AccordErrorParamsByCode[C];

/**
 * Every failure the client reports, as a `failed` status, is made from one of these. `message` is in English, for logs
 * and for apps with only one language, and `cause` is the error it came from, if any.
 */
export class AccordError<C extends AccordErrorCode = AccordErrorCode> extends Error {
    /** What went wrong, for an app to choose its own wording by. */
    readonly code: C;

    /** The details that go with `code`, such as the WebID or URL involved. */
    readonly params: AccordErrorParams<C>;

    constructor (code: C, message: string, params: AccordErrorParams<C>, options?: {cause?: unknown}) {
        super(message, options);
        this.name = 'AccordError';
        this.code = code;
        this.params = params;
    }
}

/**
 * A failure as a status. Every failure Solid Accord expects is an `AccordError` by the time it gets here, so anything else is
 * a bug in Solid Accord, and is thrown rather than hidden.
 */
export const failedStatus = (error: unknown): FailedStatus => {
    if (!(error instanceof AccordError)) throw error;
    return {status: 'failed', message: error.message, code: error.code, params: error.params} as FailedStatus;
};

/** Whether a request failed without reaching the server, which `fetch` reports as a `TypeError`. */
export const isNetworkFailure = (error: unknown): boolean => error instanceof TypeError;

/** The HTTP status a server answered a request with, if it answered with an error. */
const httpStatus = (error: unknown): number | undefined => error instanceof FetchError ? error.statusCode : undefined;

/** ` (HTTP 403)`, say, to end a message with, or nothing if there's no status. */
const httpSuffix = (status: number | undefined): string => status === undefined ? '' : ` (HTTP ${status})`;

/** A failure to read the profile at `webId`, as `network-failed` or `profile-unreadable`. */
export const profileFailure = (webId: string, error: unknown): AccordError => {
    if (isNetworkFailure(error)) {
        return new AccordError('network-failed', `The profile at ${webId} could not be reached.`, {url: webId}, {cause: error});
    }
    const status = httpStatus(error);
    return new AccordError(
        'profile-unreadable',
        `The profile at ${webId} could not be read${httpSuffix(status)}.`,
        status === undefined ? {webId} : {webId, status},
        {cause: error}
    );
};

/** A failure to write the file at `url` to the Pod, as `network-failed` or `pod-write-refused`. */
export const writeFailure = (url: string, error: unknown): AccordError => {
    if (isNetworkFailure(error)) {
        return new AccordError('network-failed', `The Pod could not be reached to write ${url}.`, {url}, {cause: error});
    }
    const status = httpStatus(error);
    return new AccordError(
        'pod-write-refused',
        `The Pod refused to write ${url}${httpSuffix(status)}.`,
        status === undefined ? {url} : {url, status},
        {cause: error}
    );
};
