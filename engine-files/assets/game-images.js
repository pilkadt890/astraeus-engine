(() => {
    const find = url => window.auroraGameThumbnails?.[url];
    const sources = (entry, original) => [
        ...entry.variants.map(variant => `${variant.path} ${variant.width}w`),
        `${original} ${entry.originalWidth}w`
    ].join(', ');
    window.auroraGameImageAttributes = (url, original, sizes) => {
        const entry = find(url);
        return entry ? `srcset="${sources(entry, original)}" sizes="${sizes}"` : '';
    };
    window.auroraSetGameImage = (image, url, original, sizes) => {
        const entry = find(url);
        if (entry) {
            image.sizes = sizes;
            image.srcset = sources(entry, original);
        }
        image.src = original;
    };
})();
