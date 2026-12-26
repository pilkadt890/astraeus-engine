(() => {
    'use strict';

    const settings = {
        bezelWidth: 41,
        glassThickness: 150,
        toolbarGlassThickness: 450,
        refractionScale: 1.5,
        specularOpacity: 1,
        blur: 1.2
    };

    // Reuse expensive canvas textures across page loads within this tab.
    // Storage is optional (including on file: URLs); the memory cache remains
    // available when the browser blocks storage or its quota is exhausted.
    const texturePrefix = 'aurora-glass-texture-v1:';
    const textureIndex = texturePrefix + 'index';
    const readTexture = key => {
        try {
            const value = sessionStorage.getItem(texturePrefix + key);
            return value?.startsWith('data:image/png') ? value : null;
        } catch { return null; }
    };
    const saveTexture = (key, value) => {
        if (value.length > 256000) return;
        const write = () => {
            try {
                const storageKey = texturePrefix + key;
                let entries = JSON.parse(sessionStorage.getItem(textureIndex) || '[]');
                entries = entries.filter(entry => entry.key !== storageKey);
                entries.push({ key: storageKey, size: value.length });
                let size = entries.reduce((total, entry) => total + entry.size, 0);
                while (entries.length > 32 || size > 1500000) {
                    const old = entries.shift();
                    sessionStorage.removeItem(old.key);
                    size -= old.size;
                }
                sessionStorage.setItem(storageKey, value);
                sessionStorage.setItem(textureIndex, JSON.stringify(entries));
            } catch { /* Storage may be unavailable or full. */ }
        };
        if ('requestIdleCallback' in window) window.requestIdleCallback(write, { timeout: 3000 });
        else window.setTimeout(write, 1000);
    };

    // Reuse generated PNGs for identical lens parameters. Bound the cache for resizes.
    const mapCache = new Map();
    function createLiquidGlassMap(doc, width, height, radius, bezelWidth, specular, displacementStrength, toolbarLens, suppressTopHighlight = false, highlightOpacity = 1) {
        const key = JSON.stringify([width, height, radius, bezelWidth, specular, displacementStrength, toolbarLens, suppressTopHighlight, highlightOpacity]);
        if (mapCache.has(key)) return mapCache.get(key);
        const stored = readTexture('map:' + key);
        if (stored) {
            if (mapCache.size >= 24) mapCache.delete(mapCache.keys().next().value);
            mapCache.set(key, stored);
            return stored;
        }
        const canvas = doc.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        const image = context.createImageData(width, height);
        const centerX = width / 2;
        const centerY = height / 2;
        const cornerX = width / 2 - radius;
        const cornerY = height / 2 - radius;
        const lightX = -0.5;
        const lightY = -Math.sqrt(0.75);
        const columns = Array.from({ length: width }, (_, x) => {
            const dx = x + 0.5 - centerX;
            const qx = Math.abs(dx) - cornerX;
            return { dx, qx, outside: Math.max(qx, 0) };
        });

        for (let y = 0; y < height; y++) {
            const dy = y + 0.5 - centerY;
            const qy = Math.abs(dy) - cornerY;
            const outsideY = Math.max(qy, 0);
            for (let x = 0; x < width; x++) {
                const offset = (y * width + x) * 4;
                const { dx, qx, outside: outsideX } = columns[x];
                // Only the rounded corners need a two-dimensional distance.
                const outsideDistance = outsideX && outsideY
                    ? Math.hypot(outsideX, outsideY)
                    : outsideX || outsideY;
                const signedDistance = outsideDistance + Math.min(Math.max(qx, qy), 0) - radius;
                let normalX = 0;
                let normalY = 0;

                if (outsideDistance > 0) {
                    normalX = Math.sign(dx) * outsideX / outsideDistance;
                    normalY = Math.sign(dy) * outsideY / outsideDistance;
                } else if (qx > qy) {
                    normalX = Math.sign(dx);
                } else {
                    normalY = Math.sign(dy);
                }

                if (specular) {
                    const edgeDepth = -signedDistance;
                    const edgeFalloff = Math.max(0, 1 - edgeDepth / bezelWidth);
                    const light = Math.max(0, normalX * lightX + normalY * lightY);
                    const fadePosition = Math.min(1, Math.max(0, ((y + 0.5) / height - 0.12) / 0.35));
                    const topFade = suppressTopHighlight ? fadePosition * fadePosition * (3 - 2 * fadePosition) : 1;
                    const alpha = Math.round(255 * Math.pow(edgeFalloff, 1.4) * Math.pow(light, 1.6) * topFade * highlightOpacity);
                    image.data[offset] = 255;
                    image.data[offset + 1] = 255;
                    image.data[offset + 2] = 255;
                    image.data[offset + 3] = alpha;
                } else {
                    const refractionDepth = Math.min(width, height) / 2;
                    const edgeFalloff = signedDistance <= 0
                        ? Math.max(0, 1 + signedDistance / bezelWidth)
                        : 0;
                    const faceFalloff = signedDistance <= 0
                        ? Math.max(0, 1 + signedDistance / refractionDepth)
                        : 0;
                    // A smooth lens field avoids the nearest-edge normal flipping
                    // abruptly along the middle of a long toolbar.
                    const refractionX = toolbarLens ? -dx / centerX : normalX;
                    const refractionY = toolbarLens ? -dy / centerY : normalY;
                    const strength = toolbarLens
                        ? (signedDistance <= 0 ? 0.48 + 0.52 * edgeFalloff : 0) * displacementStrength
                        : Math.max(edgeFalloff, faceFalloff * 0.35) * displacementStrength;
                    image.data[offset] = 128 + refractionX * strength * 127;
                    image.data[offset + 1] = 128 + refractionY * strength * 127;
                    image.data[offset + 2] = 0;
                    image.data[offset + 3] = 255;
                }
            }
        }

        context.putImageData(image, 0, 0);
        const url = canvas.toDataURL('image/png');
        if (mapCache.size >= 24) mapCache.delete(mapCache.keys().next().value);
        mapCache.set(key, url);
        saveTexture('map:' + key, url);
        return url;
    }

    // WebKit does not consistently displace a live backdrop with SVG filters.
    // Render the glass bevel itself into a transparent texture instead.
    const glassMaterialCache = new Map();
    function createGlassSurfaceMaterial(doc, width, height, radius, intensity = 1) {
        const key = (intensity === 1 ? [width, height, radius] : [width, height, radius, intensity]).join('x');
        if (glassMaterialCache.has(key)) return glassMaterialCache.get(key);
        const stored = readTexture('material:' + key);
        if (stored) {
            if (glassMaterialCache.size >= 16) glassMaterialCache.delete(glassMaterialCache.keys().next().value);
            glassMaterialCache.set(key, stored);
            return stored;
        }
        const canvas = doc.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        const pixels = ctx.createImageData(width, height);
        const cx = width / 2, cy = height / 2;
        const r = Math.max(1, Math.min(radius, cx, cy));
        const gauss = (x, center, spread) => Math.exp(-Math.pow((x - center) / spread, 2));
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const dx = x + .5 - cx, dy = y + .5 - cy;
                const qx = Math.abs(dx) - (cx - r), qy = Math.abs(dy) - (cy - r);
                const ox = Math.max(qx, 0), oy = Math.max(qy, 0);
                const outside = Math.hypot(ox, oy);
                const depth = r - outside - Math.min(Math.max(qx, qy), 0);
                if (depth < 0 || depth > 25) continue;
                let nx = 0, ny = 0;
                if (outside > 0) {
                    nx = Math.sign(dx) * ox / outside;
                    ny = Math.sign(dy) * oy / outside;
                } else if (qx > qy) {
                    nx = Math.sign(dx);
                } else {
                    ny = Math.sign(dy);
                }
                const light = Math.max(0, -.55 * nx - .835 * ny);
                const side = Math.abs(nx);
                // Thin specular edge, a broad curved bevel, and a darker inner lip.
                const shine = gauss(depth, 1.1, .9) * (.12 + .30 * light + .12 * side)
                    + gauss(depth, 4.2, 2.5) * (.05 + .17 * light + .06 * side)
                    + gauss(depth, 9, 5) * (.025 + .07 * light);
                const softenedShine = shine * (1 - .7 * Math.max(0, -ny));
                const shade = gauss(depth, 2.5, 1.1) * (.08 + .14 * Math.max(0, ny))
                    + gauss(depth, 12, 5) * .035;
                const alpha = Math.min(.68, softenedShine + shade) * intensity;
                if (!alpha) continue;
                const i = (y * width + x) * 4;
                const tint = Math.max(0, nx) * .7 + Math.max(0, ny) * .25;
                const mix = softenedShine / (softenedShine + shade);
                pixels.data[i] = (250 - 59 * tint) * mix + 18 * (1 - mix);
                pixels.data[i + 1] = (248 - 67 * tint) * mix + 16 * (1 - mix);
                pixels.data[i + 2] = (255 - 12 * tint) * mix + 38 * (1 - mix);
                pixels.data[i + 3] = 255 * alpha;
            }
        }
        ctx.putImageData(pixels, 0, 0);
        const url = canvas.toDataURL('image/png');
        if (glassMaterialCache.size >= 16) glassMaterialCache.delete(glassMaterialCache.keys().next().value);
        glassMaterialCache.set(key, url);
        saveTexture('material:' + key, url);
        return url;
    }

    function installLiquidGlassFilter(doc) {
        if (!doc.body || doc.getElementById('aurora-liquid-glass-filters')) return;

        const svgNamespace = 'http://www.w3.org/2000/svg';
        const svg = doc.createElementNS(svgNamespace, 'svg');
        svg.id = 'aurora-liquid-glass-filters';
        svg.setAttribute('aria-hidden', 'true');
        svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;';

        const defs = doc.createElementNS(svgNamespace, 'defs');
        const addFilter = (id, mapSize, radius, bezelWidth, displacementScale, displacementStrength, toolbarBounds = null) => {
            const filter = doc.createElementNS(svgNamespace, 'filter');
            filter.id = id;
            if (toolbarBounds) {
                // Keep every primitive in the same pixel coordinate system as
                // the toolbar. Percentage subregions can clip a wide backdrop.
                filter.setAttribute('filterUnits', 'userSpaceOnUse');
                filter.setAttribute('primitiveUnits', 'userSpaceOnUse');
                const padding = Math.ceil(displacementScale);
                filter.setAttribute('x', String(-padding));
                filter.setAttribute('y', String(-padding));
                filter.setAttribute('width', String(toolbarBounds.width + padding * 2));
                filter.setAttribute('height', String(toolbarBounds.height + padding * 2));
            } else {
                filter.setAttribute('x', '-25%');
                filter.setAttribute('y', '-25%');
                filter.setAttribute('width', '150%');
                filter.setAttribute('height', '150%');
            }
            filter.setAttribute('color-interpolation-filters', 'sRGB');

            const setToolbarRegion = (element) => {
                if (!toolbarBounds) return;
                element.setAttribute('x', '0');
                element.setAttribute('y', '0');
                element.setAttribute('width', String(toolbarBounds.width));
                element.setAttribute('height', String(toolbarBounds.height));
            };
            const blur = doc.createElementNS(svgNamespace, 'feGaussianBlur');
            blur.setAttribute('in', 'SourceGraphic');
            blur.setAttribute('stdDeviation', toolbarBounds ? '0' : String(settings.blur));
            blur.setAttribute('result', 'softened');
            filter.appendChild(blur);

            const displacementImage = doc.createElementNS(svgNamespace, 'feImage');
            displacementImage.setAttribute('href', createLiquidGlassMap(doc, mapSize.width, mapSize.height, radius, bezelWidth, false, displacementStrength, Boolean(toolbarBounds)));
            displacementImage.setAttribute('x', '0');
            displacementImage.setAttribute('y', '0');
            displacementImage.setAttribute('width', '100%');
            displacementImage.setAttribute('height', '100%');
            displacementImage.setAttribute('preserveAspectRatio', 'none');
            setToolbarRegion(displacementImage);
            displacementImage.setAttribute('result', 'displacementMap');
            filter.appendChild(displacementImage);

            const displacement = doc.createElementNS(svgNamespace, 'feDisplacementMap');
            displacement.setAttribute('in', 'softened');
            displacement.setAttribute('in2', 'displacementMap');
            displacement.setAttribute('scale', String(displacementScale));
            displacement.setAttribute('xChannelSelector', 'R');
            displacement.setAttribute('yChannelSelector', 'G');
            setToolbarRegion(displacement);
            displacement.setAttribute('result', 'refracted');
            filter.appendChild(displacement);

            const saturation = doc.createElementNS(svgNamespace, 'feColorMatrix');
            saturation.setAttribute('in', 'refracted');
            saturation.setAttribute('type', 'saturate');
            saturation.setAttribute('values', '1.3');
            setToolbarRegion(saturation);
            saturation.setAttribute('result', 'refractedSaturated');
            filter.appendChild(saturation);

            const specularImage = doc.createElementNS(svgNamespace, 'feImage');
            const suppressTopHighlight = id === 'auroraLiquidGlassToolbar' || id === 'auroraLiquidGlassOverflow';
            specularImage.setAttribute('href', createLiquidGlassMap(doc, mapSize.width, mapSize.height, radius, bezelWidth, true, displacementStrength, Boolean(toolbarBounds), suppressTopHighlight));
            specularImage.setAttribute('x', '0');
            specularImage.setAttribute('y', '0');
            specularImage.setAttribute('width', '100%');
            specularImage.setAttribute('height', '100%');
            specularImage.setAttribute('preserveAspectRatio', 'none');
            setToolbarRegion(specularImage);
            specularImage.setAttribute('result', 'specularMap');
            filter.appendChild(specularImage);

            const transfer = doc.createElementNS(svgNamespace, 'feComponentTransfer');
            transfer.setAttribute('in', 'specularMap');
            transfer.setAttribute('result', 'specularHighlight');
            setToolbarRegion(transfer);
            const alpha = doc.createElementNS(svgNamespace, 'feFuncA');
            alpha.setAttribute('type', 'linear');
            const toolbarSpecularOpacity = id === 'auroraLiquidGlassOverflow'
                ? (doc.body.classList.contains('dark') ? 0 : 0.2)
                : (toolbarBounds && doc.body.classList.contains('dark') ? 0 : settings.specularOpacity);
            alpha.setAttribute('slope', String(toolbarSpecularOpacity));
            transfer.appendChild(alpha);
            filter.appendChild(transfer);

            const blend = doc.createElementNS(svgNamespace, 'feBlend');
            blend.setAttribute('in', 'specularHighlight');
            blend.setAttribute('in2', 'refractedSaturated');
            blend.setAttribute('mode', 'screen');
            setToolbarRegion(blend);
            filter.appendChild(blend);
            defs.appendChild(filter);
        };

        const addConfiguredFilter = (id, mapSize, radius, displacementStrength = 0.62, toolbarBounds = null, thicknessOverride = 0, bezelOverride = 0) => {
            const bezelWidth = bezelOverride || settings.bezelWidth * mapSize.height / 140;
            const thickness = thicknessOverride || (toolbarBounds ? settings.toolbarGlassThickness : settings.glassThickness);
            const displacementScale = thickness * settings.refractionScale / 6;
            addFilter(id, mapSize, radius, bezelWidth, displacementScale, displacementStrength, toolbarBounds);
        };
        addConfiguredFilter('auroraLiquidGlassPill', { width: 256, height: 96 }, 46);
        addConfiguredFilter('auroraLiquidGlassRounded', { width: 128, height: 128 }, 22);
        // Paint a static bevel on both engines. WebKit also uses native blur
        // where SVG backdrop displacement is unavailable.
        const setGlassSurfaceMaterial = (surface, mapSize, radius, strength) => {
            if (!['webkit', 'chromium'].includes(doc.documentElement.dataset.auroraRenderer)) return;
            const bezelWidth = settings.bezelWidth * mapSize.height / 140;
            const isOverflowMenu = surface.matches('.nav-more-menu');
            const highlightIntensity = isOverflowMenu ? 0.2 : 1;
            const map = createLiquidGlassMap(doc, mapSize.width, mapSize.height, radius, bezelWidth, true, strength, true, true, highlightIntensity);
            surface.style.setProperty('--aurora-glass-specular', `url("${map}")`);
            const material = createGlassSurfaceMaterial(doc, mapSize.width, mapSize.height, radius, highlightIntensity);
            if (material) surface.style.setProperty('--aurora-glass-material', `url("${material}")`);
            if (surface.matches('nav.liquid-glass-toolbar, #gameControlBar, .nav-more-menu')) {
                const darkMap = createLiquidGlassMap(doc, mapSize.width, mapSize.height, radius, bezelWidth, true, strength, true, true, 0.38 * highlightIntensity);
                surface.style.setProperty('--aurora-glass-specular-dark', `url("${darkMap}")`);
            }
        };
        const toolbarSurface = doc.querySelector('.liquid-glass-toolbar') || doc.querySelector('.search-box') || doc.querySelector('#search');
        if (toolbarSurface) {
            let lastSize = '';
            const addToolbarFilter = () => {
                const bounds = toolbarSurface.getBoundingClientRect();
                if (!bounds.width || !bounds.height) return;
                const size = `${bounds.width}x${bounds.height}`;
                if (size === lastSize) return;
                lastSize = size;
                const mapHeight = 96;
                const mapWidth = Math.max(256, Math.round(mapHeight * bounds.width / bounds.height));
                const radius = Math.min(mapHeight / 2, parseFloat(doc.defaultView.getComputedStyle(toolbarSurface).borderTopLeftRadius) * mapHeight / bounds.height);
                defs.querySelector('#auroraLiquidGlassToolbar')?.remove();
                addConfiguredFilter('auroraLiquidGlassToolbar', { width: mapWidth, height: mapHeight }, radius, 0.55, bounds);
                setGlassSurfaceMaterial(toolbarSurface, { width: mapWidth, height: mapHeight }, radius, 0.55);
            };
            addToolbarFilter();
            if (doc.defaultView.ResizeObserver) {
                const observer = new doc.defaultView.ResizeObserver(addToolbarFilter);
                observer.observe(toolbarSurface);
            }
        }
        const overflowMenu = doc.querySelector('.nav-more-menu');
        if (overflowMenu) {
            let lastSize = '';
            const updateOverflowMenuGlass = () => {
                const bounds = { width: overflowMenu.offsetWidth, height: overflowMenu.offsetHeight };
                if (!bounds.width || !bounds.height || `${bounds.width}x${bounds.height}` === lastSize) return;
                lastSize = `${bounds.width}x${bounds.height}`;
                const mapHeight = 96;
                const mapWidth = Math.max(96, Math.round(mapHeight * bounds.width / bounds.height));
                const cornerRadius = parseFloat(doc.defaultView.getComputedStyle(overflowMenu).borderTopLeftRadius) || 18;
                const radius = Math.min(mapHeight / 2, cornerRadius * mapHeight / bounds.height);
                defs.querySelector('#auroraLiquidGlassOverflow')?.remove();
                addConfiguredFilter('auroraLiquidGlassOverflow', { width: mapWidth, height: mapHeight }, radius, 0.55, bounds);
                setGlassSurfaceMaterial(overflowMenu, { width: mapWidth, height: mapHeight }, radius, 0.55);
            };
            overflowMenu.closest('details')?.addEventListener('toggle', () => {
                if (overflowMenu.closest('details')?.open) doc.defaultView.requestAnimationFrame(updateOverflowMenuGlass);
            });
            if (doc.defaultView.ResizeObserver) {
                const observer = new doc.defaultView.ResizeObserver(updateOverflowMenuGlass);
                observer.observe(overflowMenu);
            }
            updateOverflowMenuGlass();
        }
        // The overlay needs a lens sized to its own surface. Reusing the
        // navigation lens clips its filter region on this much smaller pill.
        const controlBar = doc.getElementById('gameControlBar');
        if (controlBar) {
            let lastSize = '';
            const updateControlGlass = () => {
                const width = controlBar.offsetWidth;
                const height = controlBar.offsetHeight;
                if (!width || !height || `${width}x${height}` === lastSize) return;
                lastSize = `${width}x${height}`;
                const bounds = { width, height };
                const mapHeight = 96;
                const mapWidth = Math.max(96, Math.round(mapHeight * width / height));
                const cornerRadius = parseFloat(doc.defaultView.getComputedStyle(controlBar).borderTopLeftRadius) || height / 2;
                const radius = Math.min(mapHeight / 2, cornerRadius * mapHeight / height);
                defs.querySelector('#auroraLiquidGlassControls')?.remove();
                addConfiguredFilter('auroraLiquidGlassControls', { width: mapWidth, height: mapHeight }, radius, 0.55, bounds);
                setGlassSurfaceMaterial(controlBar, { width: mapWidth, height: mapHeight }, radius, 0.55);
            };
            updateControlGlass();
            if (doc.defaultView.ResizeObserver) {
                const observer = new doc.defaultView.ResizeObserver(updateControlGlass);
                observer.observe(controlBar);
            }
        }
        const randomButton = doc.querySelector('#playRandomBtn, .play-random-btn, #random-btn, .random-btn');
        if (randomButton) {
            let lastSize = '';
            const updateRandomGlass = () => {
                const bounds = { width: randomButton.offsetWidth, height: randomButton.offsetHeight };
                if (!bounds.width || !bounds.height) return;
                const size = `${bounds.width}x${bounds.height}`;
                if (size === lastSize) return;
                lastSize = size;
                const mapHeight = 96;
                const mapWidth = Math.max(256, Math.round(mapHeight * bounds.width / bounds.height));
                const borderRadius = parseFloat(doc.defaultView.getComputedStyle(randomButton).borderTopLeftRadius) || bounds.height / 2;
                const radius = Math.min(mapHeight / 2, borderRadius * mapHeight / bounds.height);
                defs.querySelector('#auroraLiquidGlassRandom')?.remove();
                defs.querySelector('#auroraLiquidGlassRandomPressed')?.remove();
                addConfiguredFilter('auroraLiquidGlassRandom', { width: mapWidth, height: mapHeight }, radius, 0.55, bounds);
                setGlassSurfaceMaterial(randomButton, { width: mapWidth, height: mapHeight }, radius, 0.55);
                addConfiguredFilter('auroraLiquidGlassRandomPressed', { width: mapWidth, height: mapHeight }, radius, 0.55, bounds, 200, 70);
            };
            updateRandomGlass();
            if (doc.defaultView.ResizeObserver) {
                const observer = new doc.defaultView.ResizeObserver(updateRandomGlass);
                observer.observe(randomButton);
            }
        }
        svg.appendChild(defs);
        doc.body.appendChild(svg);
    }

    const install = () => {
        if (!document.documentElement.classList.contains('aurora-refraction-disabled')) {
            installLiquidGlassFilter(document);
        }
    };
    window.addEventListener('message', event => {
        if (event.source === window.parent && event.data?.type === 'liquidGlassChange' && event.data.enabled !== false) {
            install();
        }
    });
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', install, { once: true });
    } else {
        install();
    }
})();
