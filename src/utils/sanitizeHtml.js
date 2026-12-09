const BLOCKED_TAGS = new Set(['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'textarea', 'select', 'meta', 'link', 'base']);

const isSafeUrl = (value, attrName) => {
    if (!value) return true;
    const trimmed = value.trim();
    const lower = trimmed.toLowerCase();
    if (lower.startsWith('javascript:') || lower.startsWith('vbscript:') || lower.startsWith('data:text/html')) {
        return false;
    }
    if (attrName === 'src' && lower.startsWith('data:')) {
        return lower.startsWith('data:image/') || lower.startsWith('data:audio/');
    }
    return true;
};

export const sanitizeHtml = (rawHtml) => {
    if (!rawHtml || typeof rawHtml !== 'string') return '';
    try {
        const parser = new DOMParser();
        const doc = parser.parseFromString(rawHtml, 'text/html');

        const walk = (node) => {
            const children = Array.from(node.childNodes);
            for (const child of children) {
                if (child.nodeType !== Node.ELEMENT_NODE) continue;
                const tag = child.tagName.toLowerCase();
                if (BLOCKED_TAGS.has(tag)) {
                    child.remove();
                    continue;
                }
                for (const attr of Array.from(child.attributes)) {
                    const name = attr.name.toLowerCase();
                    if (name.startsWith('on') || name === 'srcdoc') {
                        child.removeAttribute(attr.name);
                        continue;
                    }
                    if ((name === 'href' || name === 'src' || name === 'xlink:href') && !isSafeUrl(attr.value, name)) {
                        child.removeAttribute(attr.name);
                    }
                }
                walk(child);
            }
        };

        walk(doc.body);
        return doc.body.innerHTML;
    } catch {
        return '';
    }
};
