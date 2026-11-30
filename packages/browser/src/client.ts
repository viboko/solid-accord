import {getDefaultSession, handleIncomingRedirect, login} from '@inrupt/solid-client-authn-browser';

import {clientUrls, type ClientIdentity} from '@viboko/solid-accord-core/client-id';

import {AccordError, failedStatus, isNetworkFailure} from './errors';
import {leavePageFor} from './leave-page';
import {deleteRecord, getRecord, putRecord, takeRecord, usingBrowserStorage} from './local-store';
import {resolveOidcIssuer, writeWork} from './pod';
import type {ClientState, PodState, SaveResult, SaveStatus, WorkState} from './state';
import {checkWorkKind, type WorkKind} from './work-kind';

/** The statuses the work is kept at, so leaving the page loses nothing: the state's `work.kept`. */
const KEPT: ReadonlySet<WorkStatus['status']> = new Set(['saved-locally', 'saved-to-pod', 'logging-in']);

/** Where the current work is, without whether that's kept, which `update` works out from it. */
type WorkStatus = {status: 'none'} | SaveStatus;

/** The keys of what the client keeps in the app's IndexedDB database. */
const CURRENT_WORK = 'current-work';
const PENDING_LOGIN = 'pending-login';

/** What else `createClient` needs to know about the app: chiefly, where its work is saved in the Pod. */
export interface ClientOptions {
    /** The container, at the root of the Pod, that the app's works are saved in, such as `solid-blocks`. */
    containerName: string;

    /** The extension of a work's content file, without the dot, such as `sb3`. */
    fileExtension: string;

    /** The media type a work's content file is written with. */
    contentType: string;

    /**
     * Optional. What kind of work the app makes, which each work's `meta.ttl` gives so that other apps can find works
     * of that kind: a class, and properties that point at shared concepts, such as Wikidata's. Without it, a work is a
     * `schema:CreativeWork`, and nothing more is said about its kind.
     */
    workKind?: WorkKind;

    /**
     * Where failures are logged: those reported as a status, those `disconnectPod` can't report, and errors thrown by
     * the app's own `restoreWork` and `onStateChange`, which the client catches. Defaults to `console`.
     */
    logger?: Pick<Console, 'error'>;
}

/** A piece of work: its title, and its contents. */
export interface Work {
    /** The work's title, which is only metadata: renaming a work doesn't move it. */
    title: string;

    /** The work's contents, saved as its content file. */
    data: Blob;
}

/**
 * The object an app uses to save its work and connect the user's Pod, made by `createClient`. An app has one. It keeps
 * the current work in this browser, and in the Pod once one is connected.
 */
export interface Client {
    /**
     * Saves the work as the current work: in this browser, and then, if a Pod is connected, to the Pod. The first save
     * starts a new work; every save after it, even with a different title, replaces it, until `disconnectPod`.
     *
     * If the session with the Pod has lapsed, it logs in again with the connected WebID, without asking: the page
     * leaves, with the work kept in the browser, and `resumeSession` writes it to the Pod on the page load that
     * follows.
     *
     * Each step is reported to `onStateChange`, as the state's `work`, as it happens.
     * @returns where the save ended up. It never throws: a failure is a `failed` status.
     */
    save (work: Work): Promise<SaveResult>;

    /**
     * Connects the user's Pod, from their WebID: it keeps `work`, if given, in this browser as the current work, then
     * logs in with the Solid OIDC issuer named in their profile, so the page leaves for the identity provider and
     * comes back to the identity's `redirectPath` (`/` unless it names another), where `resumeSession` finishes the login and writes the current work to the Pod.
     *
     * The state's `pod` is `connecting` meanwhile, and `work` is `saved-locally` once the work is kept. If the login
     * can't start, the page stays and `pod` is `failed`, saying why: the codes `invalid-web-id`,
     * `profile-unreadable` and `no-oidc-issuer` say it's worth asking for the WebID again. It never throws.
     */
    connectPod (webId: string, work?: Work | null): Promise<void>;

    /**
     * Disconnects the Pod: it ends the session in this app, forgets the WebID, and forgets the current work, removing
     * it from this browser. The next save starts a new work, saved in the browser until a Pod is connected. The work
     * already in the Pod stays there, and the user stays logged in at their provider. The state's `pod` is then
     * `not-connected`, and its `work` is `none`.
     *
     * It never throws. If the browser's storage won't let it forget all of that, the failure is logged, and it tries
     * every step even so, forgetting the WebID first, so the next save doesn't go to this Pod unless that step was the
     * one that failed.
     */
    disconnectPod (): Promise<void>;

    /**
     * Call it on every page load, after setting `onStateChange`. It reads the current work from this browser and
     * hands it to `restoreWork`, to put back in the editor, straight away; then it restores an earlier session, so
     * later saves need no login, and if the page is returning from logging in, it finishes connecting and writes the
     * current work to the Pod. Each step is reported to `onStateChange`, the first of them before `restoreWork` is
     * called. It never throws: a failure is in the state.
     * @param restoreWork - called once, with the current work or null if there isn't one, before anything else happens.
     *   If it returns a promise, that's waited for. If it throws or rejects, that's logged, and the rest goes on, so a
     *   login still finishes and the work, still kept in this browser, is still written to the Pod.
     */
    resumeSession (restoreWork?: (work: Work | null) => void | Promise<void>): Promise<void>;

    /**
     * Called with the whole state each time it changes, so the app can show it. If it throws, that's logged, and the
     * method that changed the state goes on.
     */
    onStateChange: ((state: ClientState) => void) | null;
}

/** The current work, as kept in the browser: the work, with what the client keeps track of about it. */
interface StoredWork extends Work {
    /** The ID that names its container in the Pod. */
    id: string;

    /** When it was last saved, as an ISO 8601 date and time. */
    modified: string;

    /** Whether this version is written to the connected Pod. Each save in the browser clears it. */
    inPod?: boolean;
}

/** A login that the page left for, waiting for the browser to come back from the identity provider. */
interface PendingLogin {
    webId: string;
}

/** Whether `text` is an `http` or `https` URL, as a WebID must be. */
const isWebAddress = (text: string): boolean => {
    try {
        return ['http:', 'https:'].includes(new URL(text).protocol);
    } catch {
        return false;
    }
};

/**
 * Makes the app's `Client`. Call it once, as the page loads, then set `onStateChange` and call `resumeSession`.
 * @param identity - how the app identifies itself to a Solid provider: the same object the Vite plugin is given, so
 * the client ID and redirect page the app logs in with are the ones its Client ID Document names
 * @param options - what else the client needs to know about the app, chiefly where its work is saved in the Pod
 * @throws TypeError if `workKind` isn't made of absolute URLs, or gives a property Solid Accord writes itself.
 */
export const createClient = (identity: ClientIdentity, {
    containerName,
    fileExtension,
    contentType,
    workKind,
    logger = console
}: ClientOptions): Client => {
    // The browser storage this app uses: the localStorage key of the connected WebID, the sessionStorage key that
    // marks a login this page left for, and the IndexedDB database that holds the current work and a pending login.
    const storageNamespace = `accord-${containerName}`;
    const webIdKey = `${storageNamespace}-web-id`;
    const loggingInKey = `${storageNamespace}-logging-in`;
    const database = storageNamespace;
    if (workKind) checkWorkKind(workKind);
    const layout = {containerName, contentFile: `content.${fileExtension}`, contentType, workKind};
    // The container the works go in, for each Pod, once the type index has said: it's looked for on the first save
    const worksContainers = new Map<string, string>();
    // The Vite plugin makes the same URLs from the same identity, so they're the ones the Client ID Document names, on
    // whatever host the app is served from.
    const clientName = identity.clientName;
    const {clientId, redirectUrl} = clientUrls(identity, window.location.origin);

    const getConnectedWebId = (): string | null => {
        try {
            return window.localStorage.getItem(webIdKey) || null;
        } catch {
            // Not a failure to report: without localStorage no Pod can be connected, which is what null says. A
            // failure to remember a WebID is reported where it happens, in `resumeSession`.
            return null;
        }
    };

    // Solid-OIDC's redirect back to the app carries a `state`, until `resumeSession` finishes the login and removes it.
    // That's a login this page left for, or restoring an earlier session, which the library may do by leaving for the
    // provider and coming straight back.
    const returnedFromLogin = (): boolean => new URLSearchParams(window.location.search).has('state');

    /**
     * A Pod being connected as the page loads: only after a login that `startLogin` left for, as its mark in
     * sessionStorage says, which holds the WebID. Without sessionStorage there's no telling, so any login is, with no
     * WebID known.
     */
    const connectingOnLoad = (): PodState | null => {
        if (!returnedFromLogin()) return null;
        try {
            const marked = window.sessionStorage.getItem(loggingInKey);
            return marked === null ? null : {status: 'connecting', webId: marked || null};
        } catch {
            return {status: 'connecting', webId: null};
        }
    };

    /**
     * The state of the Pod while it's being connected, or connecting it failed; otherwise null, and the state follows
     * from whether a WebID is remembered.
     */
    let podUnderway: PodState | null = connectingOnLoad();
    let work: WorkState = {status: 'none', kept: false};

    const currentState = (): ClientState => {
        const webId = getConnectedWebId();
        return {
            pod: podUnderway ?? (webId ? {status: 'connected', webId} : {status: 'not-connected'}),
            work
        };
    };

    /** Changes the state, and tells the app. */
    const update = (changes: {pod?: PodState | null, work?: WorkStatus}) => {
        if ('pod' in changes) podUnderway = changes.pod ?? null;
        if (changes.work) work = {...changes.work, kept: KEPT.has(changes.work.status)};
        try {
            client.onStateChange?.(currentState());
        } catch (error) {
            // The app's own error, which mustn't stop a save or a login part way through.
            logger.error('onStateChange: the app\'s handler threw', error);
        }
    };

    /** Reports where a save has got to, as the state's `work`, and passes the status on. */
    const report = <T extends SaveStatus>(status: T): T => {
        update({work: status});
        return status;
    };

    /** Where the current work is, read from the browser: in the connected Pod if its last save reached it. */
    const whereKept = (current: StoredWork | null): WorkStatus => {
        if (!current) return {status: 'none'};
        return current.inPod && getConnectedWebId() ? {status: 'saved-to-pod'} : {status: 'saved-locally'};
    };

    /**
     * Gets the login ready with the identity provider, then records it, so the page can leave for the provider at the
     * URL returned. Nothing is recorded unless every step that could fail has succeeded, so a failed login leaves
     * nothing behind.
     * @throws {@link AccordError} `profile-unreadable`, `no-oidc-issuer`, `network-failed`, `login-failed` or
     *   `browser-storage-failed`.
     */
    const startLogin = async (webId: string): Promise<string> => {
        const oidcIssuer = await resolveOidcIssuer(webId);
        // Given handleRedirect, the library hands over the provider's URL once it has everything it needs, rather than
        // leaving the page itself. Its login() never resolves after a successful start, only rejects on a failure.
        const providerUrl = await new Promise<string>((resolve, reject) => {
            login({
                oidcIssuer,
                redirectUrl,
                clientName,
                clientId,
                handleRedirect: resolve
            }).catch(reject);
        }).catch((error: unknown) => {
            if (isNetworkFailure(error)) {
                throw new AccordError('network-failed', `The provider at ${oidcIssuer} could not be reached.`, {url: oidcIssuer}, {cause: error});
            }
            throw new AccordError('login-failed', `The login with ${oidcIssuer} could not start.`, {webId}, {cause: error});
        });
        await usingBrowserStorage('record the login', () => putRecord(database, PENDING_LOGIN, {webId} satisfies PendingLogin));
        // Also marked, with the WebID, where the page load that comes back can read it at once, to show the Pod being
        // connected. It's only a hint: without it, a Pod being connected just isn't shown until `resumeSession` ends.
        try {
            window.sessionStorage.setItem(loggingInKey, webId);
        } catch { /* Not shown early. */ }
        return providerUrl;
    };

    /**
     * Records that this version of the work is in the Pod, so `resumeSession` can say so, unless a later save has
     * replaced it in the meantime. It's only a record: if the browser won't keep it, the save to the Pod still stands,
     * and the next page load says only that the work isn't known to be there.
     */
    const recordInPod = async (saved: StoredWork) => {
        try {
            const current = await getRecord<StoredWork>(database, CURRENT_WORK);
            if (current?.id === saved.id && current.modified === saved.modified) {
                await putRecord(database, CURRENT_WORK, {...current, inPod: true});
            }
        } catch (error) {
            logger.error('save: failed to record that the work is in the Pod', error);
        }
    };

    /**
     * Writes the current work to the connected Pod, once `saving-to-pod` has been reported. If the session has lapsed
     * and `canLogIn`, it logs in again, and the write happens when the page comes back.
     */
    const saveToPod = async (webId: string, current: StoredWork, {canLogIn}: {canLogIn: boolean}): Promise<SaveResult> => {
        const session = getDefaultSession();
        if (session.info.isLoggedIn && session.info.webId === webId) {
            try {
                await writeWork(webId, session.fetch, layout, current, {containers: worksContainers, logger});
                await recordInPod(current);
                return report({status: 'saved-to-pod'});
            } catch (error) {
                // A rejected token means the session has lapsed, so log in again below. Anything else is a real failure.
                const failed = failedStatus(error);
                const tokenRejected = (failed.code === 'pod-write-refused' || failed.code === 'profile-unreadable') &&
                    failed.params.status === 401;
                if (!(canLogIn && tokenRejected)) {
                    logger.error(`save: failed to write the work to the Pod of ${webId}`, error);
                    return report(failed);
                }
            }
        }
        if (!canLogIn) {
            return report(failedStatus(new AccordError('login-not-completed', 'The Solid login was not completed.', {})));
        }
        // The library can't renew a lapsed session without a redirect, so log in again with the connected WebID.
        try {
            const providerUrl = await startLogin(webId);
            // Said before the page leaves, so an app that warns before unsaved work is left can stop warning.
            report({status: 'logging-in'});
            leavePageFor(providerUrl);
            return {status: 'logging-in'};
        } catch (error) {
            logger.error(`save: failed to log in again as ${webId}`, error);
            return report(failedStatus(error));
        }
    };

    /** Keeps the work in this browser as the current work, replacing the one before. */
    const keepInBrowser = ({title, data}: Work): Promise<StoredWork> => usingBrowserStorage('keep the work', async () => {
        const current = await getRecord<StoredWork>(database, CURRENT_WORK);
        const kept = {id: current?.id ?? crypto.randomUUID(), title, data, modified: new Date().toISOString()};
        await putRecord(database, CURRENT_WORK, kept);
        return kept;
    });

    const save: Client['save'] = async newWork => {
        // Where the work is going decides what the app hears. Keeping it in the browser first is how a save to the Pod
        // survives a login, not a step of its own, so a save to the Pod reports only `saving-to-pod` and its outcome.
        const webId = getConnectedWebId();
        report({status: webId ? 'saving-to-pod' : 'saving-locally'});
        let kept: StoredWork;
        try {
            kept = await keepInBrowser(newWork);
        } catch (error) {
            logger.error('save: failed to keep the work in the browser', error);
            return report(failedStatus(error));
        }

        return webId ? saveToPod(webId, kept, {canLogIn: true}) : report({status: 'saved-locally'});
    };

    const connectPod: Client['connectPod'] = async (webId, newWork) => {
        webId = webId.trim();
        const failed = (error: unknown): PodState => ({status: 'failed', webId, failure: failedStatus(error)});
        // Checked before anything else, since the library would fail on it with a TypeError, as if the network had.
        if (!isWebAddress(webId)) {
            update({pod: failed(new AccordError('invalid-web-id', `The WebID ${webId} is not an http or https URL.`, {webId}))});
            return;
        }
        update({pod: {status: 'connecting', webId}});
        // Kept first, so that it's in the browser while the page is away, and written to the Pod when it comes back.
        // Keeping it is part of connecting, not a save of its own, so only where it ends up is reported.
        if (newWork) {
            try {
                await keepInBrowser(newWork);
            } catch (error) {
                logger.error('connectPod: failed to keep the work in the browser', error);
                update({pod: failed(error), work: failedStatus(error)});
                return;
            }
            update({work: {status: 'saved-locally'}});
        }
        let providerUrl: string;
        try {
            providerUrl = await startLogin(webId);
        } catch (error) {
            logger.error(`connectPod: failed to start the login as ${webId}`, error);
            update({pod: failed(error)});
            return;
        }
        leavePageFor(providerUrl);
    };

    const disconnectPod: Client['disconnectPod'] = async () => {
        // Every step is tried even if one fails, so as much as possible is forgotten. The WebID goes first, so that
        // unless forgetting it is what failed, the next save doesn't go to this Pod.
        const failures: unknown[] = [];
        for (const step of [
            () => window.localStorage.removeItem(webIdKey),
            () => deleteRecord(database, CURRENT_WORK),
            () => deleteRecord(database, PENDING_LOGIN),
            () => window.sessionStorage.removeItem(loggingInKey),
            // The library ends the session by clearing what it keeps in the browser's storage.
            () => getDefaultSession().logout()
        ]) {
            try {
                await step();
            } catch (error) {
                failures.push(error);
            }
        }
        if (failures.length > 0) {
            logger.error(
                'disconnectPod: this browser\'s storage could not forget everything about the Pod',
                failures.length === 1 ? failures[0] : new AggregateError(failures)
            );
        }
        update({pod: null, work: {status: 'none'}});
    };

    const resumeSession: Client['resumeSession'] = async restoreWork => {
        try {
            await resume(restoreWork);
        } finally {
            try {
                window.sessionStorage.removeItem(loggingInKey);
            } catch { /* Nothing was marked. */ }
        }
    };

    const resume = async (restoreWork?: (work: Work | null) => void | Promise<void>): Promise<void> => {
        const returningFromLogin = returnedFromLogin();

        // The work goes back in the editor first, and says where it's kept, while the rest may take a while.
        let current: StoredWork | null = null;
        try {
            current = await usingBrowserStorage('read the current work', () => getRecord<StoredWork>(database, CURRENT_WORK));
            update({work: whereKept(current)});
        } catch (error) {
            logger.error('resumeSession: failed to read the current work', error);
            update({work: failedStatus(error)});
        }
        try {
            await restoreWork?.(current && {title: current.title, data: current.data});
        } catch (error) {
            // The app's own error. The work is still kept in the browser, so finishing a login still writes it to the Pod.
            logger.error('resumeSession: restoreWork threw', error);
        }

        let sessionInfo: Awaited<ReturnType<typeof handleIncomingRedirect>>;
        let loginError: unknown = null;
        try {
            sessionInfo = await handleIncomingRedirect({restorePreviousSession: true});
        } catch (error) {
            // Returning from a login, it's that login's outcome, below. Otherwise only an earlier session wasn't
            // restored, which is like a lapsed one: the next save to the Pod logs in again.
            logger.error('resumeSession: failed to finish a login or restore the previous session', error);
            loginError = error;
        }

        let pending: PendingLogin | null = null;
        if (returningFromLogin) {
            try {
                pending = await usingBrowserStorage('read the login it returned from', () => takeRecord<PendingLogin>(database, PENDING_LOGIN));
            } catch (error) {
                logger.error('resumeSession: failed to read the login it returned from', error);
                const webId = podUnderway?.status === 'connecting' ? podUnderway.webId : null;
                update({pod: {status: 'failed', webId, failure: failedStatus(error)}});
                return;
            }
        }
        if (!pending) {
            // Nothing was being connected after all, whatever the page looked like as it loaded.
            if (podUnderway) update({pod: null});
            return;
        }

        const {webId} = pending;
        const failedToConnect = (error: AccordError) =>
            update({pod: {status: 'failed', webId, failure: failedStatus(error)}});
        if (loginError) {
            return failedToConnect(new AccordError('login-failed', 'The Solid login could not be finished.', {webId}, {cause: loginError}));
        }
        if (!sessionInfo?.isLoggedIn) {
            return failedToConnect(new AccordError('login-not-completed', 'The Solid login was not completed.', {}));
        }
        try {
            await usingBrowserStorage('remember the connected Pod', () => window.localStorage.setItem(webIdKey, webId));
        } catch (error) {
            logger.error('resumeSession: failed to remember the connected Pod', error);
            return failedToConnect(error as AccordError);
        }
        // Connected: the Pod says so first, and then the work, which is written to it straight away.
        update({pod: null});
        if (!current) return;
        report({status: 'saving-to-pod'});
        await saveToPod(webId, current, {canLogIn: false});
    };

    const client: Client = {
        save,
        connectPod,
        disconnectPod,
        resumeSession,
        onStateChange: null
    };
    return client;
};
