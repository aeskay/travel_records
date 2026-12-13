import { openDB } from 'idb';
import piexif from 'piexifjs';

const SAVE_PHOTOS_TO_DOWNLOADS_KEY = 'save-stamped-photos-locally';
const MAX_CANVAS_PIXELS = 16_000_000; // Safe upper bound for iOS Safari canvas memory (~16 MP)
const FOLDER_DB_NAME = 'trip-photo-folder-db';
const FOLDER_STORE_NAME = 'settings';
const FOLDER_HANDLE_KEY = 'directoryHandle';

const getFolderDB = () => {
    return openDB(FOLDER_DB_NAME, 1, {
        upgrade(db) {
            if (!db.objectStoreNames.contains(FOLDER_STORE_NAME)) {
                db.createObjectStore(FOLDER_STORE_NAME, { keyPath: 'id' });
            }
        },
    });
};

export const supportsCustomPhotoFolder = () => {
    return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
};

export const getSavedPhotoFolder = async () => {
    if (!supportsCustomPhotoFolder()) return null;
    try {
        const db = await getFolderDB();
        const record = await db.get(FOLDER_STORE_NAME, FOLDER_HANDLE_KEY);
        return record?.handle ? { handle: record.handle, name: record.name || record.handle.name } : null;
    } catch {
        return null;
    }
};

export const pickPhotoFolder = async () => {
    if (!supportsCustomPhotoFolder()) {
        throw new Error('Folder selection is not supported in this browser.');
    }
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    let permission = await handle.queryPermission({ mode: 'readwrite' });
    if (permission !== 'granted') {
        permission = await handle.requestPermission({ mode: 'readwrite' });
    }
    if (permission !== 'granted') {
        throw new Error(`Folder write permission was ${permission}.`);
    }
    const db = await getFolderDB();
    await db.put(FOLDER_STORE_NAME, {
        id: FOLDER_HANDLE_KEY,
        handle,
        name: handle.name,
    });
    return handle.name;
};

export const clearSavedPhotoFolder = async () => {
    try {
        const db = await getFolderDB();
        await db.delete(FOLDER_STORE_NAME, FOLDER_HANDLE_KEY);
    } catch {
        // Ignore storage errors
    }
};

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
 * Formats coordinates, date, and time into separate stamp parts.
 *
 * @param {GeolocationPosition|null} position
 * @param {Date} date
 * @returns {{ coordText: string, dateText: string, timeText: string }}
 */
export const formatPhotoStampParts = (position, date = new Date()) => {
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

    return {
        coordText,
        dateText: `${month}.${day}.${year}`,
        timeText: `${hours12}:${minutes} ${ampm}`,
    };
};

/**
 * Formats coordinates and timestamp as a single string.
 *
 * @param {GeolocationPosition|null} position
 * @param {Date} date
 * @returns {string}
 */
export const formatPhotoStampText = (position, date = new Date()) => {
    const { coordText, dateText, timeText } = formatPhotoStampParts(position, date);
    return `${coordText}   ${dateText}   ${timeText}`;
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

const blobToDataUrl = (blob) => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error || new Error('Failed to read blob'));
        reader.readAsDataURL(blob);
    });
};

const jpegDataUrlToBlob = (dataUrl) => {
    const base64 = dataUrl.split(',')[1];
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: 'image/jpeg' });
};

const formatExifDateTime = (date) => {
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}:${pad(date.getMonth() + 1)}:${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
};

const applyTimestampAndGpsToExif = (exifObj, position, date) => {
    // Canvas already baked orientation into pixels; reset Orientation to normal (1)
    exifObj['0th'][piexif.ImageIFD.Orientation] = 1;

    // Write capture date/time
    const exifDateStr = formatExifDateTime(date);
    exifObj['0th'][piexif.ImageIFD.DateTime] = exifDateStr;
    exifObj.Exif[piexif.ExifIFD.DateTimeOriginal] = exifDateStr;
    exifObj.Exif[piexif.ExifIFD.DateTimeDigitized] = exifDateStr;

    // Write GPS coordinates if available
    const hasCoords =
        position?.coords &&
        typeof position.coords.latitude === 'number' &&
        typeof position.coords.longitude === 'number';

    if (hasCoords) {
        const { latitude, longitude, altitude } = position.coords;
        exifObj.GPS[piexif.GPSIFD.GPSVersionID] = [2, 3, 0, 0];
        exifObj.GPS[piexif.GPSIFD.GPSLatitudeRef] = latitude >= 0 ? 'N' : 'S';
        exifObj.GPS[piexif.GPSIFD.GPSLatitude] = piexif.GPSHelper.degToDmsRational(Math.abs(latitude));
        exifObj.GPS[piexif.GPSIFD.GPSLongitudeRef] = longitude >= 0 ? 'E' : 'W';
        exifObj.GPS[piexif.GPSIFD.GPSLongitude] = piexif.GPSHelper.degToDmsRational(Math.abs(longitude));

        if (typeof altitude === 'number' && !Number.isNaN(altitude)) {
            exifObj.GPS[piexif.GPSIFD.GPSAltitudeRef] = altitude >= 0 ? 0 : 1;
            exifObj.GPS[piexif.GPSIFD.GPSAltitude] = [Math.round(Math.abs(altitude) * 100), 100];
        }

        const pad = (n) => String(n).padStart(2, '0');
        exifObj.GPS[piexif.GPSIFD.GPSDateStamp] = `${date.getUTCFullYear()}:${pad(date.getUTCMonth() + 1)}:${pad(date.getUTCDate())}`;
        exifObj.GPS[piexif.GPSIFD.GPSTimeStamp] = [
            [date.getUTCHours(), 1],
            [date.getUTCMinutes(), 1],
            [date.getUTCSeconds(), 1],
        ];
    }
    return exifObj;
};

const injectExifMetadata = async (jpegBlob, sourceBlob, position, date) => {
    try {
        let exifObj = { '0th': {}, Exif: {}, GPS: {} };
        let loadedMake = null;
        let loadedModel = null;

        // Preserve non-orientation camera metadata from original JPEG if available
        const srcType = (sourceBlob?.type || '').toLowerCase();
        if (srcType === 'image/jpeg' || srcType === 'image/jpg' || (sourceBlob?.name && /\.jpe?g$/i.test(sourceBlob.name))) {
            try {
                const srcDataUrl = await blobToDataUrl(sourceBlob);
                const loaded = piexif.load(srcDataUrl);
                const copied0th = { ...(loaded['0th'] || {}) };
                const copiedExif = { ...(loaded.Exif || {}) };
                // Strip binary blobs that frequently break piexif.dump on Pixel/Samsung JPEGs
                delete copiedExif[piexif.ExifIFD.MakerNote];
                delete copiedExif[piexif.ExifIFD.UserComment];
                if (typeof copied0th[piexif.ImageIFD.Make] === 'string') loadedMake = copied0th[piexif.ImageIFD.Make];
                if (typeof copied0th[piexif.ImageIFD.Model] === 'string') loadedModel = copied0th[piexif.ImageIFD.Model];
                exifObj = {
                    '0th': copied0th,
                    Exif: copiedExif,
                    GPS: {},
                };
            } catch {
                // Source image had no readable EXIF; continue with fresh EXIF object
            }
        }

        applyTimestampAndGpsToExif(exifObj, position, date);

        let exifBytes;
        try {
            exifBytes = piexif.dump(exifObj);
        } catch {
            // If any copied camera tag failed piexif.dump, fall back to clean minimal EXIF so GPS + date are never lost
            const minimal = { '0th': {}, Exif: {}, GPS: {} };
            if (loadedMake) minimal['0th'][piexif.ImageIFD.Make] = loadedMake;
            if (loadedModel) minimal['0th'][piexif.ImageIFD.Model] = loadedModel;
            applyTimestampAndGpsToExif(minimal, position, date);
            exifBytes = piexif.dump(minimal);
        }

        const jpegDataUrl = await blobToDataUrl(jpegBlob);
        const withExifDataUrl = piexif.insert(exifBytes, jpegDataUrl);
        return jpegDataUrlToBlob(withExifDataUrl);
    } catch (err) {
        console.warn('EXIF metadata injection skipped:', err);
        return jpegBlob;
    }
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

        const { coordText, dateText, timeText } = formatPhotoStampParts(position, date);

        // Edge padding (4% each side) and proportional Arial text scaled to fit with even gaps
        const edgePadding = Math.max(12, Math.round(targetWidth * 0.04));
        const usableWidth = Math.max(1, targetWidth - edgePadding * 2);
        let fontSize = Math.max(14, Math.round(targetWidth * 0.028));
        ctx.font = `${fontSize}px Arial, Helvetica, sans-serif`;

        const minGap = Math.max(12, Math.round(targetWidth * 0.03));
        const totalTextWidth =
            ctx.measureText(coordText).width +
            ctx.measureText(dateText).width +
            ctx.measureText(timeText).width;
        const requiredWidth = totalTextWidth + minGap * 2;
        if (requiredWidth > usableWidth && totalTextWidth > 0) {
            fontSize = Math.max(10, Math.floor(fontSize * (usableWidth / requiredWidth)));
            ctx.font = `${fontSize}px Arial, Helvetica, sans-serif`;
        }

        const barHeight = Math.round(fontSize * 1.9);
        const barY = targetHeight - barHeight;
        const centerY = barY + barHeight / 2;

        // 50% transparent white strip across the bottom
        ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.fillRect(0, barY, targetWidth, barHeight);

        // Black Arial text: coordinates left, date centered between them, time right
        ctx.fillStyle = '#000000';
        ctx.textBaseline = 'middle';

        const coordWidth = ctx.measureText(coordText).width;
        const timeWidth = ctx.measureText(timeText).width;

        ctx.textAlign = 'left';
        ctx.fillText(coordText, edgePadding, centerY);

        ctx.textAlign = 'right';
        ctx.fillText(timeText, targetWidth - edgePadding, centerY);

        const middleX = (edgePadding + coordWidth + (targetWidth - edgePadding - timeWidth)) / 2;
        ctx.textAlign = 'center';
        ctx.fillText(dateText, middleX, centerY);

        const rawBlob = await canvasToJpegBlob(canvas, 0.95);
        const blob = await injectExifMetadata(rawBlob, sourceBlob, position, date);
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

/**
 * Saves a photo Blob to the user-selected custom folder (if supported & configured),
 * falling back to standard browser Downloads (or returning 'needs_permission' when
 * user activation is required to re-grant folder access).
 *
 * @param {Blob} blob
 * @param {string} filename
 * @param {{ allowDownloadFallback?: boolean, requestPermissionOnPrompt?: boolean }} [options]
 * @returns {Promise<{ savedTo: 'folder'|'downloads'|'needs_permission', folderName?: string, fallbackReason?: string|null }>}
 */
export const savePhotoLocally = async (blob, filename, options = {}) => {
    const { allowDownloadFallback = true, requestPermissionOnPrompt = true } = options;
    const saved = await getSavedPhotoFolder();
    let fallbackReason = null;

    if (saved?.handle) {
        try {
            let permission = await saved.handle.queryPermission({ mode: 'readwrite' });
            if (permission === 'prompt') {
                if (!requestPermissionOnPrompt) {
                    return { savedTo: 'needs_permission', folderName: saved.name, handle: saved.handle };
                }
                try {
                    permission = await saved.handle.requestPermission({ mode: 'readwrite' });
                } catch {
                    if (!allowDownloadFallback) {
                        return { savedTo: 'needs_permission', folderName: saved.name, handle: saved.handle };
                    }
                    fallbackReason = 'Tap to grant folder access';
                }
            }
            if (permission === 'granted') {
                const fileHandle = await saved.handle.getFileHandle(filename, { create: true });
                const writable = await fileHandle.createWritable();
                await writable.write(blob);
                await writable.close();
                return { savedTo: 'folder', folderName: saved.name };
            }
            if (permission === 'prompt' && !allowDownloadFallback) {
                return { savedTo: 'needs_permission', folderName: saved.name, handle: saved.handle };
            }
            fallbackReason = fallbackReason || `Folder permission: ${permission}`;
        } catch (err) {
            console.warn('Custom folder save failed, falling back to Downloads:', err);
            fallbackReason = err?.message || err?.name || 'Folder write failed';
        }
    }

    downloadPhotoBlob(blob, filename);
    return { savedTo: 'downloads', fallbackReason };
};

/**
 * Requests write permission on a cached directory handle (must be called directly
 * inside a user click handler) and writes all queued photo blobs into it.
 *
 * @param {FileSystemDirectoryHandle} handle
 * @param {Array<{ blob: Blob, filename: string }>} items
 * @returns {Promise<{ savedCount: number }>}
 */
export const writeBlobsToFolderHandle = async (handle, items) => {
    if (!handle || !Array.isArray(items) || items.length === 0) {
        return { savedCount: 0 };
    }
    try {
        const permission = await handle.requestPermission({ mode: 'readwrite' });
        if (permission !== 'granted') {
            return { savedCount: 0 };
        }
        let savedCount = 0;
        for (const item of items) {
            const fileHandle = await handle.getFileHandle(item.filename, { create: true });
            const writable = await fileHandle.createWritable();
            await writable.write(item.blob);
            await writable.close();
            savedCount++;
        }
        return { savedCount };
    } catch (err) {
        console.warn('writeBlobsToFolderHandle failed:', err);
        return { savedCount: 0 };
    }
};
