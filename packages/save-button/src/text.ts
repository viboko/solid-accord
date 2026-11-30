/**
 * Everything the Save button says, in English: the words an app replaces, through the `text` option, to speak another
 * language.
 */

import type {SaveButtonFailureCode, SaveButtonFailureParams} from './index';

/** The host in `url`, or `url` itself if it isn't one: a WebID that was never a web address can't be reached. */
const hostOf = (url: string) => URL.canParse(url) ? new URL(url).host : url;

/** Says what went wrong, from the details of a failure. */
export type DescribeFailure = (params: SaveButtonFailureParams) => string;

/**
 * Which of the button's words say what went wrong, for each kind of failure: the key in `ENGLISH`, and in an app's
 * own `text`, for each failure code.
 */
export const ERROR_KEYS = {
    'invalid-web-id': 'errorInvalidWebId',
    'profile-unreadable': 'errorProfileUnreadable',
    'no-oidc-issuer': 'errorNoOidcIssuer',
    'no-pod-storage': 'errorNoPodStorage',
    'login-not-completed': 'errorLoginNotCompleted',
    'login-failed': 'errorLoginFailed',
    'pod-write-refused': 'errorPodWriteRefused',
    'network-failed': 'errorNetworkFailed',
    'browser-storage-failed': 'errorBrowserStorageFailed'
} as const satisfies Record<SaveButtonFailureCode, string>;

/**
 * The keys of the words that say what went wrong: one for each kind of failure, and `errorUnknown` for a kind the
 * button doesn't know.
 */
export type SaveButtonErrorKey = typeof ERROR_KEYS[SaveButtonFailureCode] | 'errorUnknown';

/**
 * Everything the button says, in English. An app that speaks another language gives its own words for any of them as
 * the `text` option. The words that say what went wrong, which start `error`, are functions of the failure's details,
 * and `ERROR_KEYS` says which is for which kind of failure.
 */
export const ENGLISH = {
    save: 'Save',
    saving: 'Saving…',
    saved: 'Saved',
    toPod: 'Saves go to your Pod.',
    toBrowser: 'Saves stay in this browser.',
    savingPod: 'Saving to your Pod…',
    savedPod: 'Saved to your Pod.',
    savedBrowser: 'Saved in this browser.',
    unsaved: 'Unsaved changes.',
    failedPod: 'Couldn’t save to your Pod.',
    loggingIn: 'Logging in to your Pod…',
    connecting: 'Connecting your Pod…',
    disconnecting: 'Disconnecting your Pod…',
    panelPod: 'Saving to your Pod',
    panelBrowser: 'Saving in this browser only',
    browserSub: 'Your work is kept on this computer. Connect your Pod to keep it safe and open it anywhere.',
    connect: 'Connect my Pod',
    more: 'More',
    disconnect: 'Disconnect this Pod',
    webId: 'Your WebID',
    next: 'Next',
    noPodYet: 'No Pod yet?',
    howToGet: 'How to get one',
    openPod: 'Open my Pod',
    noWebId: 'Type your WebID. It’s the web address of your profile.',

    /**
     * The WebID given isn't a web address: as the form finds before it's given to the app, or as the client does after.
     */
    errorInvalidWebId: () => 'That isn’t a web address. A WebID starts with https://',

    /** There's no profile at the WebID that can be read. */
    errorProfileUnreadable: () =>
        'There’s no profile at that WebID that can be read. Check it, or its Pod may have moved or gone.',

    /** The profile doesn't say where to log in. */
    errorNoOidcIssuer: () => 'The profile at that WebID doesn’t say where to log in.',

    /** The profile doesn't say where its Pod is. */
    errorNoPodStorage: () => 'The profile at that WebID doesn’t say where its Pod is.',

    /** The page came back from logging in without a session. */
    errorLoginNotCompleted: () => 'The login wasn’t finished.',

    /** The Pod's provider couldn't log the user in. */
    errorLoginFailed: () => 'The Pod’s provider couldn’t log you in. Try again later.',

    /** The Pod refused the work. */
    // The HTTP status is in the client's message, for whoever's debugging, not in what anyone saving reads.
    errorPodWriteRefused: () => 'The Pod refused your work.',

    /** A server couldn't be reached: `url`, if known. */
    errorNetworkFailed: ({url}: SaveButtonFailureParams) =>
        `${url ? hostOf(url) : 'The server'} couldn’t be reached. Check you’re online.`,

    /** The browser wouldn't keep the work. */
    errorBrowserStorageFailed: () =>
        'This browser isn’t letting this page keep anything. It may be blocking site data, or be full.',

    /** A kind of failure the button doesn't know, as from a newer client. */
    errorUnknown: () => 'Something went wrong. Try again.'
} satisfies Record<SaveButtonErrorKey, DescribeFailure> & Record<string, string | DescribeFailure>;

/**
 * Everything the button says: the shape of `ENGLISH`, where the words that say what went wrong are functions of the
 * failure's details.
 */
export type SaveButtonText = Omit<typeof ENGLISH, SaveButtonErrorKey> & Record<SaveButtonErrorKey, DescribeFailure>;
