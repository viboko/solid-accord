/**
 * The state an app shows about saving, which `onStateChange` hears each time it changes: whether a Pod is connected,
 * and where the current work is.
 */

import type {AccordErrorCode, AccordErrorParams} from './errors';

/**
 * A failure reported as a status, rather than thrown: an `AccordError`'s `message`, `code` and `params`. Checking
 * `code` narrows `params` to that code's.
 */
export type FailedStatus = {
    [C in AccordErrorCode]: {status: 'failed', message: string, code: C, params: AccordErrorParams<C>}
}[AccordErrorCode];

/**
 * Where a save has got to, as the state's `work`:
 *
 * - `saving-locally`, then `saved-locally`: with no Pod connected, the work is being kept, then is kept, in this
 *   browser;
 * - `saving-to-pod`, then `saved-to-pod`: with a Pod connected, the work is being saved, then is written, to the Pod.
 *   Keeping it in this browser on the way is part of this step, not a status of its own;
 * - `logging-in`: the session has lapsed, so the page is leaving to log in again, with the work kept safe;
 * - `failed`: it went wrong, saying why. The work is still kept in this browser, unless keeping it there failed.
 */
export type SaveStatus =
    {status: 'saving-locally'} |
    {status: 'saved-locally'} |
    {status: 'saving-to-pod'} |
    {status: 'saved-to-pod'} |
    {status: 'logging-in'} |
    FailedStatus;

/** Where a save ended up: the last status it reported. */
export type SaveResult = Extract<SaveStatus, {status: 'saved-locally' | 'saved-to-pod' | 'logging-in' | 'failed'}>;

/**
 * Whether saves go to a Pod:
 *
 * - `not-connected`: no Pod is connected, so saves stay in this browser;
 * - `connecting`: a Pod is being connected. `connectPod` is reading the profile and getting the login ready, or the
 *   page has come back from logging in and `resumeSession` hasn't finished. `webId` is the one being connected, or null
 *   if the browser wouldn't say which;
 * - `connected`: saves go to the Pod of `webId`;
 * - `failed`: connecting the Pod of `webId` (null if it isn't known) didn't work, saying why, so no Pod is connected.
 *   It lasts until the next `connectPod` or `disconnectPod`, or the next page load.
 */
export type PodState =
    {status: 'not-connected'} |
    {status: 'connecting', webId: string | null} |
    {status: 'connected', webId: string} |
    {status: 'failed', webId: string | null, failure: FailedStatus};

/**
 * Where the current work is: `none` when there isn't one, or until `resumeSession` has read it from the browser; or
 * where its last save got to, as a `SaveStatus`. With a Pod connected, `saved-locally` says the work is kept in this
 * browser but its last version isn't in the Pod yet.
 */
export type WorkState = ({status: 'none'} | SaveStatus) & {
    /**
     * Whether the work is safe, so leaving the page loses nothing: true when it's `saved-locally`, `saved-to-pod` or
     * `logging-in`. An app that warns before unsaved work is left can stop warning when it's true, until the work is
     * changed again. It's false while a save is under way, and after one fails, so the warning stays until a save
     * lands; and when there's no work, as after `disconnectPod`.
     */
    kept: boolean;
};

/**
 * Everything an app shows about saving: whether a Pod is connected, and where the current work is. `onStateChange`
 * hears the whole state each time either part changes, and `work` is the same object until the work's part changes.
 */
export interface ClientState {
    /** Whether a Pod is connected. */
    pod: PodState;

    /** Where the current work is. */
    work: WorkState;
}
