(() => {
    'use strict';
    const root = document.documentElement;
    // iOS browsers also use WebKit, including Chrome and Firefox on iOS.
    const ua = navigator.userAgent;
    if (/(?:Chrome|Chromium|Edg|OPR)\//.test(ua)) {
        root.dataset.auroraRenderer = 'chromium';
    } else if (/AppleWebKit\//.test(ua)) {
        root.dataset.auroraRenderer = 'webkit';
    }
    const apply = enabled => root.classList.toggle('aurora-refraction-disabled', !enabled);
    try {
        apply(localStorage.getItem('aurora-liquid-glass') !== 'false');
    } catch {
        // File frames may not have access to the parent's storage.
    }
    window.addEventListener('message', event => {
        if (event.source !== window.parent || event.data?.type !== 'liquidGlassChange') return;
        apply(event.data.enabled !== false);
    });
    window.addEventListener('storage', event => {
        if (event.key === 'aurora-liquid-glass') apply(event.newValue !== 'false');
    });
    if (window.parent !== window) {
        window.parent.postMessage({ type: 'auroraGlassReady' }, '*');
    }
})();
