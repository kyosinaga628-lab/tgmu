document.addEventListener('DOMContentLoaded', () => {
    initNavToggle();
    fetchData();
});

// Mobile / tablet menu: the toggle button opens and closes the header nav.
function initNavToggle() {
    const header = document.querySelector('header');
    const toggle = document.querySelector('.nav-toggle');
    const nav = document.getElementById('site-nav');
    if (!header || !toggle || !nav) return;

    const setOpen = (open) => {
        header.classList.toggle('nav-open', open);
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', open ? 'メニューを閉じる' : 'メニューを開く');
    };

    toggle.addEventListener('click', () => setOpen(!header.classList.contains('nav-open')));
    nav.addEventListener('click', (e) => {
        if (e.target.closest('a')) setOpen(false);
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && header.classList.contains('nav-open')) {
            setOpen(false);
            toggle.focus();
        }
    });
    document.addEventListener('click', (e) => {
        if (header.classList.contains('nav-open') && !header.contains(e.target)) setOpen(false);
    });
}

// ============================================================
// Security helpers: everything in data.json is treated as untrusted.
// ============================================================

const ACTIVITY_SUMMARY_COUNT = 5;
const SAFE_LINK_PROTOCOLS = ['http:', 'https:', 'mailto:'];
const SAFE_MEDIA_PROTOCOLS = ['http:', 'https:'];

// Returns the URL if it resolves to an allowed protocol, otherwise null.
// Relative paths (e.g. "assets/x.png", "ref/x.pdf") are allowed; they are resolved
// against a fixed https base so the result does not depend on how the page was opened.
function safeUrl(url, allowed = SAFE_LINK_PROTOCOLS) {
    if (typeof url !== 'string' || !url.trim()) return null;
    try {
        const parsed = new URL(url.trim(), 'https://relative.invalid/');
        return allowed.includes(parsed.protocol) ? url.trim() : null;
    } catch (e) {
        return null;
    }
}

// Only YouTube embed URLs may be framed.
function safeYouTubeEmbedUrl(url) {
    if (!safeUrl(url, ['https:'])) return null;
    const parsed = new URL(url.trim());
    const hosts = ['www.youtube.com', 'youtube.com', 'www.youtube-nocookie.com'];
    return hosts.includes(parsed.hostname) && parsed.pathname.startsWith('/embed/') ? parsed.href : null;
}

function isSafeEmail(email) {
    return typeof email === 'string' && /^[^\s@<>"'()\\]+@[^\s@<>"'()\\]+\.[^\s@<>"'()\\]+$/.test(email);
}

// Tags the admin editor produces (bold, line break, link) plus a few harmless ones.
const ALLOWED_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'BR', 'P', 'SPAN', 'UL', 'OL', 'LI', 'A']);
// Elements whose content is dropped entirely rather than unwrapped.
const DROP_TAGS = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TEMPLATE', 'NOSCRIPT', 'SVG', 'MATH', 'TEXTAREA', 'SELECT', 'TITLE']);

// Parses HTML inertly and rebuilds it from allowed tags only. Every attribute is
// discarded except a validated href on links. Returns a DocumentFragment.
function sanitizeHtml(html) {
    const doc = new DOMParser().parseFromString(`<body>${String(html || '')}</body>`, 'text/html');
    const fragment = document.createDocumentFragment();

    const copyChildren = (from, to) => {
        from.childNodes.forEach(node => {
            if (node.nodeType === Node.TEXT_NODE) {
                to.appendChild(document.createTextNode(node.textContent));
                return;
            }
            if (node.nodeType !== Node.ELEMENT_NODE) return;

            const tag = node.tagName.toUpperCase();
            if (DROP_TAGS.has(tag)) return;
            if (!ALLOWED_TAGS.has(tag)) {
                copyChildren(node, to); // unwrap unknown tags, keep their text
                return;
            }

            const el = document.createElement(tag.toLowerCase());
            if (tag === 'A') {
                const href = safeUrl(node.getAttribute('href'));
                if (href) {
                    el.setAttribute('href', href);
                    el.setAttribute('target', '_blank');
                    el.setAttribute('rel', 'noopener noreferrer');
                }
            }
            copyChildren(node, el);
            to.appendChild(el);
        });
    };

    copyChildren(doc.body, fragment);
    return fragment;
}

function setSanitizedHtml(element, html) {
    element.replaceChildren(sanitizeHtml(html));
}

function createExternalLink(url, text, className) {
    const a = document.createElement('a');
    if (className) a.className = className;
    a.href = safeUrl(url) || '#';
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = text;
    return a;
}

async function fetchData() {
    try {
        const response = await fetch('data.json');
        const data = await response.json();
        renderSite(data);
    } catch (error) {
        console.error('Error fetching data:', error);
    }
}

function renderSite(data) {
    // Site Configuration
    if (data.siteConfig) {
        document.title = data.siteConfig.title;
        const heroTitle = document.getElementById('hero-title');
        const heroSubtitle = document.getElementById('hero-subtitle');

        if (heroTitle) heroTitle.textContent = data.siteConfig.title || "TGμ";
        if (heroSubtitle) heroSubtitle.textContent = data.siteConfig.subtitle || "";

        const contactBtn = document.getElementById('contact-button');
        if (contactBtn && isSafeEmail(data.siteConfig.contactEmail)) {
            contactBtn.href = `mailto:${data.siteConfig.contactEmail}`;
        }

        // Could handle hero background here if we were using it
    }

    // Events
    const eventsContainer = document.getElementById('events-container');
    if (eventsContainer && data.events) {
        eventsContainer.innerHTML = '';
        data.events.forEach(event => {
            const card = document.createElement('div');
            card.className = 'event-card';

            const imageSrc = safeUrl(event.image, SAFE_MEDIA_PROTOCOLS) || 'assets/event_thumb.png';
            const detailLink = safeUrl(event.link) || '#';

            // Build event card with safe DOM methods
            const imgContainer = document.createElement('div');
            imgContainer.className = 'event-image-container';
            const img = document.createElement('img');
            img.src = imageSrc;
            img.alt = event.title;
            img.className = 'event-image';
            imgContainer.appendChild(img);

            const content = document.createElement('div');
            content.className = 'event-content';

            const dateEl = document.createElement('div');
            dateEl.className = 'event-date';
            dateEl.textContent = event.date;

            const titleEl = document.createElement('h3');
            titleEl.className = 'event-title';
            titleEl.textContent = event.title;

            const descEl = document.createElement('p');
            descEl.className = 'event-desc';
            descEl.textContent = event.description;

            const linkEl = document.createElement('a');
            linkEl.className = 'read-more';
            linkEl.href = detailLink;
            linkEl.target = '_blank';
            linkEl.rel = 'noopener noreferrer';
            linkEl.textContent = '詳細を見る';

            content.appendChild(dateEl);
            content.appendChild(titleEl);
            content.appendChild(descEl);
            content.appendChild(linkEl);

            card.appendChild(imgContainer);
            card.appendChild(content);
            eventsContainer.appendChild(card);
        });
    }

    // About
    const aboutText = document.getElementById('about-text');
    if (aboutText && data.sections && data.sections.about) {
        setSanitizedHtml(aboutText, data.sections.about.content);
    }

    const leaders = document.getElementById('about-leaders');
    if (leaders && data.siteConfig && data.siteConfig.leaders) {
        setSanitizedHtml(leaders, data.siteConfig.leaders);
    }

    // Activities summary on the top page: latest items, date + title only
    const summaryList = document.getElementById('activities-summary');
    if (summaryList && data.activities && Array.isArray(data.activities.items)) {
        summaryList.replaceChildren();
        data.activities.items.slice(0, ACTIVITY_SUMMARY_COUNT).forEach(act => {
            const li = document.createElement('li');
            li.className = 'activity-summary-item';

            const dateEl = document.createElement('span');
            dateEl.className = 'activity-summary-date';
            dateEl.textContent = act.date || '';

            const link = safeUrl(act.link);
            const titleEl = link
                ? createExternalLink(link, act.title || '', 'activity-summary-title')
                : document.createElement('span');
            if (!link) {
                titleEl.className = 'activity-summary-title';
                titleEl.textContent = act.title || '';
            }

            li.appendChild(dateEl);
            li.appendChild(titleEl);
            summaryList.appendChild(li);
        });
    }

    // Activities
    const actContainer = document.getElementById('reports-container') || document.getElementById('activities-container');
    const prContainer = document.getElementById('pr-video-container');
    const mediaContainer = document.getElementById('media-links-container') || document.getElementById('media-container');

    if (data.activities) {

        // Render PR Video if available
        const videoUrl = safeYouTubeEmbedUrl(data.activities.prVideoUrl);
        if (prContainer && videoUrl) {
            const wrapper = document.createElement('div');
            wrapper.className = 'activity-video-container';
            const iframe = document.createElement('iframe');
            iframe.src = videoUrl;
            iframe.title = 'YouTube video player';
            iframe.setAttribute('frameborder', '0');
            iframe.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share');
            iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
            iframe.setAttribute('allowfullscreen', '');
            wrapper.appendChild(iframe);
            prContainer.replaceChildren(wrapper);
        }

        if (actContainer && data.activities.items) {
            actContainer.replaceChildren();
            data.activities.items.forEach(act => {
                const div = document.createElement('div');
                div.className = 'activity-item';

                const dateEl = document.createElement('div');
                dateEl.className = 'activity-date';
                dateEl.textContent = act.date || '';

                const body = document.createElement('div');
                body.className = 'activity-body';

                const titleEl = document.createElement('h3');
                titleEl.className = 'activity-title';
                titleEl.textContent = act.title || '';

                const contentEl = document.createElement('div');
                contentEl.className = 'activity-content';
                setSanitizedHtml(contentEl, (act.content || '').replace(/\n/g, '<br>'));

                body.appendChild(titleEl);
                body.appendChild(contentEl);

                if (safeUrl(act.link)) {
                    const linkWrapper = document.createElement('div');
                    linkWrapper.className = 'read-more-wrapper';
                    linkWrapper.appendChild(createExternalLink(act.link, '詳細を見る', 'read-more'));
                    body.appendChild(linkWrapper);
                }

                div.appendChild(dateEl);
                div.appendChild(body);
                actContainer.appendChild(div);
            });
        }

        if (mediaContainer && data.activities.media) {
            mediaContainer.innerHTML = '';
            // If the old id was used on index.html, format it nicely
            if (mediaContainer.id === 'media-container') {
                mediaContainer.innerHTML = '<h3 class="media-title">メディア掲載実績・連携</h3>';
                const grid = document.createElement('div');
                grid.className = 'media-links-grid';
                data.activities.media.forEach(m => {
                    const a = createExternalLink(m.url, m.title, 'link-card');
                    grid.appendChild(a);
                });
                mediaContainer.appendChild(grid);
            } else {
                // For the new activities.html, just use the grid directly
                data.activities.media.forEach(m => {
                    const a = createExternalLink(m.url, m.title, 'link-card');
                    mediaContainer.appendChild(a);
                });
            }
        }
    }

    // Links
    const linksContainer = document.getElementById('links-container');
    if (linksContainer && data.sections && data.sections.links) {
        linksContainer.innerHTML = '';
        data.sections.links.forEach(categoryObj => {
            const categoryDiv = document.createElement('div');
            categoryDiv.className = 'link-category';
            categoryDiv.style.marginBottom = '40px';

            const categoryTitle = document.createElement('h3');
            categoryTitle.className = 'category-title';
            categoryTitle.textContent = categoryObj.category;
            categoryTitle.style.fontSize = '1.3rem';
            categoryTitle.style.marginBottom = '20px';
            categoryTitle.style.borderBottom = '1px solid var(--border-color)';
            categoryTitle.style.paddingBottom = '10px';
            categoryDiv.appendChild(categoryTitle);

            const gridDiv = document.createElement('div');
            gridDiv.className = 'media-links-grid';

            categoryObj.items.forEach(linkObj => {
                const a = createExternalLink(linkObj.url, linkObj.title, 'link-card');
                gridDiv.appendChild(a);
            });

            categoryDiv.appendChild(gridDiv);
            linksContainer.appendChild(categoryDiv);
        });
    }

    // Subpage Logic (event.html)
    if (window.location.pathname.includes('event.html')) {
        renderEventPage(data);
    }
}

function renderEventPage(data) {
    const urlParams = new URLSearchParams(window.location.search);
    const eventId = urlParams.get('id');
    const loadingEl = document.getElementById('loading');
    const contentEl = document.getElementById('event-page-content');

    if (!eventId || !data.events) {
        loadingEl.textContent = 'Event not found.';
        return;
    }

    const event = data.events.find(e => e.id === eventId);

    if (!event) {
        loadingEl.textContent = 'Event not found.';
        return;
    }

    // Populate data
    document.title = `${event.title} - ${data.siteConfig.title || 'TGμ'}`;
    document.getElementById('event-title').textContent = event.title;
    document.getElementById('event-date').textContent = event.date || '未定';
    document.getElementById('event-time').textContent = event.time || '未定';
    document.getElementById('event-location').textContent = event.location || '未定';
    document.getElementById('event-description').textContent = event.description;

    const detailsSection = document.getElementById('event-details-section');
    if (event.details) {
        document.getElementById('event-details').textContent = event.details;
    } else {
        detailsSection.style.display = 'none';
    }

    const linkContainer = document.getElementById('event-link-container');
    const eventLink = document.getElementById('event-link');
    if (safeUrl(event.link)) {
        eventLink.href = safeUrl(event.link);
    } else {
        linkContainer.style.display = 'none';
    }

    const heroImage = document.getElementById('event-hero-image');
    const eventImage = safeUrl(event.image, SAFE_MEDIA_PROTOCOLS);
    if (eventImage) {
        heroImage.src = eventImage;
        heroImage.alt = event.title || '';
    }

    // Show content
    loadingEl.style.display = 'none';
    contentEl.style.display = 'block';

    // Update Meta Tags for Rich Links (OGP/Twitter)
    const pageUrl = window.location.href;
    const absImage = eventImage ? new URL(eventImage, window.location.origin).href : 'https://tgmu.vercel.app/assets/event_thumb.png';

    const setMeta = (id, content) => {
        const el = document.getElementById(id);
        if (el) el.setAttribute('content', content);
    };

    setMeta('og-title', `${event.title} - TGμ`);
    setMeta('og-description', event.description);
    setMeta('og-url', pageUrl);
    setMeta('og-image', absImage);

    setMeta('twitter-title', `${event.title} - TGμ`);
    setMeta('twitter-description', event.description);
    setMeta('twitter-image', absImage);

    // Update Canonical URL
    const canonicalLink = document.getElementById('canonical-url');
    if (canonicalLink) {
        canonicalLink.setAttribute('href', pageUrl);
    }

    // Update JSON-LD SEO/GEO Schema
    const jsonLdScript = document.getElementById('event-json-ld');
    if (jsonLdScript) {
        try {
            const schema = JSON.parse(jsonLdScript.textContent);
            schema.name = event.title;
            schema.description = event.description;
            schema.url = pageUrl;
            schema.image = absImage;

            if (event.date) {
                schema.startDate = event.date;
            }
            if (event.location) {
                schema.location = {
                    "@type": "Place",
                    "name": event.location,
                    "address": event.location
                };
            }
            jsonLdScript.textContent = JSON.stringify(schema, null, 2);
        } catch (e) {
            console.error("Error updating JSON-LD schema", e);
        }
    }
}
