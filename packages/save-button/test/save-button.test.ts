import {
    createSolidSaveButton, ENGLISH, type SaveButtonFailure, type SaveButtonFailureCode, type SaveButtonFailureParams,
    type SaveButtonPod, type SaveButtonState, type SaveButtonWork, type SolidSaveButton
} from '../src/index';

const WEB_ID = 'https://pod.example/alex/profile/card#me';
const CONNECTED: SaveButtonPod = {status: 'connected', webId: WEB_ID};
const CONNECTING: SaveButtonPod = {status: 'connecting', webId: WEB_ID};

let container: HTMLElement;
let button: SolidSaveButton;

/** What the button was shown last, as the app would show it. */
let state: SaveButtonState;

const $ = <T extends Element = HTMLElement>(selector: string) => container.querySelector<T>(selector);
const click = (selector: string) => $<HTMLButtonElement>(selector)!.click();
const save = () => $<HTMLButtonElement>('[data-action="save"]')!;
const where = () => $<HTMLButtonElement>('[data-action="toggle"]')!;
const whereSpins = () => where().querySelector('.ssb-split__where-icon .ssb-icon--spin') !== null;
const status = () => $('.ssb-status')!.textContent!.trim();
const panel = () => $('.ssb-panel');
const panelText = () => panel()!.textContent!.replace(/\s+/g, ' ').trim();
const webIdInput = () => $<HTMLInputElement>('#ssb-webid-input')!;
const pulsed = (animation: string) => $('.ssb-split__where-icon')!.classList.contains(animation);

/** Shows a change to the Pod's part of the state, the work's, or both, as the app does. */
const show = (change: {pod?: SaveButtonPod, work?: SaveButtonWork}) => {
    state = {...state, ...change};
    button.show(state);
};
const showPod = (pod: SaveButtonPod) => show({pod});
const showWork = (...works: SaveButtonWork[]) => {
    for (const work of works) show({work});
};

/** A failure as core reports it, with its own message in English for developers. */
const failure = (code: SaveButtonFailureCode, params: SaveButtonFailureParams = {}): SaveButtonFailure =>
    ({status: 'failed', code, params, message: `Core's message for ${code}`});
const connectFailure = (code: SaveButtonFailureCode): SaveButtonPod =>
    ({status: 'failed', webId: WEB_ID, failure: failure(code, {webId: WEB_ID})});

/** A save that failed, as the state's work: never kept, so the work stays unsaved until a save lands. */
const failedSave = (code: SaveButtonFailureCode, params: SaveButtonFailureParams = {}): SaveButtonWork =>
    ({...failure(code, params), kept: false});
const POD_REFUSED = failedSave('pod-write-refused', {url: 'https://pod.example/alex/my-app/abc/content.txt', status: 403});
const STORAGE_BLOCKED = failedSave('browser-storage-failed');

/** A failed save with a code from a newer core than the button knows, which needs no cast: adding a code breaks no app. */
const NEWER_FAILURE: SaveButtonWork =
    {status: 'failed', code: 'something-new', params: {}, message: 'Core\'s message, for developers', kept: false};
const STORAGE_TEXT = 'This browser isn’t letting this page keep anything. It may be blocking site data, or be full.';

beforeEach(() => {
    document.body.innerHTML = '<div id="save-button"></div><p id="elsewhere">Elsewhere</p>';
    container = document.querySelector('#save-button')!;
    button = createSolidSaveButton(container);
    state = {pod: {status: 'not-connected'}, work: {status: 'none', kept: false}};
});

describe('saving', () => {
    it('saves when Save is pressed', () => {
        const onSave = vi.fn(async () => undefined);
        button.onSave = onSave;
        save().click();
        expect(onSave).toHaveBeenCalledOnce();
    });

    it('says Save, then Saving, then Saved, with no Pod connected', () => {
        expect(save().getAttribute('aria-label')).toBe('Save');
        expect(status()).toBe('Saves stay in this browser.');

        showWork({status: 'saving-locally', kept: false});
        expect(save().getAttribute('aria-label')).toBe('Saving…');
        expect(save().disabled).toBe(true);
        expect(save().classList.contains('ssb-split__save--sweep')).toBe(true);

        showWork({status: 'saved-locally', kept: true});
        expect(save().getAttribute('aria-label')).toBe('Saved');
        expect(save().disabled).toBe(false);
        expect(status()).toBe('Saved in this browser.');
        expect(pulsed('ssb-anim--saved')).toBe(true);
    });

    it('saves to the Pod when one is connected, and pulses the Pod icon when it lands', () => {
        showPod(CONNECTED);
        expect(status()).toBe('Saves go to your Pod.');
        showWork({status: 'saving-to-pod', kept: false});
        expect(status()).toBe('Saving to your Pod…');
        showWork({status: 'saved-to-pod', kept: true});
        expect(status()).toBe('Saved to your Pod.');
        expect(pulsed('ssb-anim--saved')).toBe(true);
    });

    it('says why a save to the Pod failed, with a red dot on the Pod, and Save tries again', () => {
        const onSave = vi.fn(async () => undefined);
        button.onSave = onSave;
        showPod(CONNECTED);
        showWork({status: 'saving-to-pod', kept: false}, POD_REFUSED);
        expect(status()).toBe('Couldn’t save to your Pod. The Pod refused your work.');
        expect($('.ssb-split__badge')).not.toBeNull();
        expect(pulsed('ssb-anim--failed')).toBe(true);

        where().click();
        expect(panelText()).toContain('Couldn’t save to your Pod. The Pod refused your work.');
        // As on the browser's panel and the WebID form, the box only says why.
        expect(panel()!.querySelector('.ssb-failbox button')).toBeNull();
        save().click();
        expect(onSave).toHaveBeenCalledOnce();
        expect(panel()).toBeNull();
    });

    it('says why a save in the browser failed between the panel\'s text and Connect my Pod', () => {
        showWork({status: 'saving-locally', kept: false}, STORAGE_BLOCKED);
        where().click();
        const order = [...panel()!.querySelectorAll('.ssb-panel__sub, .ssb-failbox, [data-action="connect"]')]
            .map(element => element.className);
        expect(order).toEqual(['ssb-panel__sub', 'ssb-failbox', expect.stringContaining('ssb-button')]);
        // As when connecting fails, there's no Try again: Save is how to try again.
        expect(panel()!.querySelector('.ssb-failbox button')).toBeNull();
    });

    it('keeps the red dot while trying again, until the save lands', () => {
        showWork({status: 'saving-locally', kept: false}, STORAGE_BLOCKED, {status: 'saving-locally', kept: false});
        expect($('.ssb-split__slot .ssb-icon--spin')).not.toBeNull();
        expect($('.ssb-split__badge')).not.toBeNull();
        expect(where().classList.contains('ssb-split__where--failed')).toBe(true);
        expect(status()).toBe('Saving…');

        showWork({status: 'saved-locally', kept: true});
        expect($('.ssb-split__badge')).toBeNull();
        expect(status()).toBe('Saved in this browser.');
    });

    it('keeps the red dot while trying again to save to the Pod, until the save lands', () => {
        showPod(CONNECTED);
        showWork({status: 'saving-to-pod', kept: false}, POD_REFUSED, {status: 'saving-to-pod', kept: false});
        expect($('.ssb-split__badge')).not.toBeNull();
        showWork({status: 'saved-to-pod', kept: true});
        expect($('.ssb-split__badge')).toBeNull();
    });

    it('says a failure again when the next save fails too', () => {
        showWork({status: 'saving-locally', kept: false}, STORAGE_BLOCKED);
        expect(status()).toBe(STORAGE_TEXT);
        showWork({status: 'saving-locally', kept: false}, failedSave('network-failed', {url: 'https://pod.example/alex/'}));
        expect(status()).toBe('pod.example couldn’t be reached. Check you’re online.');
    });

    it('says the work is already saved, as on a page load, without a pulse', () => {
        showWork({status: 'saved-locally', kept: true});
        expect(save().getAttribute('aria-label')).toBe('Saved');
        expect(status()).toBe('Saved in this browser.');
        expect(pulsed('ssb-anim--saved')).toBe(false);

        button = createSolidSaveButton(container);
        button.show({pod: CONNECTED, work: {status: 'saved-to-pod', kept: true}});
        expect(status()).toBe('Saved to your Pod.');
        expect(where().getAttribute('aria-label')).toBe('Saves go to your Pod.');
        expect(pulsed('ssb-anim--saved')).toBe(false);

        button.showUnsaved();
        expect(save().getAttribute('aria-label')).toBe('Save');
    });

    it("doesn't say the work is saved when it's only in the browser, with a Pod connected", () => {
        show({pod: CONNECTED, work: {status: 'saved-locally', kept: true}});
        expect(save().getAttribute('aria-label')).toBe('Save');
        expect(status()).toBe('Saves go to your Pod.');
    });

    it('says when there are unsaved changes', () => {
        showWork({status: 'saved-locally', kept: true});
        button.showUnsaved();
        expect(save().getAttribute('aria-label')).toBe('Save');
        expect(status()).toBe('Unsaved changes. Saves stay in this browser.');
    });

    it('says nothing is saved once the work is forgotten, as on disconnecting', () => {
        showPod(CONNECTED);
        showWork({status: 'saving-to-pod', kept: false}, POD_REFUSED);
        show({pod: {status: 'not-connected'}, work: {status: 'none', kept: false}});
        expect($('.ssb-split__badge')).toBeNull();
        expect(status()).toBe('Saves stay in this browser.');
    });
});

describe('a Pod being connected', () => {
    it('spins the Pod half until it has connected, as when the page comes back from logging in', () => {
        show({pod: CONNECTING, work: {status: 'saved-locally', kept: true}});
        expect(whereSpins()).toBe(true);
        expect(where().classList.contains('ssb-split__where--pod')).toBe(true);
        expect(where().getAttribute('aria-label')).toBe('Connecting your Pod…');
        expect(status()).toBe('Connecting your Pod…');
        // Save waits for it: the work goes to the Pod once it's connected.
        expect(save().disabled).toBe(true);
        expect(save().getAttribute('aria-label')).toBe('Save');

        showPod(CONNECTED);
        expect(whereSpins()).toBe(false);
        expect(where().getAttribute('aria-label')).toBe('Saves go to your Pod.');
    });

    it('then spins Save while the work goes to the Pod, and pulses when it lands', () => {
        show({pod: CONNECTING, work: {status: 'saved-locally', kept: true}});
        showPod(CONNECTED);
        showWork({status: 'saving-to-pod', kept: false});
        expect(whereSpins()).toBe(false);
        expect($('.ssb-split__slot .ssb-icon--spin')).not.toBeNull();
        showWork({status: 'saved-to-pod', kept: true});
        expect(status()).toBe('Saved to your Pod.');
        expect(pulsed('ssb-anim--saved')).toBe(true);
    });

    it('shows the Pod being connected in the panel, with its spinner in the corner', () => {
        showPod(CONNECTING);
        where().click();
        expect(panelText()).toContain('Saving to your Pod');
        expect(panelText()).toContain('pod.example/alex');
        expect($('.ssb-panel__corner .ssb-icon--spin')).not.toBeNull();
    });
});

describe('the panel', () => {
    const corner = () => $('.ssb-panel__corner .ssb-icon');

    it('shows a tick in its corner once saved, and nothing while there are unsaved changes', () => {
        where().click();
        expect(corner()).toBeNull();
        showWork({status: 'saving-locally', kept: false});
        expect(corner()!.classList.contains('ssb-icon--spin')).toBe(true);
        expect(panel()!.classList.contains('ssb-panel--pod')).toBe(false);
        showWork({status: 'saved-locally', kept: true});
        expect(corner()!.classList.contains('ssb-icon--spin')).toBe(false);
        button.showUnsaved();
        expect(corner()).toBeNull();
    });

    it('says unsaved changes on the Pod\'s panel only by having no tick in its corner', () => {
        showPod(CONNECTED);
        showWork({status: 'saving-to-pod', kept: false}, {status: 'saved-to-pod', kept: true});
        where().click();
        expect(corner()).not.toBeNull();
        button.showUnsaved();
        expect(corner()).toBeNull();
        expect(panelText()).not.toContain('Unsaved');
    });

    it('shows the tick on the Pod panel in place of a "Saved to your Pod." line', () => {
        showPod(CONNECTED);
        showWork({status: 'saving-to-pod', kept: false}, {status: 'saved-to-pod', kept: true});
        where().click();
        expect(panel()!.classList.contains('ssb-panel--pod')).toBe(true);
        expect(corner()!.classList.contains('ssb-icon--spin')).toBe(false);
        expect(panelText()).not.toContain('Saved to your Pod.');
        button.showUnsaved();
        expect(corner()).toBeNull();
    });

    it('opens and closes from the Pod half, and closes on a click elsewhere or Escape', () => {
        where().click();
        expect(where().getAttribute('aria-expanded')).toBe('true');
        expect(panelText()).toContain('Saving in this browser only');
        where().click();
        expect(panel()).toBeNull();

        where().click();
        document.querySelector<HTMLElement>('#elsewhere')!.click();
        expect(panel()).toBeNull();

        where().click();
        panel()!.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
        expect(panel()).toBeNull();
    });

    it('closes when Save is pressed', () => {
        button.onSave = async () => undefined;
        where().click();
        save().click();
        expect(panel()).toBeNull();
    });

    it('shows the Pod saves go to, with a link to open it, and disconnects from its menu', async () => {
        // The app shows the Pod disconnected once it is.
        const onDisconnect = vi.fn(async () => show({pod: {status: 'not-connected'}, work: {status: 'none', kept: false}}));
        button.onDisconnect = onDisconnect;
        showPod(CONNECTED);
        where().click();
        expect(panelText()).toContain('Saving to your Pod');
        expect(panelText()).toContain('pod.example/alex');
        expect($<HTMLAnchorElement>('.ssb-panel__open')!.href).toBe('https://pod.example/alex/');
        expect($('[data-action="disconnect"]')).toBeNull();

        click('[data-action="more"]');
        expect($('[data-action="more"]')!.getAttribute('aria-expanded')).toBe('true');
        expect(document.activeElement).toBe($('[role="menuitem"]'));
        expect($('[role="menuitem"]')!.textContent).toContain('Disconnect this Pod');
        click('[data-action="disconnect"]');
        await vi.waitFor(() => expect(panelText()).toContain('Saving in this browser only'));
        expect(onDisconnect).toHaveBeenCalledOnce();
        expect(where().getAttribute('aria-label')).toBe('Saves stay in this browser.');
    });

    it('spins the Pod half and the panel\'s corner while disconnecting, until the app has disconnected', async () => {
        let finish!: () => void;
        const onDisconnect = vi.fn(() => new Promise<void>(resolve => {
            finish = resolve;
        }));
        button.onDisconnect = onDisconnect;
        showPod(CONNECTED);
        where().click();
        click('[data-action="more"]');
        click('[data-action="disconnect"]');
        // At once, before the app is called, so the spinners are drawn even if what it does holds up the page.
        expect(whereSpins()).toBe(true);
        expect(where().getAttribute('aria-label')).toBe('Disconnecting your Pod…');
        expect(status()).toBe('Disconnecting your Pod…');
        expect($('.ssb-panel__corner .ssb-icon--spin')).not.toBeNull();
        expect(panel()!.getAttribute('aria-busy')).toBe('true');
        expect(save().disabled).toBe(true);
        expect(onDisconnect).not.toHaveBeenCalled();

        await vi.waitFor(() => expect(onDisconnect).toHaveBeenCalledOnce());
        // Still waiting, as long as the app is.
        expect(whereSpins()).toBe(true);
        show({pod: {status: 'not-connected'}, work: {status: 'none', kept: false}});
        expect(whereSpins()).toBe(true);

        finish();
        await vi.waitFor(() => expect(whereSpins()).toBe(false));
        expect(where().getAttribute('aria-label')).toBe('Saves stay in this browser.');
        expect(panel()!.hasAttribute('aria-busy')).toBe(false);
        expect(save().disabled).toBe(false);
    });
});

describe("the Pod panel's menu", () => {
    beforeEach(() => {
        showPod(CONNECTED);
        where().click();
        click('[data-action="more"]');
    });

    it('closes on Escape, leaving the panel open with focus on More', () => {
        $('[role="menuitem"]')!.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
        expect($('[role="menu"]')).toBeNull();
        expect(panel()).not.toBeNull();
        expect(document.activeElement).toBe($('[data-action="more"]'));
        expect($('[data-action="more"]')!.getAttribute('aria-expanded')).toBe('false');
    });

    it('closes when More is pressed again, or on a click elsewhere in the panel', () => {
        click('[data-action="more"]');
        expect($('[role="menu"]')).toBeNull();
        click('[data-action="more"]');
        $('.ssb-panel__heading')!.click();
        expect($('[role="menu"]')).toBeNull();
        expect(panel()).not.toBeNull();
    });

    it('is closed when the panel opens again', () => {
        where().click();
        where().click();
        expect($('[role="menu"]')).toBeNull();
    });

    it("can't disconnect while saving", () => {
        showWork({status: 'saving-to-pod', kept: false});
        expect($<HTMLButtonElement>('[data-action="disconnect"]')!.disabled).toBe(true);
    });

    it('is still there before the Pod is known, as when the browser would not say which is being connected', () => {
        showPod({status: 'connecting', webId: null});
        expect($('.ssb-panel__host')).toBeNull();
        expect($('[data-action="more"]')).not.toBeNull();
    });
});

describe('connecting a Pod', () => {
    /** Opens the panel and presses "Connect my Pod", which asks for a WebID. */
    const startConnecting = (onConnect: (webId: string) => Promise<void> = async () => undefined) => {
        button.onConnect = onConnect;
        if (!panel()) where().click();
        click('[data-action="connect"]');
    };

    /** Types a WebID and presses Next. */
    const give = (webId: string) => {
        webIdInput().value = webId;
        click('[data-action="next"]');
    };

    it('asks for a WebID in the panel, and connects with what was typed', () => {
        const onConnect = vi.fn(async () => undefined);
        startConnecting(onConnect);
        expect(panelText()).toContain('Connect my Pod');
        expect(document.activeElement).toBe(webIdInput());
        give(` ${WEB_ID} `);
        expect(onConnect).toHaveBeenCalledWith(WEB_ID);
    });

    it('stays on the form, busy, while the Pod is being connected', () => {
        startConnecting(async webId => showPod({status: 'connecting', webId}));
        give(WEB_ID);
        expect($('.ssb-panel__corner .ssb-icon--spin')).not.toBeNull();
        expect(whereSpins()).toBe(true);
        expect($<HTMLButtonElement>('[data-action="next"]')!.disabled).toBe(true);
        expect(webIdInput().readOnly).toBe(true);
        expect(save().disabled).toBe(true);
    });

    it("says to type a WebID when there isn't one, without connecting", () => {
        const onConnect = vi.fn(async () => undefined);
        startConnecting(onConnect);
        click('[data-action="next"]');
        expect(panelText()).toContain('Type your WebID.');
        expect(onConnect).not.toHaveBeenCalled();
    });

    it("says at once when the WebID isn't a web address, without connecting", () => {
        const onConnect = vi.fn(async () => undefined);
        startConnecting(onConnect);
        for (const notWebId of ['asdf', 'mailto:alex@example.org', 'alex.example/profile/card#me']) {
            give(notWebId);
            expect(panelText()).toContain('That isn’t a web address.');
            expect($('.ssb-panel__corner .ssb-icon--spin')).toBeNull();
            expect(webIdInput().value).toBe(notWebId);
        }
        expect(onConnect).not.toHaveBeenCalled();
    });

    it("says why a WebID couldn't be used, and offers it again", () => {
        startConnecting(async webId => showPod({status: 'connecting', webId}));
        give(WEB_ID);
        showPod(connectFailure('profile-unreadable'));
        expect(panelText()).toContain('There’s no profile at that WebID that can be read.');
        expect(webIdInput().value).toBe(WEB_ID);
        expect(webIdInput().readOnly).toBe(false);
        expect(webIdInput().getAttribute('aria-invalid')).toBe('true');
    });

    it('keeps the caret where it was in the WebID when it redraws while it is being typed', () => {
        startConnecting();
        webIdInput().value = 'a';
        webIdInput().dispatchEvent(new Event('input', {bubbles: true}));
        webIdInput().setSelectionRange(1, 1);
        // Anything that changes the button redraws it, as being told of unsaved changes does just after a save.
        button.showUnsaved();
        expect(document.activeElement).toBe(webIdInput());
        expect([webIdInput().selectionStart, webIdInput().selectionEnd]).toEqual([1, 1]);
    });

    it('stays open when a press in the WebID ends outside the panel, as when dragging to select it', () => {
        startConnecting();
        const elsewhere = document.querySelector<HTMLElement>('#elsewhere')!;
        webIdInput().dispatchEvent(new MouseEvent('mousedown', {bubbles: true, composed: true}));
        // The click goes to what holds both where the press started and where it ended: here, outside the panel.
        document.body.click();
        expect(panel()).not.toBeNull();

        // A click from the keyboard, with no press of its own, still closes it.
        elsewhere.click();
        expect(panel()).toBeNull();
    });

    it('gives up asking when the panel is closed instead, with Escape or a click elsewhere', () => {
        startConnecting();
        panel()!.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
        expect(panel()).toBeNull();
        where().click();
        expect(panelText()).toContain('Saving in this browser only');

        click('[data-action="connect"]');
        document.querySelector<HTMLElement>('#elsewhere')!.click();
        expect(panel()).toBeNull();
    });

    it('shows the work kept before leaving to log in as it is, with no pulse', () => {
        startConnecting(async webId => {
            showPod({status: 'connecting', webId});
            showWork({status: 'saved-locally', kept: true});
        });
        give(WEB_ID);
        expect(pulsed('ssb-anim--saved')).toBe(false);
        // Saves will go to the Pod, where the work isn't yet, so Save isn't Saved.
        expect(save().getAttribute('aria-label')).toBe('Save');
        expect(status()).toBe('Connecting your Pod…');
        expect($('.ssb-panel__corner .ssb-icon--spin')).not.toBeNull();
        expect(webIdInput().readOnly).toBe(true);
    });

    it('puts the WebID form back after a failure, with why under its title, and Next tries again', () => {
        const onConnect = vi.fn(async (webId: string) => showPod({status: 'connecting', webId}));
        startConnecting(onConnect);
        give(WEB_ID);
        showPod(connectFailure('login-failed'));
        expect(panelText()).toMatch(/^Connect my Pod Your WebID Next The Pod’s provider couldn’t log you in\. Try again later\. No Pod yet\?/);
        expect(webIdInput().value).toBe(WEB_ID);
        expect(webIdInput().readOnly).toBe(false);
        expect(webIdInput().getAttribute('aria-invalid')).toBeNull();
        expect(status()).toBe('Saves stay in this browser.');

        click('[data-action="next"]');
        expect(onConnect).toHaveBeenLastCalledWith(WEB_ID);
        expect(webIdInput().readOnly).toBe(true);
        expect(panelText()).not.toContain('The Pod’s provider couldn’t log you in.');
    });

    it('leaves Save as it was when connecting fails, since the work is as it was', () => {
        showWork({status: 'saving-locally', kept: false}, {status: 'saved-locally', kept: true});
        startConnecting(async webId => showPod({status: 'connecting', webId}));
        give(WEB_ID);
        showPod(connectFailure('login-failed'));
        expect(save().getAttribute('aria-label')).toBe('Saved');
        expect($('.ssb-split__badge')).toBeNull();
        expect(status()).toBe('Saved in this browser.');
    });

    it('says why connecting failed when the page comes back from a login, under the WebID', () => {
        show({pod: connectFailure('login-not-completed'), work: {status: 'saved-locally', kept: true}});
        expect(panelText()).toMatch(/^Connect my Pod Your WebID Next The login wasn’t finished\. No Pod yet\?/);
        expect(webIdInput().value).toBe(WEB_ID);
        expect(webIdInput().getAttribute('aria-describedby')).toBe('ssb-webid-problem');
    });

    it('shows one message at a time: a missing WebID replaces why connecting failed', () => {
        showPod(connectFailure('login-not-completed'));
        give('');
        expect($('#ssb-webid-problem')!.classList.contains('ssb-failbox')).toBe(true);
        expect(container.querySelectorAll('.ssb-failbox')).toHaveLength(1);
        expect(panelText()).toContain('Type your WebID.');
        expect(panelText()).not.toContain('The login wasn’t finished.');
        expect(webIdInput().getAttribute('aria-invalid')).toBe('true');
    });

    it('forgets the WebID given once its Pod is disconnected, with focus on the new panel', async () => {
        button.onDisconnect = async () => show({pod: {status: 'not-connected'}, work: {status: 'none', kept: false}});
        startConnecting(async webId => showPod({status: 'connecting', webId}));
        give(WEB_ID);
        showPod(CONNECTED);
        expect($('#ssb-webid-input')).toBeNull();
        if (!panel()) where().click();
        click('[data-action="more"]');
        click('[data-action="disconnect"]');
        await vi.waitFor(() => expect(where().getAttribute('aria-label')).toBe('Saves stay in this browser.'));
        expect(document.activeElement).toBe($('[data-action="connect"]'));

        startConnecting();
        expect(webIdInput().value).toBe('');
    });

    it('forgets a failure to connect once the panel is closed', () => {
        showPod(connectFailure('login-not-completed'));
        click('[data-action="toggle"]');
        click('[data-action="toggle"]');
        expect(panelText()).not.toContain('The login wasn’t finished.');
        expect($('[data-action="connect"]')!.textContent).toContain('Connect my Pod');
    });
});

describe('words', () => {
    it('says what went wrong in the app\'s own words, in place of English, for any it gives', () => {
        button = createSolidSaveButton(container, {text: {
            save: 'Zapisz',
            errorNetworkFailed: ({url}) => `Nie można połączyć się z ${url}.`
        }});
        expect(save().textContent!.trim()).toBe('Zapisz');

        showWork({status: 'saving-locally', kept: false}, failedSave('network-failed', {url: 'https://pod.example/'}));
        expect(status()).toBe('Nie można połączyć się z https://pod.example/.');
        showWork({status: 'saving-locally', kept: false}, STORAGE_BLOCKED);
        expect(status()).toBe(STORAGE_TEXT);
    });

    it('says something general, not core\'s message, for a kind of failure it does not know', () => {
        showWork({status: 'saving-locally', kept: false}, NEWER_FAILURE);
        expect(status()).toBe(ENGLISH.errorUnknown());
    });

    it('says something general for a code that is only a name every object has', () => {
        showWork({status: 'saving-locally', kept: false}, {...NEWER_FAILURE, code: 'toString'});
        expect(status()).toBe(ENGLISH.errorUnknown());
    });

    it('says an app\'s own words for a kind of failure it does not know', () => {
        button = createSolidSaveButton(container, {text: {errorUnknown: () => 'Coś poszło nie tak.'}});
        showWork({status: 'saving-locally', kept: false}, NEWER_FAILURE);
        expect(status()).toBe('Coś poszło nie tak.');
    });

    it('asks for the WebID again only when the failure is about the WebID', () => {
        showPod(connectFailure('no-oidc-issuer'));
        expect(webIdInput().getAttribute('aria-invalid')).toBe('true');

        showPod({status: 'not-connected'});
        showPod(connectFailure('network-failed'));
        expect(webIdInput().getAttribute('aria-invalid')).toBeNull();
    });
});
