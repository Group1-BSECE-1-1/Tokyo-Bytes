/* Theme is independent of the API and does not change order data. */
(() => {
    const root = document.documentElement;
    const key = 'tokyo-kiosk-theme';
    let theme = 'light';
    try {
        if (localStorage.getItem(key) === 'dark') theme = 'dark';
    } catch (_) { /* Storage may be disabled. */ }

    root.dataset.theme = theme;

    document.addEventListener('DOMContentLoaded', () => {
        const toggle = document.getElementById('kiosk-theme-toggle');
        const header = document.querySelector('.site-header');
        function update() {
            root.dataset.theme = theme;
            if (toggle) {
                const dark = theme === 'dark';
                toggle.textContent = dark ? 'Light mode' : 'Dark mode';
                toggle.setAttribute('aria-label',
                    dark ? 'Switch to light mode' : 'Switch to dark mode');
            }
        }
        update();

        toggle?.addEventListener('click', () => {
            theme = theme === 'dark' ? 'light' : 'dark';
            update();
            try { localStorage.setItem(key, theme); } catch (_) {}
        });

        // Keep menu anchors and the cart below the taller header.
        if (header) {
            const measure = () => root.style.setProperty(
                '--kiosk-header-height',
                Math.ceil(header.getBoundingClientRect().height) + 'px'
            );
            measure();
            if ('ResizeObserver' in window) new ResizeObserver(measure).observe(header);
            else window.addEventListener('resize', measure);
        }
    }, { once: true });
})();
