import 'fake-indexeddb/auto';

import {FetchError, getPodUrlAll, getSolidDataset, getThing, getUrl, overwriteFile} from '@inrupt/solid-client';
import {getDefaultSession, handleIncomingRedirect, login} from '@inrupt/solid-client-authn-browser';
import type {Mock} from 'vitest';

import {leavePageFor} from '../src/leave-page';
import type {ClientState, PodState, WorkState} from '../src/state';

import {findWorksContainer} from '../src/type-index';
import {deleteRecord, getRecord, putRecord} from '../src/local-store';
import {createClient, type Client, type Work} from '../src/client';

// Only what reaches the network is stood in for: describeWork builds meta.ttl with the library's own RDF functions.
vi.mock('@inrupt/solid-client', async importOriginal => {
    class FetchError extends Error {
        statusCode: number;
        constructor (statusCode: number) {
            super(`status ${statusCode}`);
            this.statusCode = statusCode;
        }
    }
    return {
        ...await importOriginal<typeof import('@inrupt/solid-client')>(),
        FetchError,
        getPodUrlAll: vi.fn(),
        getSolidDataset: vi.fn(),
        getThing: vi.fn(),
        getUrl: vi.fn(),
        overwriteFile: vi.fn()
    };
});
vi.mock('@inrupt/solid-client-authn-browser', () => ({
    getDefaultSession: vi.fn(),
    handleIncomingRedirect: vi.fn(),
    login: vi.fn()
}));
// The type index has tests of its own, against a pretend Pod: here, it finds the container the app asks for.
vi.mock('../src/type-index', () => ({
    findWorksContainer: vi.fn(({podUrl, containerName}: {podUrl: string, containerName: string}) =>
        Promise.resolve(`${podUrl}${containerName}/`))
}));

vi.mock('../src/leave-page', () => ({
    leavePageFor: vi.fn()
}));

const mocked = <T extends (...args: never[]) => unknown>(fn: T) => fn as unknown as Mock<T>;
const fetchError = (statusCode: number) =>
    new (FetchError as unknown as new (statusCode: number) => Error)(statusCode);

const webId = 'http://localhost:3000/alice/profile/card#me';
const podUrl = 'http://localhost:3000/alice/';
const issuer = 'http://localhost:3000/';
const providerUrl = 'http://localhost:3000/.oidc/auth?client_id=solid-blocks';
const sessionFetch = vi.fn();
const sessionLogout = vi.fn();
const logger = {error: vi.fn()};
const work = {title: 'Cat chases mouse', data: new Blob(['sb3 bytes'])};
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const identity = {clientName: 'Solid Blocks', redirectPath: '/back'};
const options = {
    containerName: 'solid-blocks',
    fileExtension: 'sb3',
    contentType: 'application/x.scratch.sb3',
    workKind: {
        type: 'https://example.org/work#Poem',
        properties: {'https://schema.org/genre': 'http://www.wikidata.org/entity/Q37707'}
    },
    logger
};
const database = 'accord-solid-blocks';

let client: Client;

/** Every state `onStateChange` heard. */
const states: ClientState[] = [];

/** The work's part of each state heard, each time it changed. */
const statuses: WorkState[] = [];

/** The Pod's part of each state heard, each time it changed. */
const pods: PodState[] = [];

/**
 * The Pod's state as a page load starts, before anything has been heard: connecting after a login this page left
 * for, or connected if a WebID is remembered.
 */
const podOnLoad = (): PodState => {
    const loggingIn = new URLSearchParams(window.location.search).has('state') ?
        window.sessionStorage.getItem('accord-solid-blocks-logging-in') :
        null;
    if (loggingIn !== null) return {status: 'connecting', webId: loggingIn || null};
    const connected = window.localStorage.getItem('accord-solid-blocks-web-id');
    return connected ? {status: 'connected', webId: connected} : {status: 'not-connected'};
};

/** Loads the page again: a new Client, as the app makes one on every page load, heard from the start. */
const load = () => {
    client = createClient(identity, options);
    states.length = 0;
    statuses.length = 0;
    pods.length = 0;
    let lastWork: WorkState | null = null;
    let lastPod = JSON.stringify(podOnLoad());
    client.onStateChange = state => {
        // The work is `none` until something is heard, and the same object until it changes.
        if (lastWork ? state.work !== lastWork : state.work.status !== 'none') statuses.push(state.work);
        if (JSON.stringify(state.pod) !== lastPod) pods.push(state.pod);
        states.push(state);
        lastWork = state.work;
        lastPod = JSON.stringify(state.pod);
    };
};

/** The state heard last. */
const latest = (): ClientState => {
    const state = states.at(-1);
    if (!state) throw new Error('No state has been heard yet');
    return state;
};

/** Resumes the session, as on a page load, and gives back the work `restoreWork` was handed. */
const restore = async (): Promise<Work | null | undefined> => {
    let restored: Work | null | undefined;
    await client.resumeSession(work => {
        restored = work;
    });
    return restored;
};

const setSearch = (search: string) => window.history.replaceState({}, '', `/index.html${search}`);

/** As the page is when the provider sends the browser back after a login. */
const backFromLogin = () => setSearch('?code=abc&state=xyz');
const setSession = (isLoggedIn: boolean) => mocked(getDefaultSession).mockReturnValue(
    {fetch: sessionFetch, logout: sessionLogout, info: isLoggedIn ? {isLoggedIn, webId} : {isLoggedIn}} as never
);
const connect = () => window.localStorage.setItem('accord-solid-blocks-web-id', webId);
const profileNamesIssuer = () => {
    mocked(getThing).mockReturnValue({} as never);
    mocked(getUrl).mockReturnValue(issuer);
};

/** Makes IndexedDB fail to open, as when the browser blocks it, until the test ends. */
const blockIndexedDb = () => vi.spyOn(indexedDB, 'open').mockImplementation(() => {
    throw new DOMException('IndexedDB is blocked', 'SecurityError');
});

/** What `fetch` throws when a server can't be reached at all. */
const networkFailure = () => new TypeError('Failed to fetch');

/** The URLs written to the Pod, in order. */
const writtenUrls = () => mocked(overwriteFile).mock.calls.map(([url]) => String(url));
const writtenText = async (name: string) => {
    const call = mocked(overwriteFile).mock.calls.find(([url]) => String(url).endsWith(name));
    if (!call) throw new Error(`Nothing was written to ${name}`);
    return (call[1] as Blob).text();
};

beforeEach(async () => {
    vi.resetAllMocks();
    setSession(true);
    mocked(getPodUrlAll).mockResolvedValue([podUrl]);
    mocked(getSolidDataset).mockResolvedValue({} as never);
    profileNamesIssuer();
    // Like the library in a browser: hand over the provider's URL, and never resolve, since the page is leaving.
    mocked(login).mockImplementation(({handleRedirect}) => {
        handleRedirect?.(providerUrl);
        return new Promise(() => {});
    });
    setSearch('');
    window.localStorage.clear();
    window.sessionStorage.clear();
    await deleteRecord(database, 'current-work');
    await deleteRecord(database, 'pending-login');
    load();
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('the state heard first', () => {
    // Nothing is heard until something happens, so an app learns where things stand as the page loads from the first
    // state resumeSession reports, before it restores the work.
    const first = async () => {
        await restore();
        return states[0];
    };

    test('says no Pod is connected and there is no work, on a first visit', async () => {
        expect(await first()).toEqual({pod: {status: 'not-connected'}, work: {status: 'none', kept: false}});
    });

    test('says which Pod is connected, from the page loading', async () => {
        connect();
        load();

        expect((await first()).pod).toEqual({status: 'connected', webId});
    });

    test('says a Pod is being connected, and which, from the page loading after a login it left for', async () => {
        await client.connectPod(webId);
        backFromLogin();
        load();

        expect((await first()).pod).toEqual({status: 'connecting', webId});
    });

    test('says no Pod is being connected when an earlier session is restored by a trip to the provider', async () => {
        connect();
        backFromLogin();
        load();

        expect((await first()).pod).toEqual({status: 'connected', webId});
    });

    test('gives the same work object until the work changes, so an app can tell', async () => {
        await client.save(work);
        // Only the Pod changes, so the work is the same object.
        mocked(getSolidDataset).mockRejectedValue(networkFailure());
        await client.connectPod(webId);
        const [, saved, connecting] = states;

        expect(connecting.work).toBe(saved.work);
        await client.save(work);
        expect(latest().work).not.toBe(saved.work);
    });
});

describe('connectPod', () => {
    test('reads the profile afresh, not as the browser last saw it', async () => {
        const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response(''));
        vi.stubGlobal('fetch', fetch);
        try {
            await client.connectPod(webId);
            const [, options] = mocked(getSolidDataset).mock.calls[0];
            await options!.fetch!(webId);
            expect(fetch).toHaveBeenCalledWith(webId, {cache: 'no-cache'});
        } finally {
            vi.unstubAllGlobals();
        }
    });

    test('logs in with the issuer named in the profile, records the login and leaves for the provider', async () => {
        await client.connectPod(webId);

        expect(getSolidDataset).toHaveBeenCalledWith(webId, {fetch: expect.any(Function)});
        expect(login).toHaveBeenCalledWith(expect.objectContaining({
            oidcIssuer: issuer,
            clientName: 'Solid Blocks',
            clientId: 'http://localhost:3000/solid-client-id.jsonld',
            redirectUrl: 'http://localhost:3000/back'
        }));
        expect(await getRecord(database, 'pending-login')).toEqual({webId});
        expect(pods).toEqual([{status: 'connecting', webId}]);
        expect(statuses).toEqual([]);
        expect(leavePageFor).toHaveBeenCalledWith(providerUrl);
    });

    test('keeps the work given in the browser first, saying so, so it is written to the Pod on coming back', async () => {
        await client.connectPod(webId, work);

        expect(await getRecord(database, 'current-work')).toMatchObject({title: work.title});
        expect(statuses).toEqual([{status: 'saved-locally', kept: true}]);
        expect(pods).toEqual([{status: 'connecting', webId}]);
        expect(leavePageFor).toHaveBeenCalledWith(providerUrl);
    });

    test('ignores whitespace around the WebID', async () => {
        await client.connectPod(`  ${webId}\n`);

        expect(getSolidDataset).toHaveBeenCalledWith(webId, {fetch: expect.any(Function)});
    });


    test.each(['asdf', 'alex.example/profile/card#me', 'mailto:alex@example.org'])(
        'fails with invalid-web-id for %s, reading and keeping nothing, as it is not a web address',
        async notWebId => {
            await client.connectPod(` ${notWebId} `, work);

            expect(latest().pod).toMatchObject(
                {status: 'failed', webId: notWebId, failure: {code: 'invalid-web-id', params: {webId: notWebId}}}
            );
            expect(getSolidDataset).not.toHaveBeenCalled();
            expect(await getRecord(database, 'current-work')).toBeNull();
            expect(leavePageFor).not.toHaveBeenCalled();
        }
    );

    test('fails with profile-unreadable, recording nothing, when the profile cannot be read', async () => {
        mocked(getSolidDataset).mockRejectedValue(fetchError(401));

        await client.connectPod(webId);

        expect(pods).toEqual([
            {status: 'connecting', webId},
            expect.objectContaining({status: 'failed', webId, failure: expect.objectContaining(
                {status: 'failed', code: 'profile-unreadable', params: {webId, status: 401}}
            )})
        ]);
        expect(await getRecord(database, 'pending-login')).toBeNull();
        expect(leavePageFor).not.toHaveBeenCalled();
    });

    test('fails with no-oidc-issuer when the profile names no issuer', async () => {
        mocked(getUrl).mockReturnValue(null);

        await client.connectPod(webId);

        expect(latest().pod).toMatchObject({status: 'failed', failure: {code: 'no-oidc-issuer'}});
        expect(login).not.toHaveBeenCalled();
    });

    test('fails with no-oidc-issuer when the profile has nothing about the WebID', async () => {
        mocked(getThing).mockReturnValue(null);

        await client.connectPod(webId);

        expect(latest().pod).toMatchObject({status: 'failed', failure: {code: 'no-oidc-issuer'}});
    });

    test('fails with profile-unreadable, without a status, when the profile is not RDF', async () => {
        mocked(getSolidDataset).mockRejectedValue(new Error('Unexpected "<" in Turtle'));

        await client.connectPod(webId);

        expect(latest().pod).toMatchObject({failure: {code: 'profile-unreadable', params: {webId}}});
    });

    test('fails with network-failed when the profile cannot be reached', async () => {
        mocked(getSolidDataset).mockRejectedValue(networkFailure());

        await client.connectPod(webId);

        expect(latest().pod).toMatchObject({failure: {code: 'network-failed', params: {url: webId}}});
    });

    test('fails with login-failed, recording nothing, when the library cannot start the login', async () => {
        mocked(login).mockRejectedValue(new Error('client registration refused'));

        await client.connectPod(webId, work);

        expect(latest()).toMatchObject({
            pod: {status: 'failed', webId, failure: {code: 'login-failed', params: {webId}}},
            // The work was kept before the login was tried, and still is.
            work: {status: 'saved-locally', kept: true}
        });
        expect(await getRecord(database, 'pending-login')).toBeNull();
        expect(leavePageFor).not.toHaveBeenCalled();
        expect(logger.error).toHaveBeenCalled();
    });

    test('fails with network-failed when the provider cannot be reached', async () => {
        mocked(login).mockRejectedValue(networkFailure());

        await client.connectPod(webId);

        expect(latest().pod).toMatchObject({failure: {code: 'network-failed', params: {url: issuer}}});
    });

    test('fails with browser-storage-failed, without leaving, when the work cannot be kept', async () => {
        blockIndexedDb();

        await client.connectPod(webId, work);

        expect(latest()).toMatchObject({
            pod: {status: 'failed', failure: {code: 'browser-storage-failed', params: {}}},
            work: {status: 'failed', kept: false, code: 'browser-storage-failed'}
        });
        expect(login).not.toHaveBeenCalled();
        expect(leavePageFor).not.toHaveBeenCalled();
    });

    test('fails with browser-storage-failed, without leaving, when the login cannot be recorded', async () => {
        blockIndexedDb();

        await client.connectPod(webId);

        expect(latest().pod).toMatchObject({failure: {code: 'browser-storage-failed', params: {}}});
        expect(leavePageFor).not.toHaveBeenCalled();
    });

    test('never rejects, even on what is not an Error', async () => {
        mocked(login).mockRejectedValue('not even an Error');

        await expect(client.connectPod(webId)).resolves.toBeUndefined();
        expect(latest().pod).toMatchObject({failure: {code: 'login-failed'}});
    });

    test('tries again from a failure, connecting', async () => {
        mocked(getUrl).mockReturnValueOnce(null);
        await client.connectPod(webId);

        await client.connectPod(webId);

        expect(latest().pod).toEqual({status: 'connecting', webId});
        expect(leavePageFor).toHaveBeenCalledWith(providerUrl);
    });
});

describe('createClient', () => {
    test('refuses a work kind that gives a property Solid Accord writes itself, as the page loads', () => {
        const workKind = {properties: {'https://schema.org/name': 'https://example.org/a-title'}};

        expect(() => createClient(identity, {...options, workKind})).toThrow(
            new TypeError("The work kind can't give https://schema.org/name: Solid Accord writes it itself.")
        );
    });
});

describe('save', () => {
    test('with no Pod connected, keeps the work in the browser only', async () => {
        expect(await client.save(work)).toEqual({status: 'saved-locally'});

        expect(statuses).toEqual([{status: 'saving-locally', kept: false}, {status: 'saved-locally', kept: true}]);
        expect(overwriteFile).not.toHaveBeenCalled();
        expect(await restore()).toMatchObject({title: work.title});
    });

    test('with a Pod connected, writes the content then meta.ttl to a container named by a new UUID', async () => {
        connect();

        const result = await client.save(work);

        const [contentUrl, metaUrl] = writtenUrls();
        const workUrl = contentUrl.replace(/content\.sb3$/, '');
        expect(workUrl.slice(`${podUrl}solid-blocks/`.length, -1)).toMatch(uuidPattern);
        expect(contentUrl).toBe(`${workUrl}content.sb3`);
        expect(metaUrl).toBe(`${workUrl}meta.ttl`);
        expect(overwriteFile).toHaveBeenCalledWith(contentUrl, work.data, {contentType: 'application/x.scratch.sb3', fetch: sessionFetch});
        expect(overwriteFile).toHaveBeenCalledWith(metaUrl, expect.any(Blob), {contentType: 'text/turtle', fetch: sessionFetch});
        expect(await writtenText('meta.ttl')).toContain(`<${workUrl}> a <https://example.org/work#Poem>`);
        expect(await writtenText('meta.ttl')).toContain('schema:genre <http://www.wikidata.org/entity/Q37707>');
        expect(result).toEqual({status: 'saved-to-pod'});
        expect(statuses).toEqual([{status: 'saving-to-pod', kept: false}, {status: 'saved-to-pod', kept: true}]);
    });

    test('replaces the same work on every save, whatever its title', async () => {
        connect();

        await client.save(work);
        await client.save({title: 'A frog jumps', data: new Blob(['A frog jumps'])});

        const [first, , second] = writtenUrls();
        expect(second).toBe(first);
        expect(await writtenText('meta.ttl')).toContain('schema:name "Cat chases mouse"');
        expect(writtenUrls()[3]).toBe(writtenUrls()[1]);
    });

    test('saves in the container the type index gives, looking for it only on the first save', async () => {
        mocked(findWorksContainer).mockResolvedValueOnce(`${podUrl}poems/`);
        connect();

        await client.save(work);
        await client.save(work);

        expect(findWorksContainer).toHaveBeenCalledTimes(1);
        expect(findWorksContainer).toHaveBeenCalledWith(expect.objectContaining(
            {webId, podUrl, containerName: 'solid-blocks', workClass: 'https://example.org/work#Poem'}));
        expect(writtenUrls().every(url => url.startsWith(`${podUrl}poems/`))).toBe(true);
    });

    test('fails with network-failed, writing nothing, when the Pod can\'t be reached to find the container', async () => {
        mocked(findWorksContainer).mockRejectedValueOnce(new TypeError('Failed to fetch'));
        connect();

        expect(await client.save(work)).toMatchObject({status: 'failed', code: 'network-failed', params: {url: podUrl}});
        expect(overwriteFile).not.toHaveBeenCalled();
    });

    test('keeps saving to the same work after a save before the Pod was connected', async () => {
        await client.save(work);
        connect();

        const result = await client.save(work);

        const {id} = (await getRecord<{id: string}>(database, 'current-work'))!;
        expect(result).toEqual({status: 'saved-to-pod'});
        expect(writtenUrls()[0]).toBe(`${podUrl}solid-blocks/${id}/content.sb3`);
    });

    test('logs in again with the connected WebID when there is no session, keeping the work', async () => {
        connect();
        setSession(false);

        expect(await client.save(work)).toEqual({status: 'logging-in'});

        expect(overwriteFile).not.toHaveBeenCalled();
        expect(getSolidDataset).toHaveBeenCalledWith(webId, {fetch: expect.any(Function)});
        expect(await getRecord(database, 'pending-login')).toEqual({webId});
        expect(await getRecord(database, 'current-work')).toMatchObject({title: work.title});
        expect(statuses.at(-1)).toEqual({status: 'logging-in', kept: true});
        expect(leavePageFor).toHaveBeenCalledWith(providerUrl);
    });

    test('logs in again when the Pod rejects the session\'s token', async () => {
        connect();
        mocked(overwriteFile).mockRejectedValue(fetchError(401));

        expect(await client.save(work)).toEqual({status: 'logging-in'});
        expect(leavePageFor).toHaveBeenCalledWith(providerUrl);
    });

    test('reports why when the connected WebID can no longer log in, keeping the work in the browser', async () => {
        connect();
        setSession(false);
        mocked(getSolidDataset).mockRejectedValue(fetchError(401));

        const result = await client.save(work);

        expect(result).toMatchObject({status: 'failed', code: 'profile-unreadable', params: {webId, status: 401}});
        expect(statuses.at(-1)).toEqual({...result, kept: false});
        expect(await getRecord(database, 'current-work')).toMatchObject({title: work.title});
        expect(latest().pod).toEqual({status: 'connected', webId});
        expect(leavePageFor).not.toHaveBeenCalled();
    });

    test('reports a failure to write to the Pod, other than a lapsed session, without logging in', async () => {
        connect();
        mocked(overwriteFile).mockRejectedValue(fetchError(403));

        const result = await client.save(work);

        const [contentUrl] = writtenUrls();
        expect(result).toMatchObject({status: 'failed', code: 'pod-write-refused', params: {url: contentUrl, status: 403}});
        expect(login).not.toHaveBeenCalled();
        expect(logger.error).toHaveBeenCalled();
    });

    test('logs in again when the profile read with the session rejects its token', async () => {
        connect();
        mocked(getPodUrlAll).mockRejectedValue(fetchError(401));

        expect(await client.save(work)).toEqual({status: 'logging-in'});
    });

    test('reports network-failed when the Pod cannot be reached', async () => {
        connect();
        mocked(overwriteFile).mockRejectedValue(networkFailure());

        const result = await client.save(work);

        expect(result).toMatchObject({status: 'failed', code: 'network-failed', params: {url: writtenUrls()[0]}});
        expect(await getRecord(database, 'current-work')).toMatchObject({title: work.title});
    });

    test('reports no-pod-storage when the profile lists no Pod', async () => {
        connect();
        mocked(getPodUrlAll).mockResolvedValue([]);

        expect(await client.save(work)).toMatchObject({status: 'failed', code: 'no-pod-storage', params: {webId}});
    });

    test('reports browser-storage-failed, without trying the Pod, when the work cannot be kept in the browser', async () => {
        connect();
        blockIndexedDb();

        const result = await client.save(work);

        expect(result).toMatchObject({status: 'failed', code: 'browser-storage-failed', params: {}});
        expect(statuses).toEqual([{status: 'saving-to-pod', kept: false}, {...result, kept: false}]);
        expect(overwriteFile).not.toHaveBeenCalled();
    });
});

describe('disconnectPod', () => {
    test('ends the session and forgets the WebID and the current work', async () => {
        connect();
        await client.save(work);
        await putRecord(database, 'pending-login', {webId});

        await client.disconnectPod();

        expect(sessionLogout).toHaveBeenCalledOnce();
        expect(latest()).toEqual({pod: {status: 'not-connected'}, work: {status: 'none', kept: false}});
        expect(states.at(-1)).toEqual(latest());
        expect(await getRecord(database, 'current-work')).toBeNull();
        expect(await getRecord(database, 'pending-login')).toBeNull();
    });

    test('so the next save starts a new work, kept in the browser only', async () => {
        await client.save(work);
        const before = await getRecord<{id: string}>(database, 'current-work');

        await client.disconnectPod();
        expect(await client.save(work)).toEqual({status: 'saved-locally'});

        const after = await getRecord<{id: string}>(database, 'current-work');
        expect(after?.id).not.toBe(before?.id);
    });

    test('forgets a failure to connect', async () => {
        await client.connectPod('asdf');

        await client.disconnectPod();

        expect(latest().pod).toEqual({status: 'not-connected'});
    });

    test('forgets a login it left for', async () => {
        await client.connectPod(webId);
        await client.disconnectPod();
        backFromLogin();
        load();
        await restore();

        expect(states[0].pod).toEqual({status: 'not-connected'});
    });

    test('forgets the WebID and the work even when the session cannot be ended', async () => {
        connect();
        await client.save(work);
        const cause = new Error('storage blocked');
        sessionLogout.mockRejectedValue(cause);

        await expect(client.disconnectPod()).resolves.toBeUndefined();

        expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('disconnectPod'), cause);

        expect(latest().pod).toEqual({status: 'not-connected'});
        expect(await getRecord(database, 'current-work')).toBeNull();
    });

    test('still forgets the WebID and ends the session when the work cannot be removed', async () => {
        connect();
        blockIndexedDb();

        await expect(client.disconnectPod()).resolves.toBeUndefined();

        expect(logger.error).toHaveBeenCalled();

        expect(latest().pod).toEqual({status: 'not-connected'});
        expect(sessionLogout).toHaveBeenCalledOnce();
    });
});

describe('resumeSession', () => {
    test('restores the previous session, so later saves need no login', async () => {
        await client.resumeSession();

        expect(handleIncomingRedirect).toHaveBeenCalledWith({restorePreviousSession: true});
    });

    test('restores no work on a first visit, and changes nothing', async () => {
        expect(await restore()).toBeNull();

        expect(latest()).toEqual({pod: {status: 'not-connected'}, work: {status: 'none', kept: false}});
    });

    test('restores the work saved last in this browser, saying it is kept there', async () => {
        await client.save(work);
        load();

        expect((await restore())?.title).toBe(work.title);
        expect(statuses).toEqual([{status: 'saved-locally', kept: true}]);
    });

    test('says the work is kept before restoring it, then waits for it to be restored before going on', async () => {
        await client.save(work);
        load();
        const order: string[] = [];
        mocked(handleIncomingRedirect).mockImplementation(async () => {
            order.push('session');
            return {isLoggedIn: false} as never;
        });

        await client.resumeSession(async () => {
            order.push(`restoring, ${latest().work.status}`);
            await Promise.resolve();
            order.push('restored');
        });

        expect(order).toEqual(['restoring, saved-locally', 'restored', 'session']);
    });

    test('restores the work while a login is still being finished', async () => {
        await client.save(work);
        await client.connectPod(webId);
        backFromLogin();
        load();
        mocked(handleIncomingRedirect).mockReturnValue(new Promise(() => {}));
        let restored: Work | null = null;

        void client.resumeSession(work => {
            restored = work;
        });

        await vi.waitFor(() => expect(restored).toMatchObject({title: work.title}));
        expect(latest().pod).toEqual({status: 'connecting', webId});
    });

    test('says the work is in the Pod when its last save reached it', async () => {
        connect();
        const saved = await client.save(work);
        load();

        await restore();

        expect(saved.status).toBe('saved-to-pod');
        expect(latest().work).toEqual({...saved, kept: true});
    });

    test('says the work is only kept in the browser when its last save did not reach the Pod, though an earlier one did', async () => {
        connect();
        await client.save(work);
        mocked(overwriteFile).mockRejectedValue(fetchError(403));
        await client.save({...work, title: 'A frog jumps in'});
        load();

        expect((await restore())?.title).toBe('A frog jumps in');
        expect(latest().work).toEqual({status: 'saved-locally', kept: true});
    });

    test('says the work is not in a Pod when none is connected, even if it was once', async () => {
        connect();
        await client.save(work);
        window.localStorage.clear();
        load();

        await restore();

        expect(latest().work).toEqual({status: 'saved-locally', kept: true});
    });

    test('still reports a save to the Pod when the browser will not record it, saying only that the work is not known to be there', async () => {
        connect();
        // The browser stops letting the client use IndexedDB while the work is written to the Pod, once it's kept there.
        let blocked: ReturnType<typeof blockIndexedDb> | undefined;
        mocked(overwriteFile).mockImplementation(async () => {
            blocked ??= blockIndexedDb();
            return {} as never;
        });

        expect((await client.save(work)).status).toBe('saved-to-pod');
        blocked!.mockRestore();
        load();
        await restore();
        expect(latest().work).toEqual({status: 'saved-locally', kept: true});
        expect(logger.error).toHaveBeenCalledWith('save: failed to record that the work is in the Pod', expect.anything());
    });

    test('reports browser-storage-failed as the work\'s state when the current work cannot be read', async () => {
        blockIndexedDb();

        expect(await restore()).toBeNull();

        expect(latest().work).toMatchObject({status: 'failed', kept: false, code: 'browser-storage-failed'});
        expect(logger.error).toHaveBeenCalled();
    });

    test('logs a session that cannot be restored, and carries on, when not returning from a login', async () => {
        connect();
        await client.save(work);
        mocked(handleIncomingRedirect).mockRejectedValue(new Error('refresh token rejected'));
        load();

        expect((await restore())?.title).toBe(work.title);
        expect(latest().pod).toEqual({status: 'connected', webId});
        expect(logger.error).toHaveBeenCalled();
    });

    test('leaves a pending login alone when not returning from a login', async () => {
        await putRecord(database, 'pending-login', {webId});

        await restore();

        expect(await getRecord(database, 'pending-login')).toEqual({webId});
        expect(pods).toEqual([]);
    });

    test('connects nothing when returning from a login it did not start', async () => {
        backFromLogin();
        load();
        mocked(handleIncomingRedirect).mockResolvedValue({isLoggedIn: true} as never);

        await restore();

        expect(latest().pod).toEqual({status: 'not-connected'});
    });

    test('connects the Pod and then writes the current work to it, after a login it left for', async () => {
        await client.connectPod(webId, work);
        backFromLogin();
        load();
        mocked(handleIncomingRedirect).mockResolvedValue({isLoggedIn: true} as never);

        expect((await restore())?.title).toBe(work.title);

        const {id} = (await getRecord<{id: string}>(database, 'current-work'))!;
        // The Pod connects before the work starts on its way there, and the work is kept in the browser meanwhile.
        expect(states.map(({pod, work}) => [pod.status, work.status])).toEqual([
            ['connecting', 'saved-locally'],
            ['connected', 'saved-locally'],
            ['connected', 'saving-to-pod'],
            ['connected', 'saved-to-pod']
        ]);
        expect(latest()).toEqual({pod: {status: 'connected', webId}, work: {status: 'saved-to-pod', kept: true}});
        expect(writtenUrls()).toEqual([`${podUrl}solid-blocks/${id}/content.sb3`, `${podUrl}solid-blocks/${id}/meta.ttl`]);
        expect(await getRecord(database, 'pending-login')).toBeNull();
    });

    test('connects the Pod with nothing to write when there is no current work', async () => {
        await client.connectPod(webId);
        backFromLogin();
        load();
        mocked(handleIncomingRedirect).mockResolvedValue({isLoggedIn: true} as never);

        expect(await restore()).toBeNull();

        expect(latest()).toEqual({pod: {status: 'connected', webId}, work: {status: 'none', kept: false}});
        expect(overwriteFile).not.toHaveBeenCalled();
    });

    test('says the Pod is connected once the page has come back from logging in again for a lapsed session', async () => {
        connect();
        setSession(false);
        await client.save(work);
        backFromLogin();
        load();
        setSession(true);
        mocked(handleIncomingRedirect).mockResolvedValue({isLoggedIn: true} as never);

        await restore();

        expect(states[0].pod).toEqual({status: 'connecting', webId});
        expect(latest()).toMatchObject({pod: {status: 'connected', webId}, work: {status: 'saved-to-pod', kept: true}});
    });

    test('stays connected, saying why in the work\'s state, when the work cannot be written after the login', async () => {
        await client.connectPod(webId, work);
        backFromLogin();
        load();
        mocked(handleIncomingRedirect).mockResolvedValue({isLoggedIn: true} as never);
        mocked(overwriteFile).mockRejectedValue(fetchError(401));

        await restore();

        expect(latest()).toMatchObject({
            pod: {status: 'connected', webId},
            work: {status: 'failed', kept: false, code: 'pod-write-refused', params: {status: 401}}
        });
        expect(login).toHaveBeenCalledOnce();
    });

    test('does not connect, failing with login-failed, when the library cannot finish the login', async () => {
        await client.connectPod(webId);
        backFromLogin();
        load();
        mocked(handleIncomingRedirect).mockRejectedValue(new Error('token request failed'));

        await restore();

        expect(latest().pod).toMatchObject({status: 'failed', webId, failure: {code: 'login-failed', params: {webId}}});
    });

    test('does not connect or write, failing with browser-storage-failed, when the WebID cannot be remembered', async () => {
        await client.connectPod(webId, work);
        backFromLogin();
        load();
        mocked(handleIncomingRedirect).mockResolvedValue({isLoggedIn: true} as never);
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new DOMException('quota exceeded', 'QuotaExceededError');
        });

        expect((await restore())?.title).toBe(work.title);

        expect(latest()).toMatchObject({
            pod: {status: 'failed', webId, failure: {code: 'browser-storage-failed'}},
            work: {status: 'saved-locally', kept: true}
        });
        expect(overwriteFile).not.toHaveBeenCalled();
    });

    test('does not connect when the login was not completed, still restoring the work', async () => {
        await client.connectPod(webId, work);
        setSearch('?error=access_denied&state=xyz');
        load();
        mocked(handleIncomingRedirect).mockResolvedValue({isLoggedIn: false} as never);

        expect((await restore())?.title).toBe(work.title);

        expect(pods).toEqual([
            {status: 'failed', webId, failure: expect.objectContaining({code: 'login-not-completed'})}
        ]);
        expect(latest().work).toEqual({status: 'saved-locally', kept: true});
    });

    test('fails to connect, with browser-storage-failed, when the login it returned from cannot be read', async () => {
        await client.connectPod(webId);
        backFromLogin();
        load();
        mocked(handleIncomingRedirect).mockResolvedValue({isLoggedIn: true} as never);
        // The work is read first, and then the browser stops letting the client in.
        mocked(handleIncomingRedirect).mockImplementation(async () => {
            blockIndexedDb();
            return {isLoggedIn: true} as never;
        });

        await restore();

        expect(latest().pod).toMatchObject({status: 'failed', webId, failure: {code: 'browser-storage-failed'}});
    });

    test('logs an error from restoreWork, and still finishes the login and writes the work to the Pod', async () => {
        await client.connectPod(webId, work);
        backFromLogin();
        load();
        mocked(handleIncomingRedirect).mockResolvedValue({isLoggedIn: true} as never);
        const thrown = new Error('the editor could not show it');

        await expect(client.resumeSession(() => Promise.reject(thrown))).resolves.toBeUndefined();

        expect(logger.error).toHaveBeenCalledWith('resumeSession: restoreWork threw', thrown);
        expect(latest()).toEqual({pod: {status: 'connected', webId}, work: {status: 'saved-to-pod', kept: true}});
    });

    test('finishes a login only once', async () => {
        await client.connectPod(webId);
        backFromLogin();
        load();
        mocked(handleIncomingRedirect).mockResolvedValue({isLoggedIn: true} as never);
        await restore();
        load();

        await restore();

        expect(pods).toEqual([]);
        expect(latest().pod).toEqual({status: 'connected', webId});
    });

    test('keeps each container\'s work apart, in the same browser', async () => {
        await client.save(work);
        client = createClient(identity, {...options, containerName: 'other'});

        expect(await restore()).toBeNull();
    });
});

describe('onStateChange', () => {
    test('logs an error from the handler, and the save goes on', async () => {
        connect();
        const thrown = new Error('the app could not show it');
        client.onStateChange = () => {
            throw thrown;
        };

        expect(await client.save(work)).toEqual({status: 'saved-to-pod'});

        expect(logger.error).toHaveBeenCalledWith('onStateChange: the app\'s handler threw', thrown);
        expect(writtenUrls()).toHaveLength(2);
    });
});
