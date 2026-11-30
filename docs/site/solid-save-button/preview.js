/*
 * The save button preview: the button from the package's own build, told what to show by the controls, as an app would
 * tell it with the client's state. Its handlers pretend to save, connect and disconnect, after a pause, so the button can be
 * used as well as looked at. Nothing here talks to a Pod.
 */

import {createSolidSaveButton, ENGLISH, ERROR_KEYS} from './solid-save-button.js';

const $ = (id) => document.getElementById(id);

/** A WebID for the details of a pretend failure. It never goes into the button's form: only what's typed there does. */
const EXAMPLE_WEB_ID = 'https://alice.example/profile/card#me';

/** Each kind of failure, in words for the menus, with the details the client gives with it. */
const FAILURES = {
    'invalid-web-id': {label: 'The WebID isn’t a web address', params: ({webId}) => ({webId})},
    'profile-unreadable': {label: 'The profile can’t be read', params: ({webId}) => ({webId, url: webId, status: 404})},
    'no-oidc-issuer': {label: 'The profile names no login provider', params: ({webId}) => ({webId})},
    'no-pod-storage': {label: 'The profile names no Pod', params: ({webId}) => ({webId})},
    'login-not-completed': {label: 'The login wasn’t finished', params: () => ({})},
    'login-failed': {label: 'The provider couldn’t log in', params: ({webId}) => ({webId})},
    'pod-write-refused': {label: 'The Pod refused the work', params: () => ({url: 'https://alice.example/my-app/', status: 403})},
    'network-failed': {label: 'The server couldn’t be reached', params: () => ({url: 'https://alice.example/'})},
    'browser-storage-failed': {label: 'The browser won’t keep anything', params: () => ({})},
    // A code the button doesn't know, as a newer client could report, to see what the button says for one
    'a-future-failure': {label: 'A failure from a newer client (unknown to the button)', params: () => ({})}
};

/** The failures the client can report for each step, as it does in `connectPod` and `save`. */
const CONNECT_FAILURES = [
    'invalid-web-id', 'profile-unreadable', 'no-oidc-issuer', 'no-pod-storage', 'login-not-completed', 'login-failed',
    'network-failed', 'browser-storage-failed', 'a-future-failure'
];
const LOCAL_SAVE_FAILURES = ['browser-storage-failed', 'a-future-failure'];
const POD_SAVE_FAILURES = ['pod-write-refused', 'network-failed', 'browser-storage-failed', 'a-future-failure'];

/**
 * The work's statuses the client reports alongside each of the Pod's. Without a Pod, saves stay in the browser; while one
 * connects, the work is kept in the browser first; with one, saves go to it, and `saved-locally` means kept here but
 * not in the Pod yet.
 */
const WORK_FOR_POD = {
    'not-connected': ['none', 'saving-locally', 'saved-locally', 'failed'],
    connecting: ['none', 'saved-locally'],
    connected: ['none', 'saved-locally', 'saving-to-pod', 'saved-to-pod', 'logging-in', 'failed'],
    failed: ['none', 'saving-locally', 'saved-locally', 'failed']
};

/** A work status's counterpart with or without a Pod, for when the Pod's status changes under it. */
const COUNTERPART = {
    'saving-locally': 'saving-to-pod',
    'saving-to-pod': 'saving-locally',
    'saved-locally': 'saved-to-pod',
    'saved-to-pod': 'saved-locally'
};

/** The statuses at which the client says the work is kept, so leaving the page loses nothing: the state's `work.kept`. */
const KEPT = new Set(['saved-locally', 'saved-to-pod', 'logging-in']);

/** A failure, as the client would give it. The button shows its own words for the code, and never the message. */
const failure = (code) => ({
    status: 'failed',
    code,
    params: FAILURES[code].params({webId: typedWebId ?? EXAMPLE_WEB_ID}),
    message: `Pretend failure: ${code}`
});

/** The work's state for a status, with `kept` worked out as the client does. */
const work = (status, code) => status === 'failed' ? {...failure(code), kept: false} : {status, kept: KEPT.has(status)};

/** The editor's own dropdown caret, as the toolbar theme's chevron. */
const CARET = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 8 5\'%3E%3Cpath d=\'M4 5c-.27 0-.55-.1-.76-.31L.31 1.81C-.1 1.39-.1.72.31.31.73-.1 7.27-.1 7.69.31c.42.41.42 1.08 0 1.5L4.76 4.69C4.55 4.9 4.28 5 4 5\'/%3E%3C/svg%3E")';

/**
 * Themes, each a set of custom properties and the colours of the pretend app around the button. Default is the
 * stylesheet as it comes; the others show how far the properties go.
 */
const THEMES = {
    default: {
        label: 'Default: an outlined box, for a light page',
        stage: {page: '#ffffff', text: '#1f1d1a', bar: '#f6f5f1', ink: '#1f1d1a'},
        properties: {}
    },
    dark: {
        label: 'Dark: for a dark page',
        stage: {page: '#17161a', text: '#eceae6', bar: '#211f25', ink: '#eceae6'},
        properties: {
            '--ssb-paper': '#211f25',
            '--ssb-surface': '#2c2a31',
            '--ssb-ink': '#eceae6',
            '--ssb-muted': '#a9a5ae',
            '--ssb-line': '#3a3740',
            '--ssb-outline': '#6b6772',
            '--ssb-local': '#eceae6',
            '--ssb-local-soft': '#2c2a31',
            '--ssb-button': '#eceae6',
            '--ssb-button-text': '#17161a',
            '--ssb-pod': '#b9a4ff',
            '--ssb-pod-soft': '#2c2547',
            '--ssb-error': '#ff8a80',
            '--ssb-error-soft': '#3d1f1d',
            '--ssb-sweep': 'rgb(255 255 255 / 0.08)',
            '--ssb-shadow': '0 10px 30px rgb(0 0 0 / 0.5)'
        }
    },
    toolbar: {
        label: 'Toolbar: a pill on a dark bar',
        stage: {page: '#f4f2f8', text: '#1f1d1a', bar: '#2b2340', ink: '#ffffff'},
        properties: {
            '--ssb-font': '"Helvetica Neue", Helvetica, Arial, sans-serif',
            '--ssb-font-size': '0.75rem',
            '--ssb-panel-font-size': '0.75rem',
            '--ssb-font-weight': 'bold',
            '--ssb-icon-size': '1.25rem',
            '--ssb-height': '2rem',
            '--ssb-radius': '8px',
            '--ssb-border': 'none',
            '--ssb-divider': '1px solid rgb(0 0 0 / 0.15)',
            '--ssb-background': 'rgb(255 255 255 / 0.15)',
            '--ssb-hover': 'rgb(255 255 255 / 0.15)',
            '--ssb-where-hover': 'rgb(255 255 255 / 0.15)',
            '--ssb-sweep': 'rgb(255 255 255 / 0.14)',
            '--ssb-chevron': CARET,
            '--ssb-chevron-size': '0.5rem',
            '--ssb-chevron-gap': '0.5rem',
            '--ssb-paper': '#2b2340',
            '--ssb-ink': '#ffffff',
            '--ssb-muted': 'rgb(255 255 255 / 0.75)',
            '--ssb-surface': 'rgb(0 0 0 / 0.2)',
            '--ssb-line': 'rgb(255 255 255 / 0.25)',
            '--ssb-outline': '#ffffff',
            '--ssb-local': '#ffffff',
            '--ssb-local-soft': 'transparent',
            '--ssb-button': '#ffffff',
            '--ssb-button-text': '#2b2340',
            '--ssb-panel-pod': '#c3b1ff',
            '--ssb-shadow': '0 8px 8px 0 rgb(0 0 0 / 0.15)',
            '--ssb-panel-offset': '1rem',
            '--ssb-panel-radius': '8px'
        }
    },
    rounded: {
        label: 'Rounded: uses a rounded font and beige button',
        stage: {page: '#ffffff', text: '#1f1d1a', bar: '#ffffff', ink: '#1f1d1a'},
        properties: {
            '--ssb-font': 'Fredoka, ui-rounded, system-ui, sans-serif',
            '--ssb-local-soft': '#fdf3d8'
        }
    },
    playful: {
        label: 'Playful: bright and bubbly, in words for a child',
        stage: {page: '#e8f7ff', text: '#3a2a5d', bar: '#7fd1ff', ink: '#3a2a5d'},
        properties: {
            '--ssb-font': '"Bubblegum Sans", "Comic Sans MS", ui-rounded, system-ui, sans-serif',
            '--ssb-font-size': '1.35rem',
            '--ssb-panel-font-size': '1.05rem',
            '--ssb-icon-size': '1.5rem',
            '--ssb-height': '3rem',
            '--ssb-radius': '999px',
            '--ssb-border': '3px solid #3a2a5d',
            '--ssb-divider': '3px solid #3a2a5d',
            '--ssb-background': '#ffd23f',
            '--ssb-hover': '#ffe680',
            '--ssb-where-hover': 'rgb(255 255 255 / 0.35)',
            '--ssb-sweep': 'rgb(255 255 255 / 0.6)',
            '--ssb-paper': '#fffaf0',
            '--ssb-surface': '#fff1c9',
            '--ssb-ink': '#3a2a5d',
            '--ssb-muted': '#6b5a8e',
            '--ssb-line': '#3a2a5d',
            '--ssb-outline': '#3a2a5d',
            '--ssb-local': '#1971c2',
            '--ssb-local-soft': '#d0ebff',
            '--ssb-button': '#00b894',
            '--ssb-button-text': '#ffffff',
            '--ssb-pod': '#7b2ff7',
            '--ssb-pod-soft': '#e6d9ff',
            '--ssb-error': '#d62828',
            '--ssb-error-soft': '#ffe0e0',
            '--ssb-shadow': '0 6px 0 #3a2a5d',
            '--ssb-chevron-size': '1.1em',
            '--ssb-panel-offset': '0.75rem',
            '--ssb-panel-radius': '24px'
        },
        // Short, friendly words a child can follow, pointing to a grown-up where something needs one.
        words: {
            save: 'Save!',
            saving: 'Saving…',
            saved: 'Saved!',
            toPod: 'Your work goes to your Pod.',
            toBrowser: 'Your work stays on this computer.',
            savingPod: 'Saving to your Pod…',
            savedPod: 'Yay! It’s safe in your Pod.',
            savedBrowser: 'Saved on this computer.',
            unsaved: 'You changed something. Save it!',
            failedPod: 'Oops! Your Pod didn’t get your work.',
            loggingIn: 'Off to log in…',
            connecting: 'Finding your Pod…',
            disconnecting: 'Taking your Pod off…',
            panelPod: 'Your work goes to your Pod',
            panelBrowser: 'Your work is only on this computer',
            browserSub: 'Add your Pod to keep your work safe, and open it anywhere!',
            connect: 'Add my Pod',
            disconnect: 'Take my Pod off',
            webId: 'Your WebID (a grown-up can help)',
            next: 'Go!',
            noPodYet: 'No Pod yet?',
            howToGet: 'Find out how',
            openPod: 'Look in my Pod',
            noWebId: 'Type your WebID here. It starts with https://',
            errorInvalidWebId: 'Hmm, that’s not a WebID. It starts with https://',
            errorProfileUnreadable: 'We couldn’t find that WebID. Check it with a grown-up.',
            errorNoOidcIssuer: 'That WebID doesn’t say where to log in. Ask a grown-up.',
            errorNoPodStorage: 'That WebID doesn’t have a Pod yet. Ask a grown-up.',
            errorLoginNotCompleted: 'You didn’t finish logging in. Try again!',
            errorLoginFailed: 'Logging in didn’t work. Try again later.',
            errorPodWriteRefused: 'Your Pod said no. Ask a grown-up to help.',
            errorNetworkFailed: 'We can’t reach the internet. Is it on?',
            errorBrowserStorageFailed: 'This computer won’t keep your work. Ask a grown-up.',
            errorUnknown: 'Something went wrong. Try again!'
        }
    }
};

/** The WebID last typed into the button's form, if any. The preview never makes one up for the form. */
let typedWebId = null;

/** Where things stand, as the app would say: what the controls show, and what the handlers change. */
let state = {pod: {status: 'not-connected'}, work: work('none')};
let button;

/** The custom properties the stylesheet reads, with their defaults as it declares them; filled in by `loadProperties`. */
let defaults = {};

/** The properties set by hand, over the theme's. */
let overrides = {};

/** The words set by hand or by the theme, by key. A failure's words mention its details as `{name}`. */
let words = {};

/** The words table's boxes, by key. */
const wordInputs = {};

const container = () => $('save-button');
const theme = () => THEMES[$('theme').value];
const delay = () => new Promise((resolve) => setTimeout(resolve, Number($('delay').value || 0) * 1000));

/*
 * The state, and the controls that set it.
 */

/** Tells the button where things stand, and shows it in the controls too, when the button's handlers changed it. */
function show (next) {
    state = next;
    button.show(state);
    syncControls();
}

/** The handlers, pretending to be an app on the client. */
function attachHandlers () {
    button.onSave = async () => {
        if (state.pod.status === 'connected') {
            show({...state, work: work('saving-to-pod')});
            await delay();
            const outcome = $('pod-outcome').value;
            if (outcome === 'logging-in') {
                // The session lapsed: the page leaves to log in, and the work is written to the Pod when it's back.
                show({...state, work: work('logging-in')});
                await delay();
                show({...state, work: work('saved-to-pod')});
            } else {
                show({...state, work: outcome === 'works' ? work('saved-to-pod') : work('failed', outcome)});
            }
        } else {
            show({...state, work: work('saving-locally')});
            await delay();
            const outcome = $('local-outcome').value;
            show({...state, work: outcome === 'works' ? work('saved-locally') : work('failed', outcome)});
        }
    };
    button.onConnect = async (webId) => {
        typedWebId = webId;
        show({...state, pod: {status: 'connecting', webId}});
        await delay();
        const outcome = $('connect-outcome').value;
        show({
            ...state,
            pod: outcome === 'works' ? {status: 'connected', webId} : {status: 'failed', webId, failure: failure(outcome)}
        });
    };
    button.onDisconnect = async () => {
        await delay();
        show({pod: {status: 'not-connected'}, work: work('none')});
    };
}

/** Fills a menu with failures, after a first choice where it has one, keeping what was chosen if it's still there. */
function fillMenu (select, codes, first) {
    const chosen = select.value;
    select.replaceChildren();
    if (first) select.add(new Option(first.label, first.value));
    for (const code of codes) select.add(new Option(FAILURES[code].label, code));
    if ([...select.options].some((option) => option.value === chosen)) select.value = chosen;
}

/** The failures a save can end in, with the Pod as it is. */
const saveFailures = (podStatus) => podStatus === 'connected' ? POD_SAVE_FAILURES : LOCAL_SAVE_FAILURES;

/** The state the controls describe, made one the client could report: the work follows the Pod. */
function stateFromControls () {
    const podStatus = $('pod-status').value;
    const pod = {
        'not-connected': () => ({status: 'not-connected'}),
        connecting: () => ({status: 'connecting', webId: typedWebId}),
        // Connected needs a WebID: the one typed, or the example, which only shows in the panel as the Pod's host.
        connected: () => ({status: 'connected', webId: typedWebId ?? EXAMPLE_WEB_ID}),
        failed: () => ({status: 'failed', webId: typedWebId, failure: failure($('pod-failure').value)})
    }[podStatus]();
    const allowed = WORK_FOR_POD[podStatus];
    let status = $('work-status').value;
    if (!allowed.includes(status)) status = allowed.includes(COUNTERPART[status]) ? COUNTERPART[status] : 'none';
    let code = $('work-failure').value;
    if (!saveFailures(podStatus).includes(code)) [code] = saveFailures(podStatus);
    return {pod, work: work(status, code)};
}

/** Shows the current state in the controls: only the work's statuses and failures that go with the Pod's. */
function syncControls () {
    const podStatus = state.pod.status;
    $('pod-status').value = podStatus;
    if (podStatus === 'failed') $('pod-failure').value = state.pod.failure.code;
    for (const option of $('work-status').options) option.disabled = !WORK_FOR_POD[podStatus].includes(option.value);
    $('work-status').value = state.work.status;
    fillMenu($('work-failure'), saveFailures(podStatus));
    if (state.work.status === 'failed') $('work-failure').value = state.work.code;
    $('pod-failure').closest('label').hidden = podStatus !== 'failed';
    $('work-failure').closest('label').hidden = state.work.status !== 'failed';
}

/*
 * The look: the theme and the custom properties.
 */

/** Reads the custom properties from the stylesheet itself, so the table keeps up with the package. */
async function loadProperties () {
    const css = await (await fetch('style.css')).text();
    // The defaults are declared in the first rule, on `.solid-save-button` itself.
    const root = /\.solid-save-button\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    const declared = {};
    for (const [, name, value] of root.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(--ssb-[\w-]+)\s*:\s*([^;]+);/g)) {
        declared[name] = value.trim();
    }
    // A property the stylesheet reads but never declares, such as the icons' size, falls back to a value of its own.
    const declaredAnywhere = new Set([...css.matchAll(/(--ssb-[\w-]+)\s*:/g)].map(([, name]) => name));
    for (const [, name] of css.matchAll(/var\((--ssb-[\w-]+)/g)) {
        if (!declaredAnywhere.has(name)) declared[name] ??= '';
    }
    defaults = declared;
}

/** The value a property has in the current look: set by hand, or by the theme, or the stylesheet's default. */
const currentValue = (name) => overrides[name] ?? theme().properties[name] ?? defaults[name];

/** The properties that differ from the stylesheet's defaults, which are what an app would set. */
const changedProperties = () =>
    Object.keys(defaults).filter((name) => currentValue(name) !== defaults[name] && currentValue(name) !== '');

/** Puts the theme and the hand-set properties on the button's container, and the theme's colours on the stage. */
function applyLook () {
    const element = container();
    element.removeAttribute('style');
    for (const name of changedProperties()) element.style.setProperty(name, currentValue(name));
    const {stage} = theme();
    $('stage').style.setProperty('--stage-page', stage.page);
    $('stage').style.setProperty('--stage-text', stage.text);
    $('stage').style.setProperty('--stage-bar', stage.bar);
    $('stage').style.setProperty('--stage-ink', stage.ink);
    const lines = changedProperties().map((name) => `    ${name}: ${currentValue(name)};`);
    $('css').innerHTML = highlightCss(lines.length === 0
        ? '/* Nothing to set: this is the stylesheet as it comes. */'
        : `#save-button {\n${lines.join('\n')}\n}`);
    for (const row of $('properties').rows) {
        row.classList.toggle('changed', changedProperties().includes(row.dataset.name));
    }
}

const HEX = /^#[0-9a-f]{6}$/i;

/** The table of custom properties, one row each, with a text box, and a colour picker where the value's a colour. */
function buildPropertyTable () {
    const body = $('properties');
    body.replaceChildren();
    for (const name of Object.keys(defaults)) {
        const row = body.insertRow();
        row.dataset.name = name;
        row.insertCell().innerHTML = `<code>${name}</code>`;
        const cell = row.insertCell();
        cell.className = 'value';
        const text = document.createElement('input');
        text.type = 'text';
        text.value = currentValue(name);
        text.placeholder = 'Not set: it falls back to a value of its own';
        text.setAttribute('aria-label', name);
        const colour = document.createElement('input');
        colour.type = 'color';
        colour.setAttribute('aria-label', `${name}, as a colour`);
        const syncColour = () => {
            colour.hidden = !HEX.test(text.value.trim());
            if (!colour.hidden) colour.value = text.value.trim();
        };
        syncColour();
        text.addEventListener('input', () => {
            overrides[name] = text.value.trim();
            syncColour();
            applyLook();
        });
        colour.addEventListener('input', () => {
            text.value = colour.value;
            overrides[name] = colour.value;
            applyLook();
        });
        cell.append(colour, text);
        const reset = document.createElement('button');
        reset.type = 'button';
        reset.className = 'reset';
        reset.innerHTML = RESET_ICON;
        reset.title = 'Reset to the theme’s value';
        reset.setAttribute('aria-label', `Reset ${name} to the theme’s value`);
        reset.addEventListener('click', () => {
            delete overrides[name];
            text.value = currentValue(name);
            syncColour();
            applyLook();
        });
        row.insertCell().append(reset);
    }
}

/*
 * The words: what the button says, and the TypeScript that gives it an app's own.
 */

/** The details a failure's words can mention, as `{name}`. */
const PLACEHOLDER = /\{(url|webId|status)\}/g;

/** The kind of failure each of the words that say what went wrong is for, by key. */
const CODE_FOR_KEY = Object.fromEntries(Object.entries(ERROR_KEYS).map(([code, key]) => [key, code]));

/** Whether a key's words say what went wrong, and so are a function of the failure's details. */
const isError = (key) => typeof ENGLISH[key] === 'function';

/** The words set, by key. */
const wordsSet = () => Object.entries(words).filter(([, value]) => value);

/** The `text` option for the words set by hand: plain strings, and for failures, functions of their details. */
function textOption () {
    return Object.fromEntries(wordsSet().map(([key, value]) => [key, isError(key) ?
        (params) => value.replace(PLACEHOLDER, (_, name) => String(params[name] ?? '')) :
        value]));
}

/** A string as a single-quoted TypeScript literal. */
const quoted = (value) => `'${value.replace(/\\/g, '\\\\').replace(/'/g, '\\\'')}'`;

/** A failure's words as a TypeScript function of its details, as a template literal where it mentions any. */
function failureFunction (value) {
    const names = [...new Set([...value.matchAll(PLACEHOLDER)].map(([, name]) => name))];
    if (names.length === 0) return `() => ${quoted(value)}`;
    const template = value.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${')
        .replace(PLACEHOLDER, (_, name) => `\${${name}}`);
    return `({${names.join(', ')}}) => \`${template}\``;
}

/** The TypeScript an app writes to give the button these words. */
function showTypeScript () {
    const set = wordsSet();
    const head = 'import {createSolidSaveButton} from \'@viboko/solid-save-button\';\n\n';
    if (set.length === 0) {
        $('typescript').innerHTML = highlightTypeScript(`${head}// Nothing to set: the button says everything in English.\n` +
            'const saveButton = createSolidSaveButton(container);');
        return;
    }
    const lines = set.map(([key, value]) =>
        `    ${key}: ${isError(key) ? failureFunction(value) : quoted(value)}`);
    $('typescript').innerHTML =
        highlightTypeScript(`${head}const saveButton = createSolidSaveButton(container, {text: {\n${lines.join(',\n')}\n}});`);
}

let rebuild;

/** Makes the button afresh with the words set, after a moment's pause in typing, as an app makes it once. */
function wordsChanged () {
    showTypeScript();
    clearTimeout(rebuild);
    rebuild = setTimeout(createButton, 300);
}

/** One row of the words table: its key, and a box whose placeholder is the English. */
function wordRow (body, key, english, set, id) {
    const row = body.insertRow();
    row.insertCell().innerHTML = `<code>${key}</code>`;
    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = english;
    input.setAttribute('aria-label', key);
    input.addEventListener('input', () => {
        set(input.value);
        wordsChanged();
    });
    wordInputs[id] = input;
    row.insertCell().append(input);
}

function buildWordsTable () {
    const body = $('words');
    for (const [key, english] of Object.entries(ENGLISH)) {
        // A failure's English is shown with the details the preview gives that kind of failure.
        const placeholder = isError(key) ?
            english(FAILURES[CODE_FOR_KEY[key]]?.params({webId: EXAMPLE_WEB_ID}) ?? {}) :
            english;
        wordRow(body, key, placeholder, (value) => {
            words[key] = value;
        }, key);
    }
}

/** Sets the words to the theme's, or to the English where it has none, in the table and on the button. */
function applyThemeWords () {
    words = {...theme().words};
    for (const [key, input] of Object.entries(wordInputs)) input.value = words[key] ?? '';
    showTypeScript();
    createButton();
}

/*
 * The code's colours: just enough highlighting for the CSS and TypeScript this page writes, with no library.
 */

/** Escapes text for HTML. */
const escapeHtml = (text) => text.replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);

/** Text in a span of one of the code's colours. */
const token = (kind, text) => `<span class="tok-${kind}">${escapeHtml(text)}</span>`;

/** The CSS this page writes, a line at a time: a comment, a selector, or a custom property and its value. */
function highlightCss (code) {
    return code.split('\n').map((line) => {
        if (/^\s*\/\*.*\*\/\s*$/.test(line)) return token('comment', line);
        const rule = /^(\s*)([^{]+?)(\s*\{\s*)$/.exec(line);
        if (rule) return escapeHtml(rule[1]) + token('selector', rule[2]) + escapeHtml(rule[3]);
        const declaration = /^(\s*)(--[\w-]+)(\s*:\s*)(.*?)(;?)$/.exec(line);
        if (declaration) {
            const [, indent, name, colon, value, end] = declaration;
            return escapeHtml(indent) + token('name', name) + escapeHtml(colon) + token('value', value) + escapeHtml(end);
        }
        return escapeHtml(line);
    }).join('\n');
}

/** The pieces of TypeScript this page writes that get a colour of their own, in the order they're tried. */
const TYPESCRIPT = new RegExp(
    /(?<comment>\/\/[^\n]*)|(?<string>'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)/.source +
    /|\b(?<keyword>import|from|const|let|return|export)\b/.source +
    /|(?<call>[A-Za-z_$][\w$]*)(?=\s*\()|(?<key>[A-Za-z_$][\w$]*)(?=\s*:)/.source,
    'g'
);

/** The TypeScript this page writes: comments, strings, keywords, calls and keys. */
function highlightTypeScript (code) {
    let html = '';
    let last = 0;
    for (const match of code.matchAll(TYPESCRIPT)) {
        const [kind, text] = Object.entries(match.groups).find(([, value]) => value !== undefined);
        const colour = {comment: 'comment', string: 'string', keyword: 'keyword', call: 'name', key: 'value'}[kind];
        html += escapeHtml(code.slice(last, match.index)) + token(colour, text);
        last = match.index + match[0].length;
    }
    return html + escapeHtml(code.slice(last));
}

/*
 * The bars between panes, which resize them when dragged, or moved with the arrow keys once focused. The sizes are
 * remembered in this browser, where it lets the page.
 */

const SIZES_KEY = 'solid-save-button-playground-sizes';

function setUpSplitters () {
    const workspace = document.querySelector('.workspace');
    const main = document.querySelector('.workspace__main');
    const stagePanel = document.querySelector('.stage-panel');
    const narrow = window.matchMedia('(max-width: 64rem)');
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const MIN = {main: 20 * rem, controls: 12 * rem, tuning: 14 * rem, snippets: 6 * rem, code: 10 * rem, styling: 6 * rem};
    const snippetsBox = document.querySelector('.snippets');
    const tuningBox = document.querySelector('.tuning');
    let sizes = {};
    try {
        sizes = JSON.parse(localStorage.getItem(SIZES_KEY)) ?? {};
    } catch {
        // No storage: the sizes start afresh on each visit.
    }

    const clamp = (value, min, max) => Math.round(Math.max(min, Math.min(value, max)));
    const width = (selector) => document.querySelector(selector).getBoundingClientRect().width;
    const height = (selector) => document.querySelector(selector).getBoundingClientRect().height;
    const gutter = () => width('.splitter--columns');

    /** The width the three columns share, without the workspace's padding and the bars between them. */
    const available = () => {
        const style = getComputedStyle(workspace);
        return workspace.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 2 * gutter();
    };

    /** The least the preview can be: its heading, the button's bar and the work, with the panel's padding. */
    const previewMin = () => {
        const style = getComputedStyle(stagePanel);
        const head = stagePanel.querySelector('.panel-head');
        return parseFloat(style.paddingTop) + parseFloat(style.paddingBottom) + 2 * parseFloat(style.borderTopWidth) +
            head.offsetHeight + parseFloat(getComputedStyle(head).marginBottom) + 2 +
            stagePanel.querySelector('.stage__bar').offsetHeight + stagePanel.querySelector('.stage__work').offsetHeight;
    };

    /** Sets the sizes, each kept within what leaves the others room, and remembers them. */
    const apply = ({controls, tuning, snippets, code, styling}, remember = false) => {
        if (narrow.matches) return;
        const room = available() - MIN.main;
        tuning = clamp(tuning, MIN.tuning, room - MIN.controls);
        controls = clamp(controls, MIN.controls, room - tuning);
        const tall = main.clientHeight - previewMin() - height('.webid-panel') - 2 * height('.splitter--rows');
        snippets = clamp(snippets, MIN.snippets, tall);
        code = clamp(code, MIN.code, snippetsBox.clientWidth - gutter() - MIN.code);
        styling = clamp(styling, MIN.styling, tuningBox.clientHeight - gutter() - MIN.styling);
        workspace.style.setProperty('--controls-width', `${controls}px`);
        workspace.style.setProperty('--tuning-width', `${tuning}px`);
        main.style.setProperty('--snippets-height', `${snippets}px`);
        snippetsBox.style.setProperty('--css-width', `${code}px`);
        tuningBox.style.setProperty('--styling-height', `${styling}px`);
        sizes = {controls, tuning, snippets, code, styling};
        if (!remember) return;
        try {
            localStorage.setItem(SIZES_KEY, JSON.stringify(sizes));
        } catch {
            // No storage: the sizes last until the page is left.
        }
    };

    const current = () => ({
        controls: width('.controls'),
        tuning: width('.tuning'),
        snippets: height('.snippets'),
        code: width('.snippet'),
        styling: height('.tune-panel')
    });

    /** The sizes after moving a bar by `dx` across or `dy` down from where the sizes were `start`. */
    const moved = (split, start, dx, dy) => ({
        // The bar beside the preview widens the controls as it moves left.
        controls: () => ({...start, controls: start.controls - dx}),
        // The bar between the controls and the styling moves the space from one to the other.
        tuning: () => ({...start, controls: start.controls + dx, tuning: start.tuning - dx}),
        // The bars above and below the WebID, which never changes height, make the code taller as they move up.
        preview: () => ({...start, snippets: start.snippets - dy}),
        snippets: () => ({...start, snippets: start.snippets - dy}),
        // The bar between the CSS and the TypeScript widens the CSS as it moves right.
        code: () => ({...start, code: start.code + dx}),
        // The bar between the styling and the strings makes the styling taller as it moves down.
        styling: () => ({...start, styling: start.styling + dy})
    })[split]();

    for (const splitter of document.querySelectorAll('.splitter')) {
        const split = splitter.dataset.split;
        splitter.addEventListener('pointerdown', (event) => {
            event.preventDefault();
            splitter.setPointerCapture(event.pointerId);
            splitter.classList.add('splitter--dragging');
            workspace.classList.add('workspace--dragging');
            const start = current();
            const move = (moveEvent) => {
                apply(moved(split, start, moveEvent.clientX - event.clientX, moveEvent.clientY - event.clientY));
            };
            const stop = () => {
                splitter.removeEventListener('pointermove', move);
                splitter.classList.remove('splitter--dragging');
                workspace.classList.remove('workspace--dragging');
                apply(sizes, true);
            };
            splitter.addEventListener('pointermove', move);
            splitter.addEventListener('pointerup', stop, {once: true});
            splitter.addEventListener('pointercancel', stop, {once: true});
        });
        splitter.addEventListener('keydown', (event) => {
            const step = event.shiftKey ? 64 : 16;
            const [dx, dy] = {ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step]}[event.key] ?? [];
            if (dx === undefined) return;
            event.preventDefault();
            apply(moved(split, current(), dx, dy), true);
        });
    }

    // The sizes remembered, or the stylesheet's own, kept within the window as it changes.
    const restore = () => apply({...current(), ...sizes});
    restore();
    window.addEventListener('resize', restore);
}

/*
 * The page.
 */

/** Makes the button afresh, as an app does once, so that new words take effect, and shows the current state. */
function createButton () {
    const old = container();
    const fresh = old.cloneNode(false);
    fresh.className = '';
    old.replaceWith(fresh);
    button = createSolidSaveButton(fresh, {text: textOption()});
    attachHandlers();
    button.show(state);
    applyLook();
}

const icon = (paths) => `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"
    fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
const COPY_ICON = icon('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>');
const TICK_ICON = icon('<path d="M4 12.5l5 5L20 6.5"/>');
const RESET_ICON = icon('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>');

/** Adds a copy button to the top right of each `.copyable` block, as the project site has on its commands. */
function addCopyButtons () {
    for (const block of document.querySelectorAll('.copyable')) {
        const pre = block.querySelector('pre');
        const label = 'Copy';
        const copy = document.createElement('button');
        copy.type = 'button';
        copy.className = 'copy-code';
        copy.innerHTML = COPY_ICON;
        copy.setAttribute('aria-label', label);
        copy.title = label;

        // If the browser won't let the page write to the clipboard, try the older copy command, from a box off the
        // page, so nothing on the page is left selected.
        const copyFromOffPage = () => {
            const box = document.createElement('textarea');
            box.value = pre.textContent.trimEnd();
            box.setAttribute('readonly', '');
            box.style.cssText = 'position: fixed; top: 0; left: -9999px; opacity: 0;';
            document.body.append(box);
            box.select();
            const copied = document.execCommand('copy');
            box.remove();
            copy.focus({preventScroll: true});
            return copied;
        };

        let reset;
        copy.addEventListener('click', async () => {
            let copied;
            try {
                await navigator.clipboard.writeText(pre.textContent.trimEnd());
                copied = true;
            } catch {
                copied = copyFromOffPage();
            }
            if (copied) {
                copy.innerHTML = TICK_ICON;
                copy.classList.add('copy-code--done');
                copy.setAttribute('aria-label', 'Copied');
            } else {
                copy.setAttribute('aria-label', 'Couldn’t copy: select the text to copy it');
            }
            clearTimeout(reset);
            reset = setTimeout(() => {
                copy.innerHTML = COPY_ICON;
                copy.classList.remove('copy-code--done');
                copy.setAttribute('aria-label', label);
            }, 2000);
        });
        block.append(copy);
    }
}

async function start () {
    fillMenu($('pod-failure'), CONNECT_FAILURES);
    $('pod-failure').value = 'profile-unreadable';
    fillMenu($('local-outcome'), LOCAL_SAVE_FAILURES, {label: 'Works', value: 'works'});
    fillMenu($('pod-outcome'), POD_SAVE_FAILURES, {label: 'Works', value: 'works'});
    $('pod-outcome').add(new Option('The session has lapsed, so it logs in again', 'logging-in'), 1);
    fillMenu($('connect-outcome'), CONNECT_FAILURES, {label: 'Works', value: 'works'});
    for (const [key, {label}] of Object.entries(THEMES)) $('theme').add(new Option(label, key));
    addCopyButtons();
    buildWordsTable();
    showTypeScript();
    await loadProperties();
    buildPropertyTable();
    createButton();
    syncControls();
    setUpSplitters();

    for (const id of ['pod-status', 'pod-failure', 'work-status', 'work-failure']) {
        $(id).addEventListener('change', () => show(stateFromControls()));
    }
    $('work').addEventListener('input', () => button.showUnsaved());
    // A theme starts afresh: its own properties and words, over the defaults, with nothing set by hand.
    $('theme').addEventListener('change', () => {
        overrides = {};
        buildPropertyTable();
        applyLook();
        applyThemeWords();
    });
}

start();
