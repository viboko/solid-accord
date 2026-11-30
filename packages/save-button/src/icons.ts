/**
 * The button's icons, as SVG markup: line icons drawn on a 24-unit grid, and Solid's logo.
 */

const LINE_ICONS = {
    /** The save icon at rest: an arrow into a folder. The spinner, tick and alert take its place in other states. */
    save: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>' +
        '<path d="M12 10.5v6"/><path d="M9.5 14 12 16.5l2.5-2.5"/>',

    /** Where saves go with no Pod connected: this computer. */
    device: '<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M1.5 20h21"/>',
    spin: '<circle cx="12" cy="12" r="8" stroke-dasharray="34 60"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5"/><path d="M12 16.5v.01"/>',

    /** "More", which opens the Pod panel's menu. */
    more: '<circle cx="5.5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="18.5" cy="12" r="1"/>',

    /** Disconnecting a Pod: an arrow out of a door. */
    disconnect: '<path d="M14 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-2"/>' +
        '<path d="M10 12h10"/><path d="M17 9l3 3-3 3"/>',
    open: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'
};

export type IconName = keyof typeof LINE_ICONS | 'pod';

// Solid's logo, shaded: its hexagon, with the S cut out of it and the faint fold on the S.
const SOLID_HEX = '<path d="M93.15102 275.19708l-57.1148-99.0597c-5.30816-9.1852-5.30816-20.50408 0-29.66326l57.1148-99.08572' +
    'c5.33418-9.21122 15.14388-14.85765 25.73418-14.85765h114.2296c10.5903 0 20.42602 5.64643 25.73418 14.85765l57.16684 ' +
    '99.03368c5.30816 9.1852 5.30816 20.50408 0 29.66326L258.875 275.2231c-5.33418 9.21122-15.14388 14.85765-25.73418 ' +
    '14.85765H118.93724c-10.64234 0-20.45204-5.67245-25.78622-14.88367z"/>';
const SOLID_S = '<path d="M118.46888 142.2328h117.53418c1.48316 0 2.65408-1.19695 2.65408-2.65409v-22.03928c0-14.6495-' +
    '11.89132-26.54085-26.54081-26.54085h-70.56735c-20.5301-.026-37.15722 16.60105-37.15722 37.13115-.02594 7.83214 ' +
    '6.271 14.10306 14.07712 14.10306zM129.99592 239.60116H200.225c21.20663 0 38.43214-17.22551 38.43214-38.43214 ' +
    '0-7.07755-5.72449-12.82806-12.82806-12.82806H106.94184c-1.45715 0-2.55005 1.17091-2.55005 2.55v23.05408c-.02597 ' +
    '14.18112 11.47505 25.65612 25.60413 25.65612z"/><path d="M109.59592 139.3185l87.66275 87.66276c5.80255 5.80255 ' +
    '15.19592 5.80255 20.99847 0l15.19592-15.19592c5.80255-5.80255 5.80255-15.19591 0-20.99847l-87.63673-87.66275c-' +
    '5.80255-5.80255-15.19592-5.80255-20.99847 0l-15.19592 15.19592c-5.8546 5.80255-5.8546 15.22194-.02602 20.99847z"/>';
const SOLID_SHADE = '<path d="M198.6898 228.46443l-51.4944-40.12347h11.39695zM144.35918 101.66698l40.56582 40.56581h13.7648z"/>';

/** How many Solid logos have been drawn, to give each one's mask an ID of its own. */
let masks = 0;

/**
 * Returns an icon as SVG markup. It's marked `aria-hidden`, so screen readers skip it and read the label of the button
 * it's in instead.
 */
export const icon = (name: IconName, className = ''): string => {
    if (name === 'pod') {
        // The S is cut out of the hexagon with a mask, so whatever is behind the icon shows through it. Each icon
        // needs a mask of its own, since an ID can only be used once in a page.
        const id = `solid-save-button-mask-${++masks}`;
        return `<svg class="ssb-icon ssb-icon--pod ${className}" viewBox="26 11 300 300" aria-hidden="true">` +
            `<defs><mask id="${id}" maskUnits="userSpaceOnUse" x="26" y="11" width="300" height="300">` +
            `<rect x="26" y="11" width="300" height="300" fill="#fff"/><g fill="#000">${SOLID_S}</g></mask></defs>` +
            `<g mask="url(#${id})" fill="currentColor">${SOLID_HEX}</g>` +
            `<g fill="currentColor" opacity="0.3">${SOLID_SHADE}</g></svg>`;
    }
    const spin = name === 'spin' ? ' ssb-icon--spin' : '';
    return `<svg class="ssb-icon${spin} ${className}" viewBox="0 0 24 24" aria-hidden="true">${LINE_ICONS[name]}</svg>`;
};
