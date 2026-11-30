import {clientIdDocument, clientUrls} from '../src/client-id';

describe('clientIdDocument', () => {
    const doc = clientIdDocument({
        clientId: 'http://localhost:8601/solid-client-id.jsonld',
        clientName: 'Scratch',
        redirectUris: ['http://localhost:8601/solid-save.html']
    });

    test('names its own URL as the client ID, as Solid-OIDC requires', () => {
        expect(doc.client_id).toBe('http://localhost:8601/solid-client-id.jsonld');
    });

    test('allows redirects back to the given pages only', () => {
        expect(doc.redirect_uris).toEqual(['http://localhost:8601/solid-save.html']);
    });

    test('asks for the webid scope, which Solid-OIDC requires', () => {
        expect(doc.scope.split(' ')).toEqual(expect.arrayContaining(['openid', 'webid']));
    });

    test('is a public client, with no secret to authenticate with', () => {
        expect(doc.token_endpoint_auth_method).toBe('none');
    });
});

describe('clientUrls', () => {
    test('serves the document from the same path for every app, and sends the user back to the app\'s root', () => {
        expect(clientUrls({clientName: 'Solid Blocks'}, 'https://solid-blocks.example')).toEqual({
            clientId: 'https://solid-blocks.example/solid-client-id.jsonld',
            redirectUrl: 'https://solid-blocks.example/'
        });
    });

    test('sends the user back to the page the identity names', () => {
        expect(clientUrls({clientName: 'Solid Blocks', redirectPath: '/editor'}, 'http://localhost:8602').redirectUrl)
            .toBe('http://localhost:8602/editor');
    });
});
