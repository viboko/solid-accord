/**
 * Reading what's in a Pod as it is now, not as the browser last saw it.
 */

/**
 * `fetch`, made to check with the server every time (`cache: 'no-cache'`), for reads that decide what happens next. A
 * Pod's answers usually say nothing about caching, so a browser may reuse an answer it already has, for a while it
 * guesses from how long ago the document last changed. Something that changed in the meantime, in another tab, on
 * another device or by another app, would then be missed. Checking costs little: if nothing has changed, the server
 * answers that it hasn't, without sending the document again.
 * @param fetch - the `fetch` to use, such as a session's, which is logged in to the Pod
 */
export const freshFetch = (fetch: typeof globalThis.fetch): typeof globalThis.fetch =>
    (input, init) => fetch(input, {...init, cache: 'no-cache'});
