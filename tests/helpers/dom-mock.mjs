// ============================================================================
// tests/helpers/dom-mock.mjs
// Node.js 22 標準テストランナー用 軽量ブラウザ・DOM・Storageモック
// ============================================================================

export const storageMap = new Map();
export const domElements = new Map();

function makeClassList(initial = []) {
    const set = new Set(initial);
    return {
        add: (...c) => c.forEach(x => set.add(x)),
        remove: (...c) => c.forEach(x => set.delete(x)),
        toggle: (x, force) => {
            if (force === undefined) {
                if (set.has(x)) { set.delete(x); return false; }
                set.add(x); return true;
            }
            if (force) set.add(x); else set.delete(x);
            return Boolean(force);
        },
        contains: (x) => set.has(x),
        _set: set
    };
}

export function makeEl(id = '', tag = 'div') {
    const attrs = new Map();
    const el = {
        id,
        tagName: tag.toUpperCase(),
        style: {},
        dataset: {},
        className: '',
        classList: makeClassList(),
        innerText: '',
        textContent: '',
        innerHTML: '',
        value: '',
        src: '',
        disabled: false,
        title: '',
        children: [],
        parentNode: null,
        listeners: {},
        setAttribute(k, v) {
            attrs.set(k, String(v));
            if (k === 'src') this.src = String(v);
        },
        getAttribute(k) {
            return attrs.has(k) ? attrs.get(k) : null;
        },
        removeAttribute(k) {
            attrs.delete(k);
            if (k === 'src') this.src = '';
        },
        appendChild(c) {
            c.parentNode = this;
            this.children.push(c);
            if (c.id) domElements.set(c.id, c);
            return c;
        },
        removeChild(c) {
            this.children = this.children.filter(x => x !== c);
            c.parentNode = null;
        },
        remove() {
            if (this.id && domElements.get(this.id) === this) domElements.delete(this.id);
            if (this.parentNode) this.parentNode.removeChild(this);
        },
        addEventListener(ev, fn) {
            (this.listeners[ev] ||= []).push(fn);
        },
        querySelector: () => null,
        querySelectorAll: () => [],
        focus() {}
    };
    if (id) domElements.set(id, el);
    return el;
}

export function installDomMock() {
    globalThis.localStorage = {
        getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
        setItem: (k, v) => storageMap.set(k, String(v)),
        removeItem: (k) => storageMap.delete(k),
        clear: () => storageMap.clear()
    };

    const docListeners = new Map();
    const winListeners = new Map();
    const makeEmitter = (map) => ({
        addEventListener(ev, fn) {
            if (!map.has(ev)) map.set(ev, []);
            map.get(ev).push(fn);
        },
        removeEventListener(ev, fn) {
            if (!map.has(ev)) return;
            map.set(ev, map.get(ev).filter(f => f !== fn));
        },
        dispatchEvent(evObj) {
            const list = map.get(evObj?.type) || [];
            list.forEach(fn => fn(evObj));
        }
    });
    const docEmitter = makeEmitter(docListeners);
    const winEmitter = makeEmitter(winListeners);

    const bodyEl = makeEl('__body__', 'body');
    globalThis.document = {
        body: bodyEl,
        documentElement: makeEl('__html__', 'html'),
        hidden: false,
        visibilityState: 'visible',
        getElementById: (id) => domElements.get(id) || null,
        createElement: (tag) => makeEl('', tag),
        querySelector: (sel) => {
            if (sel.startsWith('#')) return domElements.get(sel.slice(1).split(' ')[0]) || null;
            return null;
        },
        querySelectorAll: () => [],
        addEventListener: docEmitter.addEventListener,
        removeEventListener: docEmitter.removeEventListener,
        dispatchEvent: docEmitter.dispatchEvent
    };

    globalThis.window = globalThis;
    globalThis.window.location = {
        href: 'https://mr-p4754.github.io/study-quest-rpg/',
        search: '',
        pathname: '/study-quest-rpg/',
        origin: 'https://mr-p4754.github.io'
    };
    globalThis.window.history = { replaceState: () => {} };
    globalThis.window.addEventListener = winEmitter.addEventListener;
    globalThis.window.removeEventListener = winEmitter.removeEventListener;
    globalThis.window.dispatchEvent = winEmitter.dispatchEvent;
    globalThis.alert = () => {};
    globalThis.confirm = () => true;
    globalThis.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16);
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
    globalThis.AudioContext = undefined;
    globalThis.webkitAudioContext = undefined;
}

export function resetDomMock() {
    storageMap.clear();
    for (const key of Array.from(domElements.keys())) {
        if (key !== '__body__' && key !== '__html__') {
            domElements.delete(key);
        }
    }
}
