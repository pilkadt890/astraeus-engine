// Common search functionality for games and tools
const debounce = (fn, wait=120) => {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), wait); };
};

const itemElementCache = new WeakMap();
let itemAnimationsEnabled = true;
try { itemAnimationsEnabled = localStorage.getItem('aurora-animations') !== 'false'; } catch {}
function createItemElement(item, savedNames = null) {
    const cached = itemElementCache.get(item);
    if (cached) {
        const favorite = cached.querySelector('.save-game');
        if (favorite && savedNames) {
            const saved = savedNames.has(item.name.toLowerCase());
            favorite.classList.toggle('is-saved', saved);
            favorite.title = saved ? 'Remove from favorites' : 'Add to favorites';
            favorite.setAttribute('aria-label', saved ? `Remove ${item.name} from favorites` : `Add ${item.name} to favorites`);
        }
        return cached;
    }
    const link = document.createElement('a');
    link.href = '#';
    
    // Determine if this is a game or tool by its category.
    const isGame = item.category !== undefined;
    
    link.className = isGame ? 'item game-card' : 'item item-card';
    
    if (itemAnimationsEnabled) {
        link.classList.add('hoverable');
    }
link.dataset.url = item.url + '?login.live.com';
    if (isGame) {
        link.dataset.name = item.name;
        link.dataset.category = item.category;
    }
    
    const iconPath = item.url.endsWith('/') ? `${item.url}favicon.png?login.live.com` : `${item.url}/favicon.png?login.live.com`;
    
    const iconWrapperClass = isGame ? 'game-icon-wrapper' : 'item-icon-wrapper';
    const iconClass = isGame ? 'game-icon' : 'item-icon';
    const infoClass = isGame ? 'game-info' : 'item-info';
    const titleClass = isGame ? 'game-title' : 'item-title';
    const imageAttributes = isGame ? window.auroraGameImageAttributes?.(
        item.url, iconPath, '(max-width: 420px) 85vw, (max-width: 620px) 45vw, 200px'
    ) || '' : '';
    
    let innerHtml = `
        <div class="${iconWrapperClass}">
            <img src="${iconPath}" ${imageAttributes} alt="${item.name}" class="${iconClass}" loading="lazy" decoding="async">
        </div>
        <div class="${infoClass}">
            <div class="${titleClass}">${item.name}</div>
    `;
    
    innerHtml += `</div>`;
    link.innerHTML = innerHtml;
    if (isGame) {
        const saved = savedNames ? savedNames.has(item.name.toLowerCase()) : false;
        const favorite = document.createElement('button');
        favorite.type = 'button';
        favorite.className = 'save-game' + (saved ? ' is-saved' : '');
        favorite.title = saved ? 'Remove from favorites' : 'Add to favorites';
        favorite.setAttribute('aria-label', (saved ? 'Remove ' : 'Add ') + item.name + ' from favorites');
        favorite.innerHTML = '<span class="favorite-glyph" aria-hidden="true"></span>';
        link.appendChild(favorite);
    }
    itemElementCache.set(item, link);
    return link;
}

const pendingGridTasks = new WeakMap();
function renderItems(items, searchEl, listEl, noResultsEl, onComplete) {
    const previousTask = pendingGridTasks.get(listEl);
    if (previousTask !== undefined) clearTimeout(previousTask);
    pendingGridTasks.delete(listEl);
    const pendingCards = [];
    let savedNames = new Set();
    try {
        const saved = JSON.parse(localStorage.getItem('aurora-favorite-games') || '[]');
        if (Array.isArray(saved)) savedNames = new Set(saved.map(game => String(typeof game === 'string' ? game : game?.name).toLowerCase()));
    } catch {}
    const q = (searchEl.value || '').toLowerCase();
    listEl.innerHTML = '';
    const frag = document.createDocumentFragment();
    let count = 0;

    // Special case: if search is exactly "html entity decoder", add it to items
    if (q === 'html entity decoder') {
        const htmlEntityDecoder = {
            name: 'HTML Entity Decoder',
            url: './utilities/html-entity-decoder/'
        };
        items = [...items, htmlEntityDecoder];
    }

    // Check if the collection uses categories.
    const hasCategories = items.some(item => item.category);

    if (hasCategories) {
        // Games: organize by category
        const categoryOrder = ['action', 'adventure', 'emulator', 'io', 'platformer', 'puzzle', 'racing', 'roblox', 'sports', 'strategy', 'other'];

        const groups = {};
        categoryOrder.forEach(c => groups[c] = []);
        
        items.forEach(item => {
            if (item.name.toLowerCase().includes(q)) {
                let cat = (item.category || 'other').toLowerCase();
                if (!groups[cat]) cat = 'other';
                groups[cat].push(item);
                count++;
            }
        });

        categoryOrder.forEach(cat => {
            if (groups[cat].length > 0) {
                const section = document.createElement('div');
                section.className = 'category-section';
                
                const header = document.createElement('div');
                header.className = 'category-header';
                
                const title = document.createElement('div');
                title.className = 'category-title';
                title.textContent = cat.charAt(0).toUpperCase() + cat.slice(1);
                
                const countEl = document.createElement('div');
                countEl.className = 'category-count';
                countEl.textContent = groups[cat].length;
                
                header.appendChild(title);
                header.appendChild(countEl);
                section.appendChild(header);
                
                const grid = document.createElement('div');
                grid.className = 'games-grid';
                
                groups[cat].forEach(item => pendingCards.push({ grid, item }));
                
                section.appendChild(grid);
                frag.appendChild(section);
            }
        });
    } else {
        // Uncategorized tools display together in one grid.
        const grid = document.createElement('div');
        grid.className = 'items-grid';
        
        items.forEach(item => {
            if (item.name.toLowerCase().includes(q)) {
                grid.appendChild(createItemElement(item, savedNames));
                count++;
            }
        });
        
        frag.appendChild(grid);
    }

    listEl.appendChild(frag);
    noResultsEl.classList.toggle('hidden', count !== 0);
    // Show the first row immediately, then fill the library in short tasks.
    // Waiting for a whole animation frame per batch delayed the complete grid.
    let nextCard = 0;
    const appendBatch = () => {
        const start = performance.now();
        const end = Math.min(nextCard + (nextCard === 0 ? 24 : 96), pendingCards.length);
        const batches = new Map();
        for (; nextCard < end; nextCard++) {
            if (nextCard > 0 && nextCard % 8 === 0 && performance.now() - start >= 6) break;
            const { grid, item } = pendingCards[nextCard];
            if (!batches.has(grid)) batches.set(grid, document.createDocumentFragment());
            batches.get(grid).appendChild(createItemElement(item, savedNames));
        }
        batches.forEach((batch, grid) => grid.appendChild(batch));
        if (nextCard < pendingCards.length) pendingGridTasks.set(listEl, setTimeout(appendBatch, 0));
        else {
            pendingGridTasks.delete(listEl);
            onComplete?.();
        }
    };
    if (pendingCards.length) appendBatch();
    else onComplete?.();
}

function openItem(url, gameDetails) {
    // Strip query string for path manipulation
    const cleanUrl = url.split('?')[0];
    // If the URL is relative (starts with ./), it's relative to engine-files/.
    // Rewrite it so index.html at the root can resolve it correctly.
    let parentUrl = url;
    if (cleanUrl.startsWith('./')) {
        parentUrl = './engine-files/' + cleanUrl.slice(2) + (url.includes('?') ? '?' + url.split('?')[1] : '');
    }
    try {
        // Let the parent portal handle the view switch (and push history there).
        window.parent.postMessage({ type: 'openItem', url: parentUrl, ...(gameDetails || {}) }, '*');
    } catch (e) {
        // Fallback (older parent): keep previous behavior.
        try { sessionStorage.setItem('aurora-open-url', parentUrl); } catch (e2) {}
        window.parent.location.href = '../index.html';
    }
}




function toggleAnimations(enabled) {
    itemAnimationsEnabled = enabled;
    const items = document.querySelectorAll('.item');
    items.forEach(item => {
        if (enabled) {
            item.classList.add('hoverable');
        } else {
            item.classList.remove('hoverable');
        }
    });
}

function initializeSearch(items, searchEl, listEl, noResultsEl) {
    if (items.some(item => item.category)) {
        let index = null;
        let filterFrame = 0;
        let lastQuery = null;
        const filter = () => {
            filterFrame = 0;
            if (!index) return;
            const query = searchEl.value.trim().toLowerCase();
            if (query === lastQuery) return;
            lastQuery = query;
            let count = 0;
            for (const section of index) {
                let visible = 0;
                section.cards.forEach(({ element, name }) => {
                    const match = name.includes(query);
                    if (element.hidden === match) element.hidden = !match;
                    if (match) visible++;
                });
                section.element.hidden = visible === 0;
                section.element.style.display = '';
                const badge = section.element.querySelector('.category-count');
                if (badge && badge.textContent !== String(visible)) badge.textContent = visible;
                count += visible;
            }
            noResultsEl.style.display = count ? 'none' : 'block';
            const chips = document.querySelectorAll('#categoryNav .category-chip');
            chips.forEach((chip, i) => chip.classList.toggle('active', i === 0));
        };
        // Delegate interactions to the grid instead of installing listeners on every card.
        const favoriteCard = target => target.closest?.('.save-game')?.closest('.game-card');
        listEl.addEventListener('pointerdown', event => favoriteCard(event.target)?.classList.add('favorite-pressed'));
        const releaseFavorite = event => {
            const button = event.target.closest?.('.save-game');
            if (button && !(event.relatedTarget instanceof Node && button.contains(event.relatedTarget))) {
                button.closest('.game-card')?.classList.remove('favorite-pressed');
            }
        };
        ['pointerup', 'pointercancel', 'pointerout', 'focusout'].forEach(type => listEl.addEventListener(type, releaseFavorite));
        listEl.addEventListener('click', e => {
            const favorite = e.target.closest?.('.save-game');
            if (favorite) {
                e.preventDefault();
                const name = favorite.closest('.game-card')?.dataset.name;
                if (!name) return;
                let current = [];
                try {
                    const saved = JSON.parse(localStorage.getItem('aurora-favorite-games') || '[]');
                    if (Array.isArray(saved)) current = saved;
                } catch {}
                const sameName = game => String(typeof game === 'string' ? game : game?.name).toLowerCase() === name.toLowerCase();
                const isSaved = current.some(sameName);
                current = isSaved ? current.filter(game => !sameName(game)) : [name, ...current];
                localStorage.setItem('aurora-favorite-games', JSON.stringify(current));
                favorite.classList.toggle('is-saved', !isSaved);
                favorite.title = isSaved ? 'Add to favorites' : 'Remove from favorites';
                favorite.setAttribute('aria-label', `${isSaved ? 'Add' : 'Remove'} ${name} ${isSaved ? 'to' : 'from'} favorites`);
                return;
            }
            const a = e.target.closest && e.target.closest('.item');
            if (!a) return;
            e.preventDefault();
            openItem(a.dataset.url, { name: a.dataset.name, category: a.dataset.category });
        });
        // Build cards once. Searching only updates visibility and preserves their images and state.
        const initialQuery = searchEl.value;
        searchEl.value = '';
        renderItems(items, searchEl, listEl, noResultsEl, () => {
            index = Array.from(listEl.querySelectorAll('.category-section'), section => ({
                element: section,
                cards: Array.from(section.querySelectorAll('.game-card'), element => ({
                    element, name: (element.dataset.name || '').toLowerCase()
                }))
            }));
            if (searchEl.value) filter();
        });
        searchEl.value = initialQuery;
        searchEl.addEventListener('input', () => {
            if (!filterFrame) filterFrame = requestAnimationFrame(filter);
        });
        return;
    }
    function render() {
        renderItems(items, searchEl, listEl, noResultsEl);
    }

    listEl.addEventListener('click', e => {
        const a = e.target.closest && e.target.closest('.item');
        if (!a) return;
        e.preventDefault();
        const details = a.dataset.category ? { name: a.dataset.name, category: a.dataset.category } : null;
        openItem(a.dataset.url, details);
    });

    searchEl.addEventListener('input', debounce(render));
    render();
}
