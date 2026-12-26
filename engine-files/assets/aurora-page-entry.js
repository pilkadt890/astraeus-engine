(() => {
    const root = document.documentElement;
    let animationsEnabled = true;
    try {
        animationsEnabled = localStorage.getItem('aurora-animations') !== 'false';
    } catch (error) {
        // Keep the entrance available when browser storage is restricted.
    }
    const motionAllowed = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (animationsEnabled && motionAllowed) {
        root.classList.add('page-entering');
        window.setTimeout(() => root.classList.remove('page-entering'), 1100);
    }

    window.addEventListener('message', event => {
        if (event.data?.type === 'animationsChange' && !event.data.enabled) {
            root.classList.remove('page-entering');
        }
    });
})();
