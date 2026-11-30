import {Parser} from 'n3';

import {findWorksContainer, TYPE_INDEX_TERMS} from '../src/type-index';

const POD = 'https://pod.example/alex/';
const WEB_ID = `${POD}profile/card#me`;
const PROFILE = `${POD}profile/card`;
const WORK_CLASS = 'https://schema.org/SoftwareSourceCode';
const WORK_SHAPE = 'https://solid-accord.viboko.dev/ns/shapes/work/v1.ttl#WorkV1';

/**
 * A pretend Pod, as a server would answer: documents in Turtle, containers listing what's in them, `If-None-Match: *`
 * on PUT, and SPARQL `INSERT DATA` on PATCH. It records each request, with its cache mode.
 */
const pretendPod = (documents: Record<string, string>) => {
    const docs = new Map(Object.entries(documents));
    const requests: {method: string, url: string, cache?: RequestCache}[] = [];
    const refuse = new Map<string, number>();
    const exists = (url: string) => docs.has(url) || [...docs.keys()].some(key => key !== url && key.startsWith(url));
    const listing = (url: string) => {
        const children = new Set([...docs.keys()].filter(key => key.startsWith(url) && key !== url)
            .map(key => url + key.slice(url.length).split('/')[0] + (key.slice(url.length).includes('/') ? '/' : '')));
        return [...children].map(child => `<${url}> <http://www.w3.org/ns/ldp#contains> <${child}>.`).join('\n');
    };
    const respond = (status: number, url: string, body?: string) => {
        const response = new Response(body, {status, headers: {'content-type': 'text/turtle'}});
        Object.defineProperty(response, 'url', {value: url});
        return response;
    };
    const fetch = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
        const url = String(input);
        const method = init.method ?? 'GET';
        requests.push({method, url, cache: init.cache});
        const refused = refuse.get(`${method} ${url}`);
        if (refused) return respond(refused, url);
        if (method === 'GET' || method === 'HEAD') {
            if (!exists(url)) return respond(404, url);
            const body = url.endsWith('/') ? listing(url) : docs.get(url)!;
            return respond(200, url, method === 'HEAD' ? undefined : body);
        }
        if (method === 'PUT') {
            if (new Headers(init.headers).get('if-none-match') === '*' && exists(url)) return respond(412, url);
            docs.set(url, String(init.body));
            return respond(201, url);
        }
        if (method === 'PATCH') {
            const inserted = /INSERT DATA \{([\s\S]*)\}/.exec(String(init.body))![1];
            docs.set(url, `${docs.get(url) ?? ''}\n${inserted}`);
            return respond(205, url);
        }
        return respond(405, url);
    }) as unknown as typeof globalThis.fetch & ReturnType<typeof vi.fn>;

    /** The objects of `predicate` in the document at `url`. */
    const objects = (url: string, predicate: string) => new Parser({baseIRI: url}).parse(docs.get(url) ?? '')
        .filter(quad => quad.predicate.value === predicate).map(quad => quad.object.value);
    return {fetch, docs, requests, refuse, objects};
};

const PROFILE_DOC = `<#me> <http://www.w3.org/ns/pim/space#storage> <../>.`;

/** A work's meta.ttl, as Solid Accord writes it, for a work of `type`. */
const workMeta = (work: string, type = WORK_CLASS) =>
    `<${work}> a <${type}>; <http://purl.org/dc/terms/conformsTo> <${WORK_SHAPE}>; <https://schema.org/name> "Hippo walk".`;

const find = (pod: ReturnType<typeof pretendPod>, logger = {error: vi.fn()}) =>
    findWorksContainer({webId: WEB_ID, podUrl: POD, containerName: 'solid-blocks', workClass: WORK_CLASS, fetch: pod.fetch, logger});

/** The containers the private type index registers for the work class. */
const registered = (pod: ReturnType<typeof pretendPod>) => {
    const [preferences] = pod.objects(PROFILE, TYPE_INDEX_TERMS.preferencesFile);
    const [index] = pod.objects(preferences, TYPE_INDEX_TERMS.privateTypeIndex);
    return pod.objects(index, TYPE_INDEX_TERMS.instanceContainer);
};

describe('findWorksContainer', () => {
    it('makes a private type index in a Pod with none, and registers the container it would like', async () => {
        const pod = pretendPod({[PROFILE]: PROFILE_DOC});

        expect(await find(pod)).toBe(`${POD}solid-blocks/`);

        const [preferences] = pod.objects(PROFILE, TYPE_INDEX_TERMS.preferencesFile);
        expect(preferences).toBe(`${POD}settings/prefs.ttl`);
        expect(pod.objects(preferences, TYPE_INDEX_TERMS.privateTypeIndex)).toEqual([`${POD}settings/privateTypeIndex.ttl`]);
        expect(pod.objects(`${POD}settings/privateTypeIndex.ttl`, TYPE_INDEX_TERMS.forClass)).toEqual([WORK_CLASS]);
        expect(registered(pod)).toEqual([`${POD}solid-blocks/`]);
    });

    it('finds it again through the registration, registering nothing more', async () => {
        const pod = pretendPod({[PROFILE]: PROFILE_DOC});
        await find(pod);
        const writes = pod.requests.filter(({method}) => method !== 'GET' && method !== 'HEAD').length;

        expect(await find(pod)).toBe(`${POD}solid-blocks/`);
        expect(pod.requests.filter(({method}) => method !== 'GET' && method !== 'HEAD')).toHaveLength(writes);
    });

    it('uses the container registered for the class, whatever it\'s called', async () => {
        const pod = pretendPod({
            [PROFILE]: `${PROFILE_DOC}\n<#me> <${TYPE_INDEX_TERMS.preferencesFile}> <../settings/prefs.ttl>.`,
            [`${POD}settings/prefs.ttl`]: `<${WEB_ID}> <${TYPE_INDEX_TERMS.privateTypeIndex}> <index.ttl>.`,
            [`${POD}settings/index.ttl`]:
                `<#r> <${TYPE_INDEX_TERMS.forClass}> <${WORK_CLASS}>; <${TYPE_INDEX_TERMS.instanceContainer}> <../scratch/>.`
        });

        expect(await find(pod)).toBe(`${POD}scratch/`);
    });

    it('leaves alone a container of that name that holds something else, and registers the next name', async () => {
        const pod = pretendPod({[PROFILE]: PROFILE_DOC, [`${POD}solid-blocks/notes.txt`]: 'Not a work'});

        expect(await find(pod)).toBe(`${POD}solid-blocks-2/`);
        expect(registered(pod)).toEqual([`${POD}solid-blocks-2/`]);
    });

    it('leaves alone a container of that name holding works of another kind', async () => {
        const work = `${POD}solid-blocks/abc/`;
        const pod = pretendPod({[PROFILE]: PROFILE_DOC, [`${work}meta.ttl`]: workMeta(work, 'https://schema.org/Photograph')});

        expect(await find(pod)).toBe(`${POD}solid-blocks-2/`);
    });

    it('takes over a container of that name holding works of this kind, saved before there was a registration', async () => {
        const work = `${POD}solid-blocks/abc/`;
        const pod = pretendPod({[PROFILE]: PROFILE_DOC, [`${work}meta.ttl`]: workMeta(work)});

        expect(await find(pod)).toBe(`${POD}solid-blocks/`);
        expect(registered(pod)).toEqual([`${POD}solid-blocks/`]);
    });

    it('never replaces a preferences file or a type index that\'s there but not linked', async () => {
        const pod = pretendPod({
            [PROFILE]: PROFILE_DOC,
            [`${POD}settings/prefs.ttl`]: '<#something> <#else> <#entirely>.',
            [`${POD}settings/privateTypeIndex.ttl`]: '<#another> <#app> <#thing>.'
        });

        await find(pod);

        expect(pod.docs.get(`${POD}settings/prefs.ttl`)).toBe('<#something> <#else> <#entirely>.');
        expect(pod.docs.get(`${POD}settings/privateTypeIndex.ttl`)).toBe('<#another> <#app> <#thing>.');
        expect(registered(pod)).toEqual([`${POD}solid-blocks/`]);
    });

    it('chooses the same container without registering it, when the profile can\'t be changed', async () => {
        const pod = pretendPod({[PROFILE]: PROFILE_DOC, [`${POD}solid-blocks/notes.txt`]: 'Not a work'});
        pod.refuse.set(`PATCH ${PROFILE}`, 403);
        const logger = {error: vi.fn()};

        expect(await find(pod, logger)).toBe(`${POD}solid-blocks-2/`);
        expect(logger.error).toHaveBeenCalled();
    });

    it('fails as a lapsed session, so the save logs in again', async () => {
        const pod = pretendPod({[PROFILE]: PROFILE_DOC});
        pod.refuse.set(`PUT ${POD}settings/privateTypeIndex.ttl`, 401);

        await expect(find(pod)).rejects.toMatchObject({code: 'pod-write-refused', params: {status: 401}});
    });

    it('ignores a registration for a container in another Pod', async () => {
        const pod = pretendPod({
            [PROFILE]: `${PROFILE_DOC}\n<#me> <${TYPE_INDEX_TERMS.privateTypeIndex}> <../settings/index.ttl>.`,
            [`${POD}settings/index.ttl`]: `<#r> <${TYPE_INDEX_TERMS.forClass}> <${WORK_CLASS}>; ` +
                `<${TYPE_INDEX_TERMS.instanceContainer}> <https://elsewhere.example/scratch/>.`
        });

        expect(await find(pod)).toBe(`${POD}solid-blocks/`);
    });

    it('asks the Pod afresh for everything it reads', async () => {
        const pod = pretendPod({[PROFILE]: PROFILE_DOC, [`${POD}solid-blocks/notes.txt`]: 'Not a work'});
        await find(pod);

        const reads = pod.requests.filter(({method}) => method === 'GET' || method === 'HEAD');
        expect(reads.length).toBeGreaterThan(0);
        expect(reads.every(({cache}) => cache === 'no-cache')).toBe(true);
    });
});
