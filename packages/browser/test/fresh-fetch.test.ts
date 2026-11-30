import {freshFetch} from '../src/fresh-fetch';

describe('freshFetch', () => {
    it('asks the server every time, keeping the rest of the request as it was', async () => {
        const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response('ok'));
        await freshFetch(fetch)('https://pod.example/alex/', {method: 'HEAD', headers: {accept: 'text/turtle'}});
        expect(fetch).toHaveBeenCalledWith('https://pod.example/alex/',
            {method: 'HEAD', headers: {accept: 'text/turtle'}, cache: 'no-cache'});
    });

    it('asks the server every time for a request with nothing else set', async () => {
        const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response('ok'));
        await freshFetch(fetch)('https://pod.example/alex/profile/card');
        expect(fetch).toHaveBeenCalledWith('https://pod.example/alex/profile/card', {cache: 'no-cache'});
    });
});
