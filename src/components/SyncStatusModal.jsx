import { useEffect, useState, useCallback } from 'react';
import { X, RefreshCw, Trash2, CloudCheck, CloudUpload, CloudOff, User, AlertTriangle } from 'lucide-react';
import { getPendingMediaDetails, clearPendingMediaFlag } from '../db';
import { useNotification } from '../context/NotificationContext';

const SyncStatusModal = ({ projectId = null, isOnline, isSyncing, onSyncNow, onClose }) => {
    const { showConfirm, showToast } = useNotification();
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);

    const loadItems = useCallback(async () => {
        setLoading(true);
        try {
            const list = await getPendingMediaDetails(projectId);
            setItems(list);
        } catch (err) {
            console.error('Failed to load pending media details:', err);
        } finally {
            setLoading(false);
        }
    }, [projectId]);

    useEffect(() => {
        loadItems();
    }, [loadItems]);

    const hasLocalPending = items.some(item => item.onThisDeviceCount > 0);

    const handleSyncClick = async () => {
        if (!hasLocalPending) {
            showToast("0 items on this device — remaining media can only upload from the device that captured it.");
            return;
        }
        if (onSyncNow) {
            await onSyncNow();
        }
        await loadItems();
    };

    const handleClearItem = async (item) => {
        if (await showConfirm(`Clear the pending sync flag for "${item.sectionId}" (${item.projectName})? Any unuploaded media only on another device will remain marked as synced.`)) {
            await clearPendingMediaFlag(item.id);
            showToast('Cleared pending sync flag');
            await loadItems();
        }
    };

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-content" style={{ maxWidth: '520px' }} onClick={(e) => e.stopPropagation()}>
                <div className="modal-header">
                    <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {isOnline ? <CloudCheck size={20} color="#22c55e" /> : <CloudOff size={20} color="#ef4444" />}
                        Sync Status
                    </h2>
                    <button type="button" className="btn-icon" onClick={onClose} aria-label="Close"><X size={20} /></button>
                </div>

                <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                        <span className="text-sm text-muted">
                            {isOnline ? 'Connected to Firestore' : 'Offline — local changes will upload when connected'}
                        </span>
                        <button
                            type="button"
                            onClick={handleSyncClick}
                            disabled={!isOnline || isSyncing || (!loading && !hasLocalPending)}
                            className="btn btn-primary"
                            style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem', opacity: (!isOnline || isSyncing || (!loading && !hasLocalPending)) ? 0.55 : 1 }}
                        >
                            <RefreshCw size={14} className={isSyncing ? 'animate-spin' : ''} />
                            {isSyncing ? 'Syncing...' : (loading || hasLocalPending ? 'Sync This Device' : 'Nothing on this device')}
                        </button>
                    </div>

                    {!loading && items.length > 0 && !hasLocalPending && (
                        <div style={{
                            padding: '0.6rem 0.75rem',
                            borderRadius: 'var(--radius)',
                            background: 'rgba(59, 130, 246, 0.1)',
                            border: '1px solid rgba(59, 130, 246, 0.3)',
                            fontSize: '0.78rem',
                            color: 'hsl(var(--foreground))',
                        }}>
                            All items were recorded on another device
                        </div>
                    )}

                    {loading ? (
                        <div className="text-sm text-muted" style={{ padding: '1.5rem', textAlign: 'center' }}>
                            Checking pending media...
                        </div>
                    ) : items.length === 0 ? (
                        <div className="text-sm text-muted" style={{ padding: '1.5rem', textAlign: 'center' }}>
                            All media across all trips is synced!
                        </div>
                    ) : (
                        <div className="conflict-list" style={{ maxHeight: '55vh' }}>
                            {items.map(item => (
                                <div
                                    key={item.id}
                                    className="conflict-item"
                                    style={{ cursor: 'default', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}
                                >
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', minWidth: 0, flex: 1 }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                            <strong style={{ fontSize: '0.85rem' }}>{item.sectionId}</strong>
                                            <span className="text-xs text-muted">· {item.projectName}</span>
                                        </div>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '0.75rem', color: 'hsl(var(--muted-foreground))' }}>
                                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontWeight: 600, color: 'hsl(var(--foreground))' }}>
                                                <User size={12} /> {item.author}
                                            </span>
                                            {item.timestamp && (
                                                <span>{new Date(item.timestamp).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })}</span>
                                            )}
                                        </div>
                                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '2px' }}>
                                            {item.onThisDeviceCount > 0 && (
                                                <span style={{
                                                    fontSize: '0.7rem',
                                                    fontWeight: 600,
                                                    padding: '1px 6px',
                                                    borderRadius: '999px',
                                                    background: 'rgba(245, 158, 11, 0.14)',
                                                    color: '#d97706',
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    gap: '3px',
                                                }}>
                                                    <CloudUpload size={11} /> {item.onThisDeviceCount} on this device
                                                </span>
                                            )}
                                            {item.otherDeviceCount > 0 && (
                                                <span style={{
                                                    fontSize: '0.7rem',
                                                    padding: '1px 6px',
                                                    borderRadius: '999px',
                                                    background: 'hsl(var(--muted) / 0.4)',
                                                    color: 'hsl(var(--muted-foreground))',
                                                }}>
                                                    {item.otherDeviceCount} on another device
                                                </span>
                                            )}
                                            {item.mediaSyncError && (
                                                <span style={{
                                                    fontSize: '0.7rem',
                                                    padding: '1px 6px',
                                                    borderRadius: '999px',
                                                    background: 'rgba(239, 68, 68, 0.14)',
                                                    color: '#dc2626',
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    gap: '3px',
                                                }}>
                                                    <AlertTriangle size={11} /> &gt;1 MB limit
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => handleClearItem(item)}
                                        className="btn btn-ghost"
                                        style={{ padding: '4px 6px', color: 'hsl(var(--muted-foreground))' }}
                                        title="Clear pending sync flag"
                                        aria-label={`Clear pending sync flag for ${item.sectionId}`}
                                    >
                                        <Trash2 size={14} />
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <div className="modal-footer">
                    <button type="button" className="btn btn-outline" onClick={onClose}>Close</button>
                </div>
            </div>
        </div>
    );
};

export default SyncStatusModal;
