import type {IncomingMessage, ServerResponse} from 'node:http';

import type {Connect, PreviewServer, ViteDevServer} from 'vite';

import {solidClientId} from '../src/vite';

const identity = {clientName: 'Solid Blocks'};

/** The middleware the plugin adds to a server with the given `https` setting. */
const middlewareOf = (
    hook: 'configureServer' | 'configurePreviewServer',
    https = false,
    plugin = solidClientId(identity)
): Connect.NextHandleFunction => {
    let added: Connect.NextHandleFunction | undefined;
    const server = {
        config: {server: {https}, preview: {https}},
        middlewares: {use: (handler: Connect.NextHandleFunction) => (added = handler)}
    };
    (plugin[hook] as (server: ViteDevServer & PreviewServer) => void)(server as never);
    if (!added) throw new Error(`${hook} added no middleware`);
    return added;
};

/** Asks the middleware for `url`, as the browser at `host` would. */
const request = (middleware: Connect.NextHandleFunction, url: string, host = 'localhost:8602') => {
    const headers: Record<string, string> = {};
    let body = '';
    const next = vi.fn();
    const res = {
        setHeader: (name: string, value: string) => (headers[name] = value),
        end: (text: string) => (body = text)
    };
    middleware({url, headers: {host}} as IncomingMessage, res as unknown as ServerResponse, next);
    return {headers, json: body ? JSON.parse(body) : null, next};
};

describe('solidClientId', () => {
    test('serves the document from the dev server, naming the host and port it was asked at', () => {
        const {headers, json} = request(middlewareOf('configureServer'), '/solid-client-id.jsonld', '192.168.1.5:8602');

        expect(headers['Content-Type']).toBe('application/ld+json');
        expect(json).toMatchObject({
            client_id: 'http://192.168.1.5:8602/solid-client-id.jsonld',
            client_name: 'Solid Blocks',
            redirect_uris: ['http://192.168.1.5:8602/']
        });
    });

    test('names the redirect page the identity gives', () => {
        const middleware = middlewareOf('configureServer', false, solidClientId({...identity, redirectPath: '/editor'}));

        expect(request(middleware, '/solid-client-id.jsonld').json.redirect_uris).toEqual(['http://localhost:8602/editor']);
    });

    test('names https addresses when the server is served over https', () => {
        const {json} = request(middlewareOf('configurePreviewServer', true), '/solid-client-id.jsonld');

        expect(json.client_id).toBe('https://localhost:8602/solid-client-id.jsonld');
    });

    test('passes on every other request', () => {
        const {json, next} = request(middlewareOf('configureServer'), '/');

        expect(json).toBeNull();
        expect(next).toHaveBeenCalled();
    });

    test('writes the document for the site\'s address into the build', () => {
        const emitFile = vi.fn();
        const plugin = solidClientId(identity, {siteUrl: 'https://solid-blocks.example'});

        (plugin.generateBundle as (this: unknown) => void).call({emitFile, warn: vi.fn()});

        const [{fileName, source}] = emitFile.mock.calls[0];
        expect(fileName).toBe('solid-client-id.jsonld');
        expect(JSON.parse(source)).toMatchObject({
            client_id: 'https://solid-blocks.example/solid-client-id.jsonld',
            redirect_uris: ['https://solid-blocks.example/']
        });
    });

    test('warns, and writes nothing, when building without the site\'s address', () => {
        const emitFile = vi.fn();
        const warn = vi.fn();

        (solidClientId(identity).generateBundle as (this: unknown) => void).call({emitFile, warn});

        expect(emitFile).not.toHaveBeenCalled();
        expect(warn).toHaveBeenCalled();
    });
});
