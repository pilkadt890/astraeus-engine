const tools = [
    { name: 'About:Blank Tab Cloaker', category: 'Web & Privacy', url: './utilities/about-blank-cloaker/' },
    { name: 'Iframe Browser', category: 'Web & Privacy', url: './utilities/iframe-browser/' },
    { name: 'HTML Entity Decoder', category: 'Web & Privacy', url: './utilities/html-entity-decoder/' },
    { name: 'Cosmos Studio (Code Editor)', category: 'Creative', url: './utilities/cosmos-studio/' },
    { name: 'miniPaint (Image Editor)', category: 'Creative', url: './utilities/miniPaint/' },
    { name: 'Silk (Spiral Art)', category: 'Creative', url: './utilities/silk/' },
    { name: 'TurboWarp', category: 'Creative', url: './utilities/turbowarp/' },
    { name: 'Ruffle SWF Player', category: 'Media', url: './utilities/ruffle/' },
    { name: 'Grade Compass', category: 'Productivity', url: './utilities/gradecompass/' },
    { name: 'Pomodoro Pro', category: 'Productivity', url: './utilities/pomodoro-pro/' },
    { name: 'TI-84 Plus Emulator', category: 'Math & Science', url: './utilities/ti84-calculator/' },
    { name: 'Desmos Graphing Calculator', category: 'Math & Science', url: './utilities/desmos/index.html', icon: './assets/tools/desmos-graphing.png' },
    { name: 'Desmos Scientific Calculator', category: 'Math & Science', url: './utilities/desmos/scientificcalc.html', icon: './assets/tools/desmos-scientific.png' },
    { name: 'Desmos 4-Function Calculator', category: 'Math & Science', url: './utilities/desmos/4function.html', icon: './assets/tools/desmos-four-function.png' },
    { name: 'Desmos Matrix Calculator', category: 'Math & Science', url: './utilities/desmos/matrixcalc.html', icon: './assets/tools/desmos-matrix.png' },
    { name: 'Desmos 3D Calculator', category: 'Math & Science', url: './utilities/desmos/3d.html', icon: './assets/tools/desmos-3d.png' },
    { name: 'Desmos Geometry Tool', category: 'Math & Science', url: './utilities/desmos/geotool.html', icon: './assets/tools/desmos-geometry.png' },
    { name: 'Desmos Geometry Notebook', category: 'Math & Science', url: './utilities/desmos/notebook.html', icon: './assets/tools/desmos-notebook.png' }
];

(() => {
    const categories = ['Web & Privacy', 'Creative', 'Math & Science', 'Productivity', 'Media'];
    const container = document.getElementById('tools-container');
    const categoryNav = document.getElementById('categoryNav');
    const search = document.getElementById('search');
    const noResults = document.getElementById('no-results');
    if (!container || !categoryNav || !search || !noResults) return;
    let selectedCategory = 'all';

    function effectiveTheme(setting) {
        if (setting === 'device') return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
        return setting === 'dark' ? 'dark' : 'light';
    }

    function updateTheme(setting) {
        document.body.classList.toggle('dark', effectiveTheme(setting) === 'dark');
        document.body.classList.toggle('light', effectiveTheme(setting) !== 'dark');
    }

    function makeChip(label, value, active = false) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `category-chip${active ? ' active' : ''}`;
        button.textContent = label;
        button.dataset.category = value;
        button.setAttribute('aria-pressed', String(active));
        button.addEventListener('click', () => {
            selectedCategory = value;
            categoryNav.querySelectorAll('.category-chip').forEach(chip => {
                const isActive = chip === button;
                chip.classList.toggle('active', isActive);
                chip.setAttribute('aria-pressed', String(isActive));
            });
            render();
            if (value !== 'all') {
                Array.from(container.querySelectorAll('.category-section')).find(section => section.dataset.section === value)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        });
        categoryNav.appendChild(button);
    }

    function makeCard(tool) {
        const link = document.createElement('a');
        link.className = 'tool-card item-card';
        link.href = '#';
        link.dataset.url = `${tool.url}?login.live.com`;
        link.setAttribute('aria-label', `Open ${tool.name}`);

        const iconWrap = document.createElement('span');
        iconWrap.className = 'tool-icon-wrap item-icon-wrapper';
        const image = document.createElement('img');
        image.className = 'tool-icon item-icon';
        image.alt = '';
        image.loading = 'lazy';
        image.decoding = 'async';
        image.src = tool.icon || `${tool.url.replace(/\/$/, '')}/favicon.png?login.live.com`;
        image.addEventListener('error', () => {
            const fallback = document.createElement('span');
            fallback.className = 'tool-icon-fallback';
            fallback.setAttribute('aria-hidden', 'true');
            fallback.textContent = tool.name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase();
            image.replaceWith(fallback);
        }, { once: true });
        iconWrap.appendChild(image);

        const title = document.createElement('span');
        title.className = 'tool-title';
        title.textContent = tool.name;
        link.append(iconWrap, title);
        return link;
    }

    function render() {
        const query = search.value.trim().toLocaleLowerCase();
        const fragment = document.createDocumentFragment();
        let visibleCount = 0;

        categories.forEach(category => {
            if (selectedCategory !== 'all' && selectedCategory !== category) return;
            const matches = tools.filter(tool => tool.category === category && tool.name.toLocaleLowerCase().includes(query));
            if (!matches.length) return;
            visibleCount += matches.length;

            const section = document.createElement('section');
            section.className = 'category-section';
            section.dataset.section = category;
            const header = document.createElement('div');
            header.className = 'category-header';
            const heading = document.createElement('h2');
            heading.className = 'category-title';
            heading.textContent = category;
            const count = document.createElement('span');
            count.className = 'category-count';
            count.textContent = matches.length;
            header.append(heading, count);
            const grid = document.createElement('div');
            grid.className = 'tools-grid';
            matches.forEach(tool => grid.appendChild(makeCard(tool)));
            section.append(header, grid);
            fragment.appendChild(section);
        });

        container.replaceChildren(fragment);
        noResults.style.display = visibleCount ? 'none' : 'block';
    }

    makeChip('All Tools', 'all', true);
    categories.forEach(category => makeChip(category, category));
    search.addEventListener('input', render);
    container.addEventListener('click', event => {
        const card = event.target.closest('.tool-card');
        if (!card) return;
        event.preventDefault();
        const url = card.dataset.url;
        const cleanUrl = url.split('?')[0];
        const parentUrl = cleanUrl.startsWith('./') ? `./engine-files/${url.slice(2)}` : url;
        window.parent.postMessage({ type: 'openItem', url: parentUrl }, '*');
    });

    updateTheme(localStorage.getItem('aurora-theme') || 'device');
    if (localStorage.getItem('aurora-animations') === 'false') document.body.classList.add('no-animations');
    window.parent?.postMessage({ type: 'pageLoaded' }, '*');
    window.addEventListener('message', event => {
        if (event.data?.type === 'themeChange') updateTheme(event.data.setting || event.data.theme || 'light');
        if (event.data?.type === 'animationsChange') document.body.classList.toggle('no-animations', !event.data.enabled);
    });

    document.addEventListener('keydown', event => {
        if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
        let shortcut;
        try { shortcut = JSON.parse(localStorage.getItem('aurora-keybind') || 'null'); } catch { return; }
        if (!shortcut) return;
        const key = event.key.toLowerCase() === ' ' ? 'space' : event.key.toLowerCase();
        if (key === String(shortcut.key || '').toLowerCase() && event.ctrlKey === !!shortcut.ctrl && event.metaKey === !!shortcut.meta && event.altKey === !!shortcut.alt && event.shiftKey === !!shortcut.shift) {
            event.preventDefault();
            window.parent?.postMessage({ type: 'triggerKeybind' }, '*');
        }
    });

    render();
})();
