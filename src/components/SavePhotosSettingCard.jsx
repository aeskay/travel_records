import { useState, useEffect } from 'react';
import { Camera, FolderOpen, RotateCcw } from 'lucide-react';
import {
    getSavePhotosToDownloads,
    setSavePhotosToDownloads,
    supportsCustomPhotoFolder,
    getSavedPhotoFolder,
    pickPhotoFolder,
    clearSavedPhotoFolder,
} from '../utils/localPhotoSaver';

/**
 * Per-device toggle card controlling whether newly captured camera photos
 * are also saved locally as high-res JPEG copies with a coordinate/timestamp banner.
 */
const SavePhotosSettingCard = () => {
    const [enabled, setEnabled] = useState(() => getSavePhotosToDownloads());
    const [folderName, setFolderName] = useState(null);
    const [folderError, setFolderError] = useState('');
    const canPickFolder = supportsCustomPhotoFolder();

    useEffect(() => {
        if (!canPickFolder) return;
        getSavedPhotoFolder().then((saved) => {
            setFolderName(saved?.name || null);
        });
    }, [canPickFolder]);

    const handleToggle = () => {
        const next = !enabled;
        setEnabled(next);
        setSavePhotosToDownloads(next);
    };

    const handleChooseFolder = async () => {
        setFolderError('');
        try {
            const name = await pickPhotoFolder();
            setFolderName(name);
        } catch (err) {
            if (err?.name !== 'AbortError') {
                console.error('Failed to select folder:', err);
                setFolderError(err?.message || 'Could not use that folder. Try creating/selecting a subfolder (e.g., inside Pictures or Documents).');
            }
        }
    };

    const handleResetFolder = async () => {
        setFolderError('');
        await clearSavedPhotoFolder();
        setFolderName(null);
    };

    return (
        <div className="card">
            <div className="flex justify-between items-center gap-4">
                <div style={{ flex: 1, minWidth: 0 }}>
                    <h3 className="text-lg font-medium flex items-center gap-2" style={{ margin: 0 }}>
                        <Camera size={20} className="text-primary" />
                        <span>Save Images Locally</span>
                    </h3>
                </div>

                <button
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    aria-label="Save images locally"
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

            {enabled && canPickFolder && (
                <div
                    style={{
                        marginTop: '12px',
                        paddingTop: '12px',
                        borderTop: '1px solid hsl(var(--border))',
                        fontSize: '0.85rem',
                    }}
                >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-muted">
                            Folder: <strong style={{ color: 'hsl(var(--foreground))' }}>{folderName || 'Downloads (default)'}</strong>
                        </span>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                className="btn btn-outline"
                                onClick={handleChooseFolder}
                                style={{
                                    padding: '6px 12px',
                                    fontSize: '0.8rem',
                                    color: 'hsl(var(--foreground))',
                                    borderColor: 'hsl(var(--border))',
                                    backgroundColor: 'hsl(var(--background))',
                                    cursor: 'pointer',
                                }}
                            >
                                <FolderOpen size={14} /> Choose Folder
                            </button>
                            {folderName && (
                                <button
                                    type="button"
                                    className="btn btn-outline"
                                    onClick={handleResetFolder}
                                    title="Reset to Downloads"
                                    style={{
                                        padding: '6px 8px',
                                        fontSize: '0.8rem',
                                        color: 'hsl(var(--foreground))',
                                        borderColor: 'hsl(var(--border))',
                                        cursor: 'pointer',
                                    }}
                                >
                                    <RotateCcw size={14} />
                                </button>
                            )}
                        </div>
                    </div>
                    {folderError && (
                        <p style={{ margin: '8px 0 0', fontSize: '0.75rem', color: '#ef4444' }}>
                            {folderError}
                        </p>
                    )}
                </div>
            )}
        </div>
    );
};

export default SavePhotosSettingCard;
