/**
 * A Save button for an app that saves to a Solid Pod: a split button, whose left half saves and whose right half says
 * where saves go.
 *
 * The left half saves, always: in the browser, and to the Pod when one is connected. Its label always says Save, and
 * the icon beside it tells the state: a spinner while saving, a tick once saved, an alert if it failed. The right half
 * shows where saves go, this computer or the Pod, with a spinner while a Pod is being connected, and opens a panel to
 * connect a Pod, or to see where saves go and, from a menu, disconnect it, which is rarely wanted. The button alone
 * shows the state: what it says in words, such as "Saved to your Pod.", is only for screen readers.
 *
 * It imports nothing from Solid Accord, and knows nothing about what's being saved: it calls its `on…` handlers, and
 * is told where things stand with `show`, each time they change. Its state has the same shape as the state of Solid
 * Accord's browser client, failures and all, so an app passes the client's state straight on, and TypeScript checks the
 * two still match where it does. It says everything in English unless the app gives its own words, as `text`.
 *
 * Its look is in `style.css`, which the app imports alongside it, and themes by setting its `--ssb-…` custom
 * properties.
 *
 * @packageDocumentation
 */

import {icon} from './icons';
import {ENGLISH, ERROR_KEYS, type SaveButtonText} from './text';

export {ENGLISH, ERROR_KEYS, type DescribeFailure, type SaveButtonErrorKey, type SaveButtonText} from './text';

/** The kinds of failure the button can describe: the same codes as the failures of Solid Accord's browser client. */
export type SaveButtonFailureCode =
    | 'invalid-web-id'
    | 'profile-unreadable'
    | 'no-oidc-issuer'
    | 'no-pod-storage'
    | 'login-not-completed'
    | 'login-failed'
    | 'pod-write-refused'
    | 'network-failed'
    | 'browser-storage-failed';

/** The details of a failure that its description may mention, such as the address that couldn't be reached. */
export interface SaveButtonFailureParams {
    /** The WebID involved, if any. */
    webId?: string;

    /** The profile, provider or file involved, if any. */
    url?: string;

    /** The HTTP status a server answered with, if any. */
    status?: number;
}

/** A failure, as the client reports it: what kind it was, its details, and an English message for logs. */
export interface SaveButtonFailure {
    status: 'failed';

    /**
     * What kind of failure it was, which decides what the button says. It can be a code the button doesn't know, from
     * a newer client, which it describes in general terms: a new kind of failure in the client isn't a breaking change
     * here.
     */
    code: SaveButtonFailureCode | (string & {});

    /** The details that go with `code`. */
    params: SaveButtonFailureParams;

    /** The client's own description, in English, for developers. The button never says it: it's for logs. */
    message: string;
}

/** Whether saves go to a Pod. */
export type SaveButtonPod =
    | {status: 'not-connected'}

    /** Being connected: the WebID, once given, is being checked, or the page has come back from logging in. */
    | {status: 'connecting', webId: string | null}
    | {status: 'connected', webId: string}

    /** Connecting didn't work, so no Pod is connected, and `failure` says why. */
    | {status: 'failed', webId: string | null, failure: SaveButtonFailure};

/**
 * Where the work is: where its last save got to, or `none` if there's nothing saved; and whether it's kept, so leaving
 * the page loses nothing, as the client says.
 */
export type SaveButtonWork = (
    | {status: 'none'}
    | {status: 'saving-locally'}
    | {status: 'saved-locally'}
    | {status: 'saving-to-pod'}
    | {status: 'saved-to-pod'}

    /** The page is leaving to log in, with the work kept safe in the browser. */
    | {status: 'logging-in'}
    | SaveButtonFailure
) & {
    /** Whether the work is safe, so the button stops saying it has changed since it was saved, until `showUnsaved`. */
    kept: boolean;
};

/** Where things stand, as the button shows it: whether a Pod is connected, and where the current work is. */
export interface SaveButtonState {
    pod: SaveButtonPod;
    work: SaveButtonWork;
}

/** The Save button: the app sets its `on…` handlers, and tells it where things stand with `show`. */
export interface SolidSaveButton {
    /** What Save does. Where it gets to is shown with `show`, so what it resolves to is ignored. */
    onSave: (() => Promise<unknown>) | null;

    /** What Next does, once a WebID is typed in the panel: connecting that Pod. How it goes is shown with `show`. */
    onConnect: ((webId: string) => Promise<unknown>) | null;

    /** What Disconnect does. The button shows it's under way until the promise this returns settles. */
    onDisconnect: (() => Promise<unknown>) | null;

    /**
     * Shows where things stand, each time they change. A save that lands or fails pulses the right half, as one
     * that's already saved as the page loads doesn't, and a Pod that fails to connect opens the WebID form, saying why.
     */
    show (state: SaveButtonState): void;

    /** Says the work has changed since it was saved. */
    showUnsaved (): void;
}

/** What an app can give `createSolidSaveButton`. */
export interface SaveButtonOptions {
    /** The app's own words for any of what the button says, in place of `ENGLISH`'s. */
    text?: Partial<SaveButtonText>;
}

/** The codes of a failure to connect that are about the WebID given, so it's worth asking for it again. */
const WEB_ID_PROBLEMS: ReadonlySet<string> = new Set(['invalid-web-id', 'profile-unreadable', 'no-oidc-issuer']);

const GET_A_POD = 'https://solidproject.org/users/get-a-pod';
const ANIMATION_SAVED = 'ssb-anim--saved';
const ANIMATION_FAILED = 'ssb-anim--failed';

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** Whether `text` could be a WebID: a web address, which the form can tell at once, before anything goes looking. */
const isWebAddress = (text: string) => {
    try {
        return ['https:', 'http:'].includes(new URL(text).protocol);
    } catch {
        return false;
    }
};

/**
 * Where the Pod probably is, to open it: the WebID's address without `profile/card`, as most providers lay Pods out.
 * The profile itself says for sure, but nothing passes that on yet.
 */
const podOf = (webId: string): {label: string, url: string} => {
    try {
        const url = new URL(webId);
        url.hash = '';
        url.pathname = url.pathname.replace(/profile\/card$/, '');
        return {label: `${url.host}${url.pathname}`.replace(/\/$/, ''), url: url.href};
    } catch {
        return {label: webId, url: webId};
    }
};

/** Resolves once the browser has drawn what's been rendered so far: just after the next frame. */
const nextPaint = () => new Promise<void>(resolve => {
    requestAnimationFrame(() => setTimeout(resolve));
});

const isSaving = ({status}: SaveButtonWork) => status === 'saving-locally' || status === 'saving-to-pod';

/**
 * Builds the button in `container`, which it fills.
 * @param options - the app's own words for what the button says, if not English
 */
export const createSolidSaveButton = (container: HTMLElement, {text = {}}: SaveButtonOptions = {}): SolidSaveButton => {
    const TEXT: SaveButtonText = {...ENGLISH, ...text};

    /** What to say about a failure: the words for its code, or `errorUnknown` for a code the button doesn't know. */
    // A code from a newer client than the button knows gets the general words, not the client's message, which is for
    // developers
    const describe = ({code, params}: SaveButtonFailure): string => {
        // Only the lookup's own codes, so a code such as `toString` isn't taken for one.
        const key = Object.hasOwn(ERROR_KEYS, code) ? ERROR_KEYS[code as SaveButtonFailureCode] : 'errorUnknown';
        return TEXT[key](params);
    };

    /** Where things stand, as the app said last. */
    let shown: SaveButtonState = {pod: {status: 'not-connected'}, work: {status: 'none', kept: false}};

    /** What's only the button's own: what's open, what's been typed, and what it remembers between states. */
    const ui = {
        unsaved: false,

        /** Why the last save failed, until another lands: trying again keeps the failure showing meanwhile. */
        error: null as string | null,
        open: false,

        /** Whether the Pod panel's "More" menu, which holds Disconnect, is open. */
        menu: false,

        /**
         * The WebID form in the panel, while it's showing: what's wrong with the WebID typed, or failing that why
         * connecting failed, under it.
         */
        form: null as {webId: string, problem: string | null, failure: string | null} | null,

        /** The WebID given last, to offer again. */
        lastWebId: '',

        /**
         * Whether Disconnect is under way, until `onDisconnect` settles. The app has no state for it, as it's usually
         * over at once, but forgetting the work can take a moment, as when the app starts its editor afresh.
         */
        disconnecting: false
    };
    let animation: string | null = null;

    container.classList.add('solid-save-button');

    const connecting = () => shown.pod.status === 'connecting';

    /** Whether saves go to a Pod, or will once the one being connected is. */
    const toPod = () => shown.pod.status === 'connected' || connecting();
    const webId = () => toPod() && 'webId' in shown.pod ? shown.pod.webId : null;
    const saving = () => isSaving(shown.work);
    const loggingIn = () => shown.work.status === 'logging-in';
    const disconnecting = () => ui.disconnecting;
    const busy = () => saving() || loggingIn() || connecting() || disconnecting();

    /** Saved where saves go: in the Pod with one, in the browser without. */
    const done = () => !ui.unsaved && !ui.error &&
        (shown.work.status === 'saved-to-pod' || shown.work.status === 'saved-locally' && !toPod());
    const failed = () => Boolean(ui.error);
    const working = () => Boolean(ui.form) && connecting();

    const statusText = () => {
        if (connecting()) return TEXT.connecting;
        if (disconnecting()) return TEXT.disconnecting;
        if (loggingIn()) return TEXT.loggingIn;
        if (saving()) return toPod() ? TEXT.savingPod : TEXT.saving;
        if (ui.error) return toPod() ? `${TEXT.failedPod} ${ui.error}` : ui.error;
        if (done()) return toPod() ? TEXT.savedPod : TEXT.savedBrowser;
        if (ui.unsaved) return toPod() ? TEXT.unsaved : `${TEXT.unsaved} ${TEXT.toBrowser}`;
        return toPod() ? TEXT.toPod : TEXT.toBrowser;
    };
    const saveLabel = () => saving() ? TEXT.saving : done() ? TEXT.saved : TEXT.save;
    const saveIcon = () =>
        saving() || loggingIn() ? icon('spin') : done() ? icon('check') : failed() ? icon('alert') : icon('save');
    // While a Pod is being connected or disconnected, it's the right half that spins, as Save does while saving.
    const whereIcon = () => connecting() || disconnecting() ? icon('spin') : toPod() ? icon('pod') : icon('device');
    const whereLabel = () =>
        connecting() ? TEXT.connecting : disconnecting() ? TEXT.disconnecting : toPod() ? TEXT.toPod : TEXT.toBrowser;

    // A failure says why, and nothing more: Save is how to try a save again, and Next a connection.
    const failBox = (message: string, id?: string) => `
        <div class="ssb-failbox" role="alert"${id ? ` id="${id}"` : ''}>
            <p>${icon('alert')}<span>${escapeHtml(message)}</span></p>
        </div>`;

    const webIdForm = () => {
        const form = ui.form!;
        const off = working() ? ' disabled' : '';
        // One message at a time, under the WebID: what's wrong with it, or failing that why connecting failed.
        const message = working() ? null : form.problem ?? form.failure;
        return `<p class="ssb-panel__heading ssb-panel__heading--pod">${icon('pod')}${TEXT.connect}</p>
            <div class="ssb-webid${working() ? ' ssb-webid--working' : ''}">
                <label for="ssb-webid-input">${TEXT.webId}</label>
                <div class="ssb-webid__row">
                    <input id="ssb-webid-input" type="url" inputmode="url" autocomplete="url" spellcheck="false"
                        placeholder="https://…/profile/card#me" value="${escapeHtml(form.webId)}"${working() ? ' readonly' : ''}
                        ${form.problem ? ' aria-invalid="true"' : ''}${message ? ' aria-describedby="ssb-webid-problem"' : ''}>
                    <button type="button" class="ssb-button ssb-button--primary" data-action="next"${off}><span class="ssb-label">${TEXT.next}</span></button>
                </div>
            </div>
            ${message ? failBox(message, 'ssb-webid-problem') : ''}
            <p class="ssb-panel__foot"><span>${TEXT.noPodYet}</span>
                <a href="${GET_A_POD}" target="_blank" rel="noopener">${TEXT.howToGet}</a></p>`;
    };

    // Disconnecting is rarely wanted once a Pod is connected, and it empties the work from this browser, so it's
    // tucked into a menu behind "More" rather than shown as the Pod panel's only button.
    const more = () => `<span class="ssb-more">
            <button type="button" class="ssb-panel__more" data-action="more" aria-haspopup="menu"
                aria-expanded="${ui.menu}" aria-controls="ssb-more-menu" aria-label="${TEXT.more}"
                title="${TEXT.more}">${icon('more')}</button>
            ${ui.menu ? `<span class="ssb-menu" id="ssb-more-menu" role="menu" aria-label="${TEXT.more}">
                <button type="button" class="ssb-menu__item" role="menuitem" data-action="disconnect"${
                    busy() ? ' disabled' : ''}>${icon('disconnect')}<span class="ssb-label">${TEXT.disconnect}</span></button></span>` : ''}
        </span>`;

    const podPanel = () => {
        const id = webId();
        const pod = id ? podOf(id) : null;
        // Saved is the tick in the panel's corner, and unsaved changes its absence, as on the browser's panel.
        const line = ui.error ? failBox(`${TEXT.failedPod} ${ui.error}`) : '';
        return `<p class="ssb-panel__heading ssb-panel__heading--pod">${icon('pod')}${TEXT.panelPod}</p>
            ${pod ? `<div class="ssb-panel__host"><span>${escapeHtml(pod.label)}</span>
                <span class="ssb-panel__tools"><a class="ssb-panel__open" href="${escapeHtml(pod.url)}" target="_blank"
                    rel="noopener" aria-label="${TEXT.openPod}" title="${TEXT.openPod}">${icon('open')}</a>${more()}</span></div>` :
                // Before the Pod is known, as when the browser wouldn't say which is being connected, the menu has a
                // row of its own.
                `<div class="ssb-panel__actions ssb-panel__actions--end">${more()}</div>`}
            ${line}`;
    };

    const browserPanel = () => `<p class="ssb-panel__heading ssb-panel__heading--local">${icon('device')}${TEXT.panelBrowser}</p>
            <p class="ssb-panel__sub">${TEXT.browserSub}</p>
            ${ui.error ? failBox(ui.error) : ''}
            <div class="ssb-panel__actions"><button type="button" class="ssb-button ssb-button--primary"
                data-action="connect"${busy() ? ' disabled' : ''}>${icon('pod')}<span class="ssb-label">${TEXT.connect}</span></button></div>`;

    const panel = () => {
        if (!ui.open) return '';
        const body = ui.form ? webIdForm() : toPod() ? podPanel() : browserPanel();
        // One spinner in the corner for whatever the panel waits on, and one message for a screen reader to match.
        const wait = connecting() ? TEXT.connecting : disconnecting() ? TEXT.disconnecting : loggingIn() ? TEXT.loggingIn : saving() ? TEXT.saving : '';
        // Failing that, a tick in the corner once the work is saved, and nothing while it has changed since.
        const corner = wait ? icon('spin') : !ui.form && done() ? icon('check') : '';
        // The Pod's screens, with Solid's purple in their titles and corners, ring what has focus in the same purple.
        const pod = ui.form || toPod() ? ' ssb-panel--pod' : '';
        return `<div class="ssb-panel${pod}${corner ? ' ssb-panel--corner' : ''}" id="ssb-panel" role="dialog"
                aria-label="${ui.form ? TEXT.connect : toPod() ? TEXT.panelPod : TEXT.panelBrowser}"
                ${wait ? ' aria-busy="true"' : ''}>
            ${corner ? `<span class="ssb-panel__corner" aria-hidden="true">${corner}</span>` : ''}
            <p class="ssb-visually-hidden" role="status">${wait}</p>
            ${body}</div>`;
    };

    const html = () => {
        const where = toPod() ? 'ssb-split__where--pod' : '';
        return `<div class="ssb-anchor">
            <div class="ssb-split">
                <button type="button" class="ssb-split__save${saving() ? ' ssb-split__save--sweep' : ''}"
                    data-action="save" aria-label="${saveLabel()}"${busy() ? ' disabled' : ''}>
                    <span class="ssb-split__slot">${saveIcon()}</span><span class="ssb-label">${TEXT.save}</span></button>
                <button type="button" class="ssb-split__where ${where}${failed() ? ' ssb-split__where--failed' : ''}"
                    data-action="toggle" aria-haspopup="dialog" aria-expanded="${ui.open}"
                    aria-controls="ssb-panel" aria-label="${whereLabel()}">
                    <span class="ssb-split__where-icon">${whereIcon()}${
                        failed() ? '<i class="ssb-split__badge"></i>' : ''}</span>
                    <span class="ssb-split__chevron" aria-hidden="true"></span></button>
            </div>
            ${panel()}
        </div>
        <p class="ssb-status ssb-visually-hidden" role="status">${escapeHtml(statusText())}</p>`;
    };

    let rendered = '';
    const render = () => {
        const next = html();
        // Unchanged markup isn't rebuilt, so an animation under way isn't cut short.
        if (next !== rendered) {
            const active = document.activeElement;
            const focused = active instanceof HTMLElement && container.contains(active) ?
                active.dataset.action ?? active.id : null;
            // The WebID being typed keeps its caret, or its selection, rather than the new field's caret at the start.
            const caret = active instanceof HTMLInputElement ?
                [active.selectionStart, active.selectionEnd, active.selectionDirection] as const : null;
            container.innerHTML = next;
            rendered = next;
            if (focused) {
                const element = container.querySelector<HTMLElement>(`[data-action="${focused}"], #${focused}`);
                element?.focus();
                if (caret && element instanceof HTMLInputElement) {
                    element.setSelectionRange(caret[0], caret[1], caret[2] ?? undefined);
                }
            }
        }
        if (animation) {
            const target = container.querySelector('.ssb-split__where-icon');
            target?.classList.add(animation);
            target?.addEventListener('animationend', () => target.classList.remove(ANIMATION_SAVED, ANIMATION_FAILED),
                {once: true});
            animation = null;
        }
    };

    const close = ({focus = false} = {}) => {
        if (!ui.open) return;
        ui.menu = false;
        // A WebID still being asked for is a cancel; one already given carries on in the background.
        if (!working()) ui.form = null;
        ui.open = false;
        render();
        if (focus) container.querySelector<HTMLElement>('[data-action="toggle"]')?.focus();
    };

    const focusPanel = () => {
        const panelElement = container.querySelector('.ssb-panel');
        const first = panelElement?.querySelector<HTMLElement>('#ssb-webid-input:not([readonly]), button:not(:disabled)');
        first?.focus();
    };

    /** Opens the WebID form, with the WebID to offer and what to say under it. */
    const openForm = (form: NonNullable<typeof ui.form>) => {
        ui.form = form;
        ui.open = true;
        render();
        const input = container.querySelector<HTMLInputElement>('#ssb-webid-input');
        input?.focus();
        if (form.problem) input?.select();
    };

    const submitWebId = () => {
        const form = ui.form;
        if (!form || working()) return;
        form.webId = container.querySelector<HTMLInputElement>('#ssb-webid-input')!.value.trim();
        if (!form.webId || !isWebAddress(form.webId)) {
            form.problem = form.webId ? TEXT.errorInvalidWebId({webId: form.webId}) : TEXT.noWebId;
            form.failure = null;
            render();
            container.querySelector<HTMLInputElement>('#ssb-webid-input')?.select();
            return;
        }
        form.problem = null;
        form.failure = null;
        ui.lastWebId = form.webId;
        render();
        void button.onConnect?.(form.webId);
    };

    container.addEventListener('click', event => {
        const clicked = (event.target as Element).closest<HTMLElement>('[data-action]');
        const action = clicked?.dataset.action;
        // A click anywhere else in the button or its panel closes the menu, as a click outside closes the panel.
        if (ui.menu && action !== 'more' && action !== 'disconnect') {
            ui.menu = false;
            render();
        }
        switch (action) {
        case 'save':
            close();
            if (!busy()) void button.onSave?.();
            break;
        case 'toggle':
            if (ui.open) {
                close();
            } else {
                ui.open = true;
                render();
                focusPanel();
            }
            break;
        case 'connect':
            if (!busy()) openForm({webId: ui.lastWebId, problem: null, failure: null});
            break;
        case 'next':
            submitWebId();
            break;
        case 'more':
            ui.menu = !ui.menu;
            render();
            if (ui.menu) container.querySelector<HTMLElement>('[data-action="disconnect"]')?.focus();
            break;
        case 'disconnect':
            if (busy()) break;
            ui.menu = false;
            ui.disconnecting = true;
            render();
            container.querySelector<HTMLElement>('[data-action="more"]')?.focus();
            void (async () => {
                try {
                    // The spinners are drawn before the app starts, since what it does next may hold up the page.
                    await nextPaint();
                    await button.onDisconnect?.();
                } finally {
                    ui.disconnecting = false;
                    // The WebID goes with the Pod, as the work does, so the next person to connect isn't offered it.
                    ui.lastWebId = '';
                    render();
                    // Disconnect has gone with the Pod's panel, so focus moves to the browser's, where Escape still
                    // closes it.
                    if (ui.open) focusPanel();
                }
            })();
            break;
        }
    });

    container.addEventListener('input', event => {
        if (ui.form && (event.target as Element).id === 'ssb-webid-input') {
            ui.form.webId = (event.target as HTMLInputElement).value;
        }
    });

    container.addEventListener('keydown', event => {
        if (event.key === 'Escape' && ui.menu) {
            // Escape closes the menu first, then the panel.
            event.preventDefault();
            ui.menu = false;
            render();
            container.querySelector<HTMLElement>('[data-action="more"]')?.focus();
        } else if (event.key === 'Escape' && ui.open) {
            event.preventDefault();
            close({focus: true});
        } else if (event.key === 'Enter' && (event.target as Element).id === 'ssb-webid-input') {
            // The page's own form isn't submitted: Enter gives the WebID.
            event.preventDefault();
            submitWebId();
        }
    });

    // A click anywhere else closes the panel. A press that starts inside and ends outside, as when selecting the WebID
    // by dragging past the panel's edge, is clicked on what holds both, outside, so it's told by where it started.
    let pressedInside = false;
    document.addEventListener('mousedown', event => {
        pressedInside = event.composedPath().includes(container);
    });
    document.addEventListener('click', event => {
        // The path is the one the click took, even if the button clicked has since been replaced.
        if (ui.open && !pressedInside && !event.composedPath().includes(container)) close();
        // A click from the keyboard has no press before it, so this one's is forgotten.
        pressedInside = false;
    });

    const button: SolidSaveButton = {
        onSave: null,
        onConnect: null,
        onDisconnect: null,

        show (state) {
            const before = shown;
            shown = state;
            const {work, pod} = state;
            // A part that's the same as before, as a Pod connecting changes nothing about the work, changes nothing.
            if (JSON.stringify(work) !== JSON.stringify(before.work)) {
                const wasSaving = isSaving(before.work) || before.work.status === 'logging-in';
                if (work.kept) ui.unsaved = false;
                switch (work.status) {
                case 'none':
                    // Nothing saved, as when the Pod is disconnected and the work forgotten with it.
                    ui.unsaved = false;
                    ui.error = null;
                    break;
                case 'saved-locally':
                case 'saved-to-pod':
                    ui.error = null;
                    // Only a save that has just landed pulses: not one already saved as the page loads, nor the work
                    // kept before leaving to connect a Pod.
                    if (wasSaving) animation = ANIMATION_SAVED;
                    break;
                case 'failed':
                    ui.error = describe(work);
                    animation = ANIMATION_FAILED;
                    break;
                }
            }
            if (pod.status !== before.pod.status) {
                ui.menu = false;
                if (pod.status === 'failed') {
                    // The WebID form opens again, saying why, with the WebID to try again.
                    ui.lastWebId = pod.webId ?? ui.lastWebId;
                    const said = {webId: ui.lastWebId, problem: null, failure: null};
                    const message = describe(pod.failure);
                    openForm(WEB_ID_PROBLEMS.has(pod.failure.code) ? {...said, problem: message} : {...said, failure: message});
                    return;
                }
                if (pod.status === 'connected') ui.form = null;
            }
            render();
        },

        showUnsaved () {
            if (ui.unsaved) return;
            ui.unsaved = true;
            render();
        }
    };

    render();
    return button;
};
