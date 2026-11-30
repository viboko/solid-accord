/** Sends the browser to `url`, leaving the page. It has a module of its own so tests can stand in for it. */
export const leavePageFor = (url: string): void => {
    window.location.href = url;
};
