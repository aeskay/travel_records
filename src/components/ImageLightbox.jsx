import { useState, useEffect, useRef } from 'react';
import { X, ZoomIn, ZoomOut, ChevronLeft, ChevronRight } from 'lucide-react';

const ImageLightbox = ({ src, photos = [], initialIndex = 0, onClose }) => {
    const [scale, setScale] = useState(1);
    const [index, setIndex] = useState(initialIndex);
    const touchStartXRef = useRef(null);

    useEffect(() => {
        setIndex(initialIndex);
        setScale(1);
    }, [initialIndex]);

    const photoCount = Array.isArray(photos) ? photos.length : 0;
    const hasGallery = photoCount > 0;
    const safeIndex = hasGallery ? Math.min(Math.max(0, index), photoCount - 1) : 0;
    const activeSrc = hasGallery ? photos[safeIndex]?.src : src;
    const activeTimestamp = hasGallery ? photos[safeIndex]?.timestamp : null;

    const goPrev = () => {
        if (photoCount <= 1) return;
        setScale(1);
        setIndex(prev => (prev <= 0 ? photoCount - 1 : prev - 1));
    };

    const goNext = () => {
        if (photoCount <= 1) return;
        setScale(1);
        setIndex(prev => (prev >= photoCount - 1 ? 0 : prev + 1));
    };

    useEffect(() => {
        const handleKey = (e) => {
            if (e.key === 'Escape') onClose();
            else if (e.key === 'ArrowLeft' && photoCount > 1) {
                setScale(1);
                setIndex(prev => (prev <= 0 ? photoCount - 1 : prev - 1));
            } else if (e.key === 'ArrowRight' && photoCount > 1) {
                setScale(1);
                setIndex(prev => (prev >= photoCount - 1 ? 0 : prev + 1));
            }
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [onClose, photoCount]);

    const handleTouchStart = (e) => {
        if (scale === 1 && e.touches?.length === 1) {
            touchStartXRef.current = e.touches[0].clientX;
        }
    };

    const handleTouchEnd = (e) => {
        if (touchStartXRef.current === null || scale !== 1 || !e.changedTouches?.length) return;
        const dx = e.changedTouches[0].clientX - touchStartXRef.current;
        touchStartXRef.current = null;
        if (Math.abs(dx) > 45) {
            if (dx > 0) goPrev();
            else goNext();
        }
    };

    return (
        <div
            style={{
                position: 'fixed', inset: 0, zIndex: 9999,
                background: 'rgba(0,0,0,0.88)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                cursor: 'pointer',
            }}
            onClick={onClose}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
        >
            {hasGallery && photos.length > 1 && (
                <button
                    type="button"
                    aria-label="Previous photo"
                    onClick={(e) => { e.stopPropagation(); goPrev(); }}
                    style={{
                        position: 'absolute',
                        left: '0.75rem',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'rgba(0,0,0,0.65)',
                        color: 'white',
                        border: '1px solid rgba(255,255,255,0.2)',
                        borderRadius: '999px',
                        width: '40px',
                        height: '40px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        zIndex: 2,
                    }}
                >
                    <ChevronLeft size={22} />
                </button>
            )}

            <img
                src={activeSrc}
                alt="Full view"
                onClick={(e) => e.stopPropagation()}
                style={{
                    maxWidth: '90vw',
                    maxHeight: '82vh',
                    objectFit: 'contain',
                    borderRadius: '8px',
                    transform: `scale(${scale})`,
                    transition: 'transform 0.2s ease',
                    cursor: 'default',
                }}
            />

            {hasGallery && photos.length > 1 && (
                <button
                    type="button"
                    aria-label="Next photo"
                    onClick={(e) => { e.stopPropagation(); goNext(); }}
                    style={{
                        position: 'absolute',
                        right: '0.75rem',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'rgba(0,0,0,0.65)',
                        color: 'white',
                        border: '1px solid rgba(255,255,255,0.2)',
                        borderRadius: '999px',
                        width: '40px',
                        height: '40px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        zIndex: 2,
                    }}
                >
                    <ChevronRight size={22} />
                </button>
            )}

            {/* Top counter / date */}
            {hasGallery && (
                <div
                    onClick={(e) => e.stopPropagation()}
                    style={{
                        position: 'absolute',
                        top: '1.25rem',
                        background: 'rgba(0,0,0,0.65)',
                        color: 'white',
                        borderRadius: '999px',
                        padding: '4px 12px',
                        fontSize: '0.78rem',
                        fontWeight: 500,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                    }}
                >
                    <span>{safeIndex + 1} / {photos.length}</span>
                    {activeTimestamp && (
                        <span style={{ opacity: 0.75 }}>{new Date(activeTimestamp).toLocaleDateString()}</span>
                    )}
                </div>
            )}

            {/* Controls */}
            <div
                onClick={(e) => e.stopPropagation()}
                style={{
                    position: 'absolute', bottom: '1.5rem',
                    display: 'flex', alignItems: 'center', gap: '0.4rem',
                    background: 'rgba(0,0,0,0.72)', borderRadius: '12px', padding: '0.45rem 0.6rem',
                }}
            >
                {hasGallery && photos.length > 1 && (
                    <button
                        type="button"
                        aria-label="Previous photo"
                        onClick={goPrev}
                        style={{ color: 'white', background: 'none', border: 'none', cursor: 'pointer', padding: '4px', display: 'flex' }}
                    >
                        <ChevronLeft size={20} />
                    </button>
                )}
                <button
                    type="button"
                    aria-label="Zoom out"
                    onClick={() => setScale(s => Math.max(0.5, s - 0.25))}
                    style={{ color: 'white', background: 'none', border: 'none', cursor: 'pointer', padding: '4px', display: 'flex' }}
                >
                    <ZoomOut size={20} />
                </button>
                <button
                    type="button"
                    onClick={() => setScale(1)}
                    style={{ color: 'white', background: 'none', border: 'none', cursor: 'pointer', padding: '4px', fontSize: '0.8rem' }}
                >
                    {Math.round(scale * 100)}%
                </button>
                <button
                    type="button"
                    aria-label="Zoom in"
                    onClick={() => setScale(s => Math.min(3, s + 0.25))}
                    style={{ color: 'white', background: 'none', border: 'none', cursor: 'pointer', padding: '4px', display: 'flex' }}
                >
                    <ZoomIn size={20} />
                </button>
                {hasGallery && photos.length > 1 && (
                    <button
                        type="button"
                        aria-label="Next photo"
                        onClick={goNext}
                        style={{ color: 'white', background: 'none', border: 'none', cursor: 'pointer', padding: '4px', display: 'flex' }}
                    >
                        <ChevronRight size={20} />
                    </button>
                )}
                <button
                    type="button"
                    aria-label="Close"
                    onClick={onClose}
                    style={{ color: 'white', background: 'none', border: 'none', cursor: 'pointer', padding: '4px', marginLeft: '6px', display: 'flex' }}
                >
                    <X size={20} />
                </button>
            </div>
        </div>
    );
};

export default ImageLightbox;
