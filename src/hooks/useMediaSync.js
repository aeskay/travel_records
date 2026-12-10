import { useEffect, useRef, useState, useCallback } from 'react';
import { collection, query, where, onSnapshot, getDocs, doc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { getLocalMedia } from '../utils/mediaStore';
import { useUser } from '../context/UserContext';
import { GLOBAL_ADMIN_EMAIL } from '../db';

const blobToDataUrl = (blob) => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
    });
};

const compressImageBlob = (blob, maxWidth = 1600, quality = 0.8) => {
    return new Promise((resolve, reject) => {
        const img = new Image();
        const url = URL.createObjectURL(blob);
        img.onload = () => {
            const canvas = document.createElement('canvas');
            let w = img.width;
            let h = img.height;
            if (w > maxWidth) {
                h = Math.round((maxWidth / w) * h);
                w = maxWidth;
            }
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);
            const dataUrl = canvas.toDataURL('image/jpeg', quality);
            URL.revokeObjectURL(url);
            resolve(dataUrl);
        };
        img.onerror = (err) => {
            URL.revokeObjectURL(url);
            reject(err);
        };
        img.src = url;
    });
};

// Compress image to highest quality that fits within maxBytes
const compressImageToFit = async (blob, maxBytes) => {
    const tiers = [
        { maxWidth: 1600, quality: 0.82 },
        { maxWidth: 1280, quality: 0.75 },
        { maxWidth: 1024, quality: 0.65 },
        { maxWidth: 800, quality: 0.55 },
        { maxWidth: 600, quality: 0.45 }
    ];

    let dataUrl = null;
    for (const tier of tiers) {
        dataUrl = await compressImageBlob(blob, tier.maxWidth, tier.quality);
        if (dataUrl.length <= maxBytes) {
            return dataUrl;
        }
    }
    return dataUrl;
};

export const useMediaSync = (projectId = null) => {
    const { user } = useUser();
    const [isSyncing, setIsSyncing] = useState(false);
    const isProcessingRef = useRef(false);

    const processSnapshotDocs = useCallback(async (docs) => {
        if (!navigator.onLine || isProcessingRef.current) return { uploaded: 0, skippedRemote: 0, tooLarge: 0 };
        isProcessingRef.current = true;
        setIsSyncing(true);
        let uploaded = 0;
        let skippedRemote = 0;
        let tooLarge = 0;

        try {
            for (const document of docs) {
                const detail = document.data();
                if (!detail.pendingMedia || detail.pendingMedia.length === 0) continue;

                let updatedContent = detail.content;
                const stillPending = [];
                let syncedCount = 0;

                // Firestore max doc size is 1,048,576 bytes; keep safe total budget of 880,000 bytes
                const baseSize = new Blob([updatedContent]).size;
                const maxTotalBudget = Math.max(200_000, 880_000 - baseSize);
                const perItemBudget = Math.floor(maxTotalBudget / detail.pendingMedia.length);

                for (const mediaId of detail.pendingMedia) {
                    try {
                        const blob = await getLocalMedia(mediaId);
                        if (!blob) {
                            // Blob not on this device (created on another device)
                            stillPending.push(mediaId);
                            skippedRemote++;
                            continue;
                        }

                        const isImage =
                            (blob.type && blob.type.startsWith('image/')) ||
                            new RegExp(`<img[^>]*local-media://${mediaId}`, 'i').test(updatedContent);

                        let dataUrl;
                        if (isImage) {
                            try {
                                dataUrl = await compressImageToFit(blob, perItemBudget);
                            } catch {
                                dataUrl = await blobToDataUrl(blob);
                            }
                        } else {
                            dataUrl = await blobToDataUrl(blob);
                        }

                        const hasDataAttr = new RegExp(`data-media-id="${mediaId}"`, 'i').test(updatedContent);
                        if (hasDataAttr) {
                            updatedContent = updatedContent.replaceAll(`local-media://${mediaId}`, dataUrl);
                        } else {
                            updatedContent = updatedContent.replaceAll(
                                `src="local-media://${mediaId}"`,
                                `src="${dataUrl}" data-media-id="${mediaId}"`
                            );
                            updatedContent = updatedContent.replaceAll(`local-media://${mediaId}`, dataUrl);
                        }

                        syncedCount++;
                    } catch (err) {
                        console.error('Failed to sync media:', mediaId, err);
                        stillPending.push(mediaId);
                    }
                }

                if (syncedCount > 0) {
                    const encodedBytes = new Blob([updatedContent]).size;
                    const detailRef = doc(db, 'details', document.id);
                    if (encodedBytes > 950_000) {
                        console.warn(`Detail ${document.id} exceeds Firestore 1 MiB limit after media encoding (${encodedBytes} bytes).`);
                        tooLarge++;
                        try {
                            await updateDoc(detailRef, {
                                mediaSyncError: 'Media too large for Firestore 1 MB document limit (kept locally on device).'
                            });
                        } catch (err) {
                            console.error('Failed to record mediaSyncError:', err);
                        }
                        continue;
                    }

                    try {
                        await updateDoc(detailRef, {
                            content: updatedContent,
                            pendingMedia: stillPending,
                            hasPendingMedia: stillPending.length > 0,
                            mediaSyncError: null
                        });
                        uploaded += syncedCount;
                    } catch (err) {
                        console.error('Failed to update detail after media sync:', err);
                    }
                }
            }
        } finally {
            isProcessingRef.current = false;
            setIsSyncing(false);
        }

        return { uploaded, skippedRemote, tooLarge };
    }, []);

    useEffect(() => {
        if (!user) return;
        const isGlobalAdmin = (user.email || '').trim().toLowerCase() === GLOBAL_ADMIN_EMAIL;
        if (!projectId && !isGlobalAdmin) return;

        const q = projectId
            ? query(collection(db, 'details'), where('projectId', '==', projectId))
            : query(collection(db, 'details'), where('hasPendingMedia', '==', true));

        let latestDocs = [];

        const unsubscribe = onSnapshot(q, async (snapshot) => {
            latestDocs = snapshot.docs.filter(d => d.data()?.hasPendingMedia === true);
            if (latestDocs.length > 0) {
                await processSnapshotDocs(latestDocs);
            }
        });

        const handleOnline = () => {
            if (latestDocs.length > 0) {
                processSnapshotDocs(latestDocs);
            }
        };
        window.addEventListener('online', handleOnline);

        return () => {
            unsubscribe();
            window.removeEventListener('online', handleOnline);
        };
    }, [user, projectId, processSnapshotDocs]);

    const triggerSync = useCallback(async () => {
        if (!user) return { uploaded: 0, skippedRemote: 0, tooLarge: 0 };
        const isGlobalAdmin = (user.email || '').trim().toLowerCase() === GLOBAL_ADMIN_EMAIL;
        if (!projectId && !isGlobalAdmin) return { uploaded: 0, skippedRemote: 0, tooLarge: 0 };

        const q = projectId
            ? query(collection(db, 'details'), where('projectId', '==', projectId))
            : query(collection(db, 'details'), where('hasPendingMedia', '==', true));
        const snap = await getDocs(q);
        const pendingDocs = snap.docs.filter(d => d.data()?.hasPendingMedia === true);
        return processSnapshotDocs(pendingDocs);
    }, [user, projectId, processSnapshotDocs]);

    return { triggerSync, isSyncing };
};


