(() => {
    'use strict';

    const root = document.documentElement;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const storageKey = 'portfolio-view-transition';
    let navigationTimer = null;

    // Run in the head so the arrival curtain is present before the first paint.
    try {
        const arrival = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
        sessionStorage.removeItem(storageKey);
        if (!motion.matches && arrival && arrival.path === window.location.pathname && Date.now() - arrival.time < 10000) {
            root.classList.add('view-entering');
        }
    } catch { /* Navigation still works when storage is unavailable. */ }

    document.addEventListener('click', (event) => {
        const link = event.target.closest?.('a[data-view-switch]');
        if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.target || link.hasAttribute('download') || motion.matches) return;

        const destination = new URL(link.href, window.location.href);
        if (destination.origin !== window.location.origin) return;
        event.preventDefault();
        if (navigationTimer !== null) return;

        try {
            sessionStorage.setItem(storageKey, JSON.stringify({ path: destination.pathname, time: Date.now() }));
        } catch { /* The outgoing transition does not depend on storage. */ }
        root.classList.remove('view-entering');
        root.classList.add('page-leaving');
        navigationTimer = window.setTimeout(() => {
            window.location.assign(destination.href);
        }, 300);
    });

    document.addEventListener('animationend', (event) => {
        if (event.animationName === 'view-arrive') root.classList.remove('view-entering');
    });

    // A page restored with browser Back must never retain its departure curtain.
    window.addEventListener('pageshow', () => {
        root.classList.remove('page-leaving');
        if (navigationTimer !== null) window.clearTimeout(navigationTimer);
        navigationTimer = null;
    });
})();
