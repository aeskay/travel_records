import { useState } from 'react';
import { Camera } from 'lucide-react';
import { getSavePhotosToDownloads, setSavePhotosToDownloads } from '../utils/localPhotoSaver';

/**
 * Per-device toggle card controlling whether newly captured camera photos
 * are also saved locally as high-res JPEG copies with a coordinate/timestamp banner.
 */
const SavePhotosSettingCard = () => {
    const [enabled, setEnabled] = useState(() => getSavePhotosToDownloads());

    const handleToggle = () => {
        const next = !enabled;
        setEnabled(next);
        setSavePhotosToDownloads(next);
    };

    return (
        <div className="card">
            <div className="flex justify-between items-center gap-4">
                <div style={{ flex: 1, minWidth: 0 }}>
                    <h3 className="text-lg font-medium flex items-center gap-2" style={{ marginBottom: '4px' }}>
                        <Camera size={20} className="text-primary" />
                        <span>Save Images to Downloads</span>
                    </h3>
                    <p className="text-sm text-muted" style={{ margin: 0, lineHeight: 1.45 }}>
                        Save a high-resolution local copy with GPS coordinates and date/time stamped at the bottom whenever you take a photo. The online synced copy stays unchanged.
                    </p>
                    <p className="text-muted" style={{ margin: '6px 0 0', fontSize: '0.75rem', lineHeight: 1.4 }}>
                        Android saves directly to Downloads. iPhone opens a quick prompt to save to Apple Photos (or Files).
                    </p>
                </div>

                <button
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    aria-label="Save images to downloads"
                    onClick={handleToggle}
                    style={{
                        position: 'relative',
                        width: '48px',
                        height: '28px',
                        borderRadius: '9999px',
                        border: '1px solid hsl(var(--border))',
                        backgroundColor: enabled ? 'hsl(var(--primary))' : 'hsl(var(--muted))',
                        transition: 'background-color 0.2s ease',
                        flexShrink: 0,
                        cursor: 'pointer',
                        padding: 0,
                    }}
                >
                    <span
                        style={{
                            position: 'absolute',
                            top: '2px',
                            left: enabled ? '22px' : '2px',
                            width: '22px',
                            height: '22px',
                            borderRadius: '9999px',
                            backgroundColor: '#ffffff',
                            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.3)',
                            transition: 'left 0.2s ease',
                        }}
                    />
                </button>
            </div>
        </div>
    );
};

export default SavePhotosSettingCard;
