import React from 'react';
import { createRoot } from 'react-dom/client';
import { LiquidGlass } from '@specy/liquid-glass-react';

const toolbar = document.querySelector('nav[data-liquid-glass-toolbar]');

if (toolbar) {
    let glassInstance = null;
    const target = document.body;
    const host = document.createElement('span');
    host.className = 'specy-liquid-glass-host';
    host.setAttribute('aria-hidden', 'true');
    host.setAttribute('data-html2canvas-ignore', 'true');
    toolbar.setAttribute('data-html2canvas-ignore', 'true');
    toolbar.prepend(host);

    const ignoreIframes = (node) => {
        if (!node || node.nodeType !== Node.ELEMENT_NODE) return;
        if (node.matches('iframe')) node.setAttribute('data-html2canvas-ignore', 'true');
        node.querySelectorAll('iframe').forEach((frame) => {
            frame.setAttribute('data-html2canvas-ignore', 'true');
        });
    };

    document.querySelectorAll('iframe').forEach((frame) => {
        frame.setAttribute('data-html2canvas-ignore', 'true');
    });

    const frameObserver = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
            mutation.addedNodes.forEach(ignoreIframes);
        });
    });
    frameObserver.observe(target, { childList: true, subtree: true });

    const glassRoot = createRoot(host);
    glassRoot.render(React.createElement(LiquidGlass, {
        glassStyle: {
            depth: 36,
            segments: 32,
            radius: 36,
            tint: null,
            reflectivity: 1,
            transmission: 1,
            thickness: 100,
            dispersion: 10,
            roughness: 0
        },
        targetElement: target,
        style: 'width:100%;height:100%;pointer-events:none;',
        wrapperStyle: {
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
            zIndex: 0
        },
        onReady: (instance) => {
            glassInstance = instance;
            glassInstance.forcePositionUpdate();
        }
    }));

    window.addEventListener('liquidGlassToolbarScroll', () => {
        glassInstance?.forcePositionUpdate();
    });
}
