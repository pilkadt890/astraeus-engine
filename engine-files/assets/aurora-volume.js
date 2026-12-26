(() => {
    'use strict';
    const masterKey = 'aurora-master-volume';
    const itemsKey = 'aurora-item-volumes';
    const clamp = value => Math.max(0, Math.min(100, Number(value) || 0));
    const read = (key, fallback) => {
        try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
    };
    const write = (key, value) => {
        try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
    };
    let master = clamp(read(masterKey, 100));
    let items = read(itemsKey, {});
    if (!items || typeof items !== 'object' || Array.isArray(items)) items = {};
    let activeKey = null, activeFrame = null, generation = 0;
    const mediaState = new WeakMap();
    const slider = document.getElementById('itemVolume');
    const valueLabel = document.getElementById('itemVolumeValue');
    const reset = document.getElementById('itemVolumeReset');
    const effective = () => activeKey && Object.hasOwn(items, activeKey) ? clamp(items[activeKey]) : master;
    const updateUI = () => {
        if (!slider) return;
        slider.value = String(effective());
        valueLabel.textContent = effective() + '%';
        const overridden = activeKey && Object.hasOwn(items, activeKey);
        reset.disabled = !overridden;
        reset.title = overridden ? 'Use master volume' : 'Following master volume';
        slider.setAttribute('aria-valuetext', effective() + ' percent');
    };
    const applyMedia = (media, token) => {
        if (token !== generation) return;
        const factor = effective() / 100;
        let state = mediaState.get(media);
        if (!state) {
            state = { base: media.volume, applied: media.volume };
            mediaState.set(media, state);
        } else if (Math.abs(media.volume - state.applied) > .001) {
            // Preserve a volume change made by the player itself.
            state.base = Math.min(1, factor ? media.volume / factor : media.volume);
        }
        const target = Math.max(0, Math.min(1, state.base * factor));
        state.applied = target;
        try { if (Math.abs(media.volume - target) > .001) media.volume = target; } catch {}
    };
    let currentDocuments = new WeakSet();
    const attach = (doc, token) => {
        if (!doc?.documentElement || token !== generation || currentDocuments.has(doc)) return;
        currentDocuments.add(doc);
        const visit = frame => {
            try { attach(frame.contentDocument, token); } catch {}
        };
        const visitMedia = media => {
            if (!media?.matches?.('audio,video') || token !== generation) return;
            applyMedia(media, token);
        };
        doc.querySelectorAll('audio,video').forEach(visitMedia);
        doc.querySelectorAll('iframe,frame').forEach(visit);
        doc.addEventListener('play', event => visitMedia(event.target), true);
        doc.addEventListener('volumechange', event => visitMedia(event.target), true);
        doc.addEventListener('load', event => {
            if (event.target?.matches?.('iframe,frame')) visit(event.target);
        }, true);
    };
    const refresh = () => {
        updateUI();
        const seen = new WeakSet();
        const visit = doc => {
            if (!doc?.documentElement || seen.has(doc)) return;
            seen.add(doc);
            doc.querySelectorAll('audio,video').forEach(media => applyMedia(media, generation));
            doc.querySelectorAll('iframe,frame').forEach(frame => {
                try { visit(frame.contentDocument); } catch {}
            });
        };
        try { visit(activeFrame?.contentDocument); } catch {}
    };
    const activate = (key, frame) => {
        activeKey = key || null;
        activeFrame = frame || null;
        generation++;
        currentDocuments = new WeakSet();
        if (activeFrame) {
            try { attach(activeFrame.contentDocument, generation); } catch {}
        }
        updateUI();
    };
    slider?.addEventListener('input', () => {
        if (!activeKey) return;
        Object.defineProperty(items, activeKey, { value: clamp(slider.value), writable: true, enumerable: true, configurable: true });
        write(itemsKey, items);
        refresh();
    });
    reset?.addEventListener('click', () => {
        if (!activeKey) return;
        delete items[activeKey];
        write(itemsKey, items);
        refresh();
    });
    window.auroraVolume = {
        activate,
        reset() {
            master = 100;
            items = {};
            write(masterKey, master);
            write(itemsKey, items);
            refresh();
        },
        setMaster(value) {
            master = clamp(value);
            write(masterKey, master);
            refresh();
        }
    };
    window.addEventListener('storage', event => {
        if (event.key === masterKey) master = clamp(read(masterKey, 100));
        else if (event.key === itemsKey) items = read(itemsKey, {}) || {};
        else return;
        refresh();
    });
    updateUI();
})();
