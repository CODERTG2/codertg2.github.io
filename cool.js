(() => {
    'use strict';

    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const reveals = document.querySelectorAll('.reveal');
    let activeTypeMorph = null;

    function setupAnchorTransitions(onFrame) {
        const root = document.documentElement;
        const scrollKeys = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);
        let scrollFrame = null;
        let expectedY = null;

        // Gentle start with zero click lag and a long, cushioned settle matching --ease.
        const ease = (t) => 0.5 - 0.5 * Math.cos(Math.PI * Math.pow(t, 0.85));

        function cancelScroll() {
            if (scrollFrame !== null) cancelAnimationFrame(scrollFrame);
            scrollFrame = null;
            expectedY = null;
            root.style.scrollBehavior = '';
            window.removeEventListener('wheel', cancelScroll);
            window.removeEventListener('touchstart', cancelScroll);
            window.removeEventListener('keydown', onKeyInterrupt);
        }

        function onKeyInterrupt(event) {
            if (scrollKeys.has(event.key)) cancelScroll();
        }

        function getTargetY(target) {
            const scrollPadding = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
            const maxScroll = Math.max(0, root.scrollHeight - window.innerHeight);
            const rawY = window.scrollY + target.getBoundingClientRect().top - scrollPadding;
            return Math.max(0, Math.min(maxScroll, rawY));
        }

        function scrollToTarget(target, hash) {
            cancelScroll();
            const startY = window.scrollY;
            const initialTargetY = getTargetY(target);
            const distance = Math.abs(initialTargetY - startY);
            if (distance < 2) return;

            // Pace anchor transitions so the hero-to-software type morph stays readable.
            const duration = Math.min(2200, Math.max(550, Math.round(350 + Math.sqrt(distance) * 40)));
            const startTime = performance.now();

            try {
                if (window.location.hash !== hash) history.pushState(null, '', hash);
            } catch { /* Ignore restricted history updates when opened as local files. */ }

            // Override CSS scroll-behavior: smooth while stepping so frames never lag or fight.
            root.style.scrollBehavior = 'auto';
            window.addEventListener('wheel', cancelScroll, { passive: true });
            window.addEventListener('touchstart', cancelScroll, { passive: true });
            window.addEventListener('keydown', onKeyInterrupt);

            function step(now) {
                if (expectedY !== null && Math.abs(window.scrollY - expectedY) > 6) {
                    cancelScroll();
                    return;
                }
                const targetY = getTargetY(target);
                const t = Math.min(1, Math.max(0, (now - startTime) / duration));
                const nextY = startY + (targetY - startY) * ease(t);
                expectedY = nextY;
                window.scrollTo(0, nextY);
                onFrame();
                if (t < 1) {
                    scrollFrame = requestAnimationFrame(step);
                } else {
                    cancelScroll();
                }
            }

            scrollFrame = requestAnimationFrame(step);
        }

        document.addEventListener('click', (event) => {
            const link = event.target.closest?.('a[href^="#"]');
            if (!link || link.classList.contains('skip-link') || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || motionPreference.matches) return;

            const hash = link.getAttribute('href');
            if (!hash || hash === '#') return;
            const target = document.getElementById(hash.slice(1));
            if (!target) return;

            event.preventDefault();
            scrollToTarget(target, hash);
        });

        motionPreference.addEventListener('change', () => {
            if (motionPreference.matches) cancelScroll();
        });
        window.addEventListener('pagehide', cancelScroll);
    }

    setupAnchorTransitions(() => activeTypeMorph?.draw());

    // Keep one accessible heading while revealing the visual letters in sequence.
    document.querySelectorAll('[data-split-word]').forEach((word) => {
        const heading = word.closest('h2');
        heading.setAttribute('aria-label', heading.textContent);
        const characters = Array.from(word.textContent, (character, index) => {
            const span = document.createElement('span');
            span.className = 'title-character';
            span.textContent = character;
            span.style.setProperty('--character-index', index);
            return span;
        });
        word.setAttribute('aria-hidden', 'true');
        word.replaceChildren(...characters);
    });

    // Reveal once, keeping every project readable if JavaScript is unavailable.
    if ('IntersectionObserver' in window) {
        const revealObserver = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('is-visible');
                    revealObserver.unobserve(entry.target);
                }
            });
        }, { threshold: 0.08, rootMargin: '0px 0px 30px 0px' });
        reveals.forEach((element) => revealObserver.observe(element));
        document.documentElement.classList.add('motion-ready');

        const navLinks = document.querySelectorAll('.main-nav a');
        const sectionObserver = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (!entry.isIntersecting) return;
                navLinks.forEach((link) => {
                    if (link.hash === '#' + entry.target.id) link.setAttribute('aria-current', 'location');
                    else link.removeAttribute('aria-current');
                });
            });
        }, { rootMargin: '-15% 0px -50% 0px', threshold: 0 });
        document.querySelectorAll('#software, #hardware, #contact').forEach((section) => sectionObserver.observe(section));
    }

    const canvas = document.getElementById('signal-canvas');
    const context = canvas?.getContext('2d');
    if (!context) return;

    // Sample the actual glyphs so their fragments land on the real Software title.
    // This shares the wave's frame loop; there is no separate scroll listener.
    function createTypeMorph() {
        const overlay = document.getElementById('type-morph');
        const ink = overlay?.getContext('2d');
        if (!ink) return null;
        const root = document.documentElement;
        const source = document.getElementById('hero-title');
        const target = document.getElementById('software-title');
        const scene = document.querySelector('.hero');
        const stage = document.querySelector('.hero-stage');
        const mask = document.createElement('canvas');
        const maskInk = mask.getContext('2d', { willReadFrequently: true });
        if (!maskInk) return null;
        let particles = [];
        let sourceOrigin = { x: 0, y: 0 };
        let lastProgress = -1;
        let viewportWidth = 0;
        let viewportHeight = 0;
        let scrollPadding = 0;
        const clamp = (value) => Math.max(0, Math.min(1, value));
        const smooth = (from, to, value) => {
            const p = clamp((value - from) / (to - from));
            return p * p * (3 - 2 * p);
        };

        function baseline(element) {
            let probe = Array.from(element.children).find(child => child.classList.contains('morph-baseline'));
            if (!probe) {
                probe = document.createElement('span');
                probe.className = 'morph-baseline';
                probe.setAttribute('aria-hidden', 'true');
                element.append(probe);
            }
            return probe.getBoundingClientRect().top;
        }

        function sample(element, lines) {
            // Add zero-size baseline probes before measuring the text's bounds.
            const baselines = lines.map(line => baseline(line));
            const bounds = element.getBoundingClientRect();
            mask.width = Math.ceil(bounds.width) + 16;
            mask.height = Math.ceil(bounds.height) + 16;
            maskInk.textBaseline = 'alphabetic';
            lines.forEach((line, lineIndex) => {
                const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
                let node;
                while ((node = walker.nextNode())) {
                    const style = getComputedStyle(node.parentElement);
                    maskInk.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
                    maskInk.fillStyle = style.color;
                    for (let index = 0; index < node.textContent.length; index++) {
                        const character = node.textContent[index];
                        if (!character.trim()) continue;
                        const range = document.createRange();
                        range.setStart(node, index);
                        range.setEnd(node, index + 1);
                        const glyph = range.getBoundingClientRect();
                        maskInk.fillText(character, glyph.left - bounds.left + 8, baselines[lineIndex] - bounds.top + 8);
                    }
                }
            });
            const pixels = maskInk.getImageData(0, 0, mask.width, mask.height).data;
            const points = [];
            const spacing = viewportWidth < 768 ? 2 : 3;
            for (let x = 0; x < mask.width; x += spacing) {
                for (let y = 0; y < mask.height; y += spacing) {
                    const i = (y * mask.width + x) * 4;
                    if (pixels[i + 3] > 100) points.push({ x: x - 8, y: y - 8, accent: pixels[i + 1] > pixels[i] * 1.12 });
                }
            }
            return { bounds, points, spacing };
        }

        function measure() {
            if (motionPreference.matches) return;
            root.classList.add('type-morph-ready');
            viewportWidth = document.documentElement.clientWidth;
            viewportHeight = window.innerHeight;
            scrollPadding = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
            const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
            overlay.width = Math.round(viewportWidth * ratio);
            overlay.height = Math.round(viewportHeight * ratio);
            ink.setTransform(ratio, 0, 0, ratio, 0, 0);
            const start = sample(source, Array.from(source.querySelectorAll('.name-line')));
            const end = sample(target, [target]);
            if (!start.points.length || !end.points.length) {
                root.classList.remove('type-morph-ready');
                particles = [];
                return;
            }
            sourceOrigin = { x: start.bounds.left, y: start.bounds.top - stage.getBoundingClientRect().top };
            const count = Math.min(3200, Math.max(start.points.length, end.points.length));
            particles = Array.from({ length: count }, (_, index) => ({
                from: start.points[Math.floor(index * start.points.length / count)],
                to: end.points[Math.floor(index * end.points.length / count)],
                scatterX: Math.sin(index * 127.1 + 3) * (.45 + (index % 13) / 20),
                scatterY: Math.cos(index * 311.7 + 9) * (.45 + (index % 17) / 24),
                size: start.spacing * .78
            }));
            lastProgress = -1;
        }

        function draw() {
            if (motionPreference.matches || !particles.length) return;
            const bounds = scene.getBoundingClientRect();
            // Finish the morph right where #software lands under scroll-padding-top.
            const travel = Math.max(1, bounds.height - scrollPadding);
            const progress = clamp(-bounds.top / travel);
            if (progress === lastProgress) return;
            lastProgress = progress;
            root.style.setProperty('--type-source-opacity', 1 - smooth(.025, .16, progress));
            root.style.setProperty('--type-target-opacity', smooth(.88, .98, progress));
            root.style.setProperty('--type-details-opacity', 1 - smooth(.05, .3, progress));
            root.style.setProperty('--type-canvas-opacity', smooth(.015, .1, progress) * (1 - smooth(.9, 1, progress)));
            ink.clearRect(0, 0, viewportWidth, viewportHeight);
            if (progress <= 0 || progress >= 1) return;
            const destination = target.getBoundingClientRect();
            const morph = smooth(.14, .9, progress);
            const scatter = Math.sin(Math.PI * smooth(.06, .94, progress)) * Math.min(145, viewportWidth * .18);
            particles.forEach((particle) => {
                const fromX = sourceOrigin.x + particle.from.x;
                const fromY = sourceOrigin.y + particle.from.y;
                const x = fromX + (destination.left + particle.to.x - fromX) * morph + particle.scatterX * scatter;
                const y = fromY + (destination.top + particle.to.y - fromY) * morph + particle.scatterY * scatter;
                ink.fillStyle = (morph > .5 ? particle.to.accent : particle.from.accent) ? '#c2f5a4' : '#edf2ee';
                ink.fillRect(x, y, particle.size, particle.size);
            });
        }

        function sync() {
            if (motionPreference.matches) {
                root.classList.remove('type-morph-ready');
                ink.clearRect(0, 0, viewportWidth, viewportHeight);
            } else {
                measure();
                draw();
            }
        }
        sync();
        document.fonts?.ready.then(sync);
        return { draw, measure, sync };
    }

    const typeMorph = createTypeMorph();
    activeTypeMorph = typeMorph;

    const hero = document.querySelector('.hero-stage');
    const pointer = { x: 0, y: 0 };
    const rotation = { x: 0, y: 0 };
    let width = 0;
    let height = 0;
    let time = 0;
    let lastFrame = 0;
    let frameId = null;
    let heroVisible = true;

    // An interference field: a flowing, open surface rather than a rotating globe.
    const rowCount = 22;
    const columnCount = 112;

    function wavePoint(u, v) {
        return [
            u * 1.12,
            Math.sin(u * 2.05 - time + v * .6) * .58 + Math.sin(v * 3.2 + u * .8 + time * .55) * .13,
            v * .88 + Math.cos(u * 1.3 + time * .35) * .12
        ];
    }

    function project(point, scale) {
        const angle = -.45 + rotation.x;
        const tilt = -.42 + rotation.y;
        const x = point[0] * Math.cos(angle) - point[2] * Math.sin(angle);
        const z = point[0] * Math.sin(angle) + point[2] * Math.cos(angle);
        const y = point[1] * Math.cos(tilt) - z * Math.sin(tilt);
        const depth = point[1] * Math.sin(tilt) + z * Math.cos(tilt);
        const perspective = 3.8 / (3.8 - depth);
        return { x: width * .54 + x * scale * perspective, y: height * .51 + y * scale * perspective, depth };
    }

    function stroke(points, opacity, lineWidth) {
        context.beginPath();
        points.forEach((point, index) => {
            if (index === 0) context.moveTo(point.x, point.y);
            else context.lineTo(point.x, point.y);
        });
        context.strokeStyle = `rgba(194, 245, 164, ${opacity})`;
        context.lineWidth = lineWidth;
        context.stroke();
    }

    function draw(timestamp = 0) {
        frameId = null;
        if (!width || !height) return;
        typeMorph?.draw();
        if (lastFrame) time += Math.min(timestamp - lastFrame, 50) * .0004;
        lastFrame = timestamp;
        rotation.x += (pointer.x - rotation.x) * .035;
        rotation.y += (pointer.y - rotation.y) * .035;
        const scale = Math.min(width * .24, height * .43);
        context.clearRect(0, 0, width, height);
        const light = context.createRadialGradient(width * .54, height * .51, 0, width * .54, height * .51, scale * 1.8);
        light.addColorStop(0, 'rgba(133, 196, 105, .055)');
        light.addColorStop(1, 'rgba(133, 196, 105, 0)');
        context.fillStyle = light;
        context.fillRect(0, 0, width, height);

        const mesh = Array.from({ length: rowCount + 1 }, (_, row) => {
            const v = row / rowCount * 1.8 - .9;
            return Array.from({ length: columnCount + 1 }, (_, column) => project(wavePoint(column / columnCount * 3.2 - 1.6, v), scale));
        });
        mesh.forEach((line, row) => {
            const edge = row === 0 || row === rowCount;
            stroke(line, edge ? .65 : .2 + row / rowCount * .17, edge ? 1 : .65);
        });
        for (let column = 0; column <= columnCount; column += 4) {
            stroke(mesh.map(line => line[column]), .13, .6);
        }
        for (let row = 0; row <= rowCount; row += 2) {
            for (let column = 0; column <= columnCount; column += 8) {
                const point = mesh[row][column];
                const depth = Math.min(1, Math.max(0, (point.depth + 1.7) / 3.4));
                context.beginPath();
                context.arc(point.x, point.y, .65 + depth * .65, 0, Math.PI * 2);
                context.fillStyle = `rgba(194, 245, 164, ${.2 + depth * .6})`;
                context.fill();
            }
        }
        canvas.classList.add('canvas-ready');
        if (!motionPreference.matches && heroVisible && !document.hidden) frameId = requestAnimationFrame(draw);
    }

    function stop() {
        if (frameId !== null) cancelAnimationFrame(frameId);
        frameId = null;
        lastFrame = 0;
    }

    function start() {
        stop();
        if (heroVisible && !document.hidden) frameId = requestAnimationFrame(draw);
    }

    function resize() {
        const bounds = canvas.getBoundingClientRect();
        width = bounds.width;
        height = bounds.height;
        const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(width * pixelRatio);
        canvas.height = Math.round(height * pixelRatio);
        context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
        typeMorph?.measure();
        start();
    }

    if ('ResizeObserver' in window) new ResizeObserver(resize).observe(canvas);
    else window.addEventListener('resize', resize);

    if ('IntersectionObserver' in window) {
        new IntersectionObserver(([entry]) => {
            heroVisible = entry.isIntersecting;
            typeMorph?.draw();
            if (heroVisible) start();
            else stop();
        }).observe(hero);
    }

    hero.addEventListener('pointermove', (event) => {
        if (motionPreference.matches || event.pointerType !== 'mouse') return;
        const bounds = hero.getBoundingClientRect();
        pointer.x = ((event.clientX - bounds.left) / bounds.width - .5) * .32;
        pointer.y = ((event.clientY - bounds.top) / bounds.height - .5) * .3;
    }, { passive: true });
    hero.addEventListener('pointerleave', () => { pointer.x = 0; pointer.y = 0; });
    document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else start(); });
    motionPreference.addEventListener('change', () => {
        pointer.x = 0;
        pointer.y = 0;
        rotation.x = 0;
        rotation.y = 0;
        typeMorph?.sync();
        start();
    });
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', start);
    resize();
})();
