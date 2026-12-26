(() => {
    if (window.parent === window) return;
    let frame = 0;
    let gestureDelta = 0;
    let scrollDelta = 0;
    let lastGesture = -Infinity;
    let touchY = null;
    const positions = new WeakMap();
    const handledByParent = () => document.documentElement.hasAttribute('data-aurora-scroll-handled');
    const rootTop = () => window.scrollY || document.scrollingElement?.scrollTop || 0;
    const flush = () => {
        frame = 0;
        const delta = gestureDelta || scrollDelta;
        gestureDelta = scrollDelta = 0;
        if (!delta || handledByParent()) return;
        window.parent.postMessage({ type: 'aurora-nav-scroll', delta }, '*');
    };
    const queue = (delta, gesture) => {
        if (!Number.isFinite(delta) || !delta || handledByParent()) return;
        if (gesture) {
            gestureDelta += delta;
            lastGesture = performance.now();
        } else {
            // Wheel and touch already report the same movement.
            if (performance.now() - lastGesture < 50) return;
            scrollDelta += delta;
        }
        if (!frame) frame = requestAnimationFrame(flush);
    };
    document.addEventListener('scroll', event => {
        const target = event.target === document ? document : event.target;
        if (!target || typeof target !== 'object') return;
        const top = target === document ? rootTop() : target.scrollTop;
        const previous = positions.get(target) ?? (target === document ? 0 : top);
        positions.set(target, top);
        queue(top - previous, false);
    }, { passive: true, capture: true });
    document.addEventListener('wheel', event => {
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1;
        queue(event.deltaY * unit, true);
    }, { passive: true, capture: true });
    document.addEventListener('touchstart', event => {
        touchY = event.touches[0]?.clientY ?? null;
    }, { passive: true, capture: true });
    document.addEventListener('touchmove', event => {
        const next = event.touches[0]?.clientY;
        if (touchY !== null && next !== undefined) queue(touchY - next, true);
        touchY = next ?? null;
    }, { passive: true, capture: true });
    const endTouch = () => { touchY = null; };
    document.addEventListener('touchend', endTouch, { passive: true, capture: true });
    document.addEventListener('touchcancel', endTouch, { passive: true, capture: true });
})();
