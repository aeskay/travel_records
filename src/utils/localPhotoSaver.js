const SAVE_PHOTOS_TO_DOWNLOADS_KEY = 'save-stamped-photos-locally';
const MAX_CANVAS_PIXELS = 16_000_000; // Safe upper bound for iOS Safari canvas memory (~16 MP)

/**
 * Reads the per-device preference for saving stamped high-res camera photos locally.
 * @returns {boolean}
 */
export const getSavePhotosToDownloads = () => {
    try {
        return localStorage.getItem(SAVE_PHOTOS_TO_DOWNLOADS_KEY) === 'true';
    } catch {
        return false;
    }
};

/**
 * Persists the per-device preference for saving stamped high-res camera photos locally.
 * @param {boolean} enabled
 */
export const setSavePhotosToDownloads = (enabled) => {
    try {
        localStorage.setItem(SAVE_PHOTOS_TO_DOWNLOADS_KEY, String(Boolean(enabled)));
    } catch {
        // Ignore storage errors (e.g., private browsing quota)
    }
};

/**
 * Detects iPhone / iPad (including iPadOS desktop UA mode).
 * @returns {boolean}
 */
export const isIOSDevice = () => {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
};

/**
 * Checks whether the browser supports sharing File objects via Web Share API.
 * @param {File[]} files
 * @returns {boolean}
 */
export const canShareImageFiles = (files) => {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
    if (!Array.isArray(files) || files.length === 0) return false;
    if (typeof navigator.canShare === 'function') {
        try {
            return navigator.canShare({ files });
        } catch {
            return false;
        }
    }
    return false;
};

/**
 * Invokes the native share sheet synchronously for prepared photo items.
 * Must be called before any `await` inside a user click handler on iOS Safari.
 *
 * @param {Array<{ file: File, filename: string }>} items
 * @returns {Promise<'empty'|'unsupported'|'shared'>}
 */
export const sharePhotoFiles = async (items) => {
    if (!Array.isArray(items) || items.length === 0) return 'empty';
    const files = items.map((item) => item.file);
    if (!canShareImageFiles(files)) return 'unsupported';
    await navigator.share({
        files,
        title: files.length === 1 ? items[0].filename : 'Trip Photos',
    });
    return 'shared';
};

/**
 * Formats coordinates and timestamp as:
 * "xx.xxxxxxx, yy.yyyyyyy | MM.DD.YYYY HH:MM AM"
 *
 * @param {GeolocationPosition|null} position
 * @param {Date} date
 * @returns {string}
 */
export const formatPhotoStampText = (position, date = new Date()) => {
    const hasCoords =
        position?.coords &&
        typeof position.coords.latitude === 'number' &&
        typeof position.coords.longitude === 'number';

    const coordText = hasCoords
        ? `${position.coords.latitude.toFixed(7)}, ${position.coords.longitude.toFixed(7)}`
        : 'No GPS Coordinates';

    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const year = date.getFullYear();

    const hours24 = date.getHours();
    const ampm = hours24 >= 12 ? 'PM' : 'AM';
    const hours12 = String(hours24 % 12 || 12).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');

    return `${coordText} | ${month}.${day}.${year} ${hours12}:${minutes} ${ampm}`;
};

/**
 * Builds a clean, sortable JPEG filename for a locally saved camera photo.
 * @param {Date} date
 * @param {string} [sectionLabel]
 * @returns {string}
 */
export const buildStampedPhotoFilename = (date = new Date(), sectionLabel = '') => {
    const pad = (n) => String(n).padStart(2, '0');
    const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
    const safeSection = String(sectionLabel || '')
        .trim()
        .replace(/[^a-z0-9_-]+/gi, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 32);
    return safeSection ? `TripPhoto_${safeSection}_${stamp}.jpg` : `TripPhoto_${stamp}.jpg`;
};

const loadImageElement = (blob) => {
    return new Promise((resolve, reject) => {
        const img = new Image();
        const url = URL.createObjectURL(blob);
        img.onload = () => resolve({ img, url });
        img.onerror = (err) => {
            URL.revokeObjectURL(url);
            reject(err);
        };
        img.src = url;
    });
};

const canvasToJpegBlob = (canvas, quality = 0.95) => {
    return new Promise((resolve, reject) => {
        canvas.toBlob(
            (blob) => {
                if (blob) {
                    resolve(blob);
                } else {
                    reject(new Error('Failed to encode stamped JPEG image.'));
                }
            },
            'image/jpeg',
            quality
        );
    });
};

/**
 * Creates a high-resolution JPEG File copy with a 50% transparent white bottom bar
 * containing GPS coordinates and date/time in black Arial font.
 *
 * @param {Blob|File} sourceBlob
 * @param {GeolocationPosition|null} position
 * @param {Date} date
 * @param {string} [sectionLabel]
 * @returns {Promise<{ blob: Blob, file: File, filename: string }>}
 */
export const createStampedPhotoFile = async (sourceBlob, position, date = new Date(), sectionLabel = '') => {
    let bitmap = null;
    let imgObj = null;

    try {
        let source = null;
        let srcWidth = 0;
        let srcHeight = 0;

        if (typeof createImageBitmap === 'function') {
            try {
                bitmap = await createImageBitmap(sourceBlob);
                source = bitmap;
                srcWidth = bitmap.width;
                srcHeight = bitmap.height;
            } catch {
                bitmap = null;
            }
        }

        if (!source) {
            imgObj = await loadImageElement(sourceBlob);
            source = imgObj.img;
            srcWidth = imgObj.img.naturalWidth || imgObj.img.width;
            srcHeight = imgObj.img.naturalHeight || imgObj.img.height;
        }

        if (!srcWidth || !srcHeight) {
            throw new Error('Image has zero dimensions.');
        }

        // Preserve full resolution up to ~16 MP; proportionally cap ultra-high-MP photos to avoid mobile canvas OOM
        let targetWidth = srcWidth;
        let targetHeight = srcHeight;
        const pixelCount = srcWidth * srcHeight;
        if (pixelCount > MAX_CANVAS_PIXELS) {
            const scale = Math.sqrt(MAX_CANVAS_PIXELS / pixelCount);
            targetWidth = Math.max(1, Math.round(srcWidth * scale));
            targetHeight = Math.max(1, Math.round(srcHeight * scale));
        }

        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
            throw new Error('Canvas 2D context is unavailable.');
        }

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(source, 0, 0, targetWidth, targetHeight);

        const stampText = formatPhotoStampText(position, date);

        // Scale Arial text proportionally to image width and ensure it fits within 92% width
        let fontSize = Math.max(14, Math.round(targetWidth * 0.028));
        ctx.font = `${fontSize}px Arial, Helvetica, sans-serif`;
        const maxTextWidth = targetWidth * 0.92;
        const measuredWidth = ctx.measureText(stampText).width;
        if (measuredWidth > maxTextWidth && measuredWidth > 0) {
            fontSize = Math.max(10, Math.floor(fontSize * (maxTextWidth / measuredWidth)));
            ctx.font = `${fontSize}px Arial, Helvetica, sans-serif`;
        }

        const barHeight = Math.round(fontSize * 1.9);
        const barY = targetHeight - barHeight;

        // 50% transparent white strip across the bottom
        ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.fillRect(0, barY, targetWidth, barHeight);

        // Black Arial text centered in the strip
        ctx.fillStyle = '#000000';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(stampText, targetWidth / 2, barY + barHeight / 2);

        const blob = await canvasToJpegBlob(canvas, 0.95);
        const filename = buildStampedPhotoFilename(date, sectionLabel);
        const file = new File([blob], filename, {
            type: 'image/jpeg',
            lastModified: date.getTime(),
        });

        return { blob, file, filename };
    } finally {
        if (bitmap && typeof bitmap.close === 'function') {
            bitmap.close();
        }
        if (imgObj?.url) {
            URL.revokeObjectURL(imgObj.url);
        }
    }
};

/**
 * Triggers a browser file download (saves into Downloads on Android/Desktop, Files on iOS).
 * @param {Blob} blob
 * @param {string} filename
 */
export const downloadPhotoBlob = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
};
