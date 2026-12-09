import { CloudCheck, CloudUpload, CloudOff, CloudSync } from 'lucide-react';

const SyncStatusButton = ({
    isOnline,
    isSyncing = false,
    localPendingCount = 0,
    remotePendingCount = 0,
    onSync,
}) => {
    let Icon = CloudCheck;
    let color = '#22c55e';
    let bg = 'rgba(34, 197, 94, 0.12)';
    let border = 'rgba(34, 197, 94, 0.3)';
    let label = 'All synced — tap to sync';

    if (!isOnline) {
        Icon = CloudOff;
        color = '#ef4444';
        bg = 'rgba(239, 68, 68, 0.12)';
        border = 'rgba(239, 68, 68, 0.3)';
        label = localPendingCount > 0
            ? `Offline (${localPendingCount} pending on this device)`
            : 'Offline';
    } else if (isSyncing) {
        Icon = CloudSync;
        color = '#3b82f6';
        bg = 'rgba(59, 130, 246, 0.12)';
        border = 'rgba(59, 130, 246, 0.3)';
        label = 'Syncing media...';
    } else if (localPendingCount > 0) {
        Icon = CloudUpload;
        color = '#d97706';
        bg = 'rgba(245, 158, 11, 0.14)';
        border = 'rgba(245, 158, 11, 0.4)';
        label = `${localPendingCount} pending on this device — tap to sync`;
    } else if (remotePendingCount > 0) {
        label = `All synced on this device (${remotePendingCount} waiting on another device) — tap to check`;
    }

    return (
        <button
            type="button"
            onClick={() => onSync && onSync()}
            disabled={isSyncing}
            title={label}
            aria-label={label}
            style={{
                position: 'relative',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '30px',
                height: '30px',
                borderRadius: '999px',
                border: `1px solid ${border}`,
                background: bg,
                color,
                cursor: isSyncing ? 'default' : 'pointer',
                padding: 0,
                flexShrink: 0,
            }}
        >
            <Icon size={16} className={isSyncing ? 'animate-spin' : ''} />
            {isOnline && !isSyncing && localPendingCount > 0 && (
                <span
                    style={{
                        position: 'absolute',
                        top: '-4px',
                        right: '-4px',
                        minWidth: '15px',
                        height: '15px',
                        padding: '0 3px',
                        borderRadius: '999px',
                        background: '#d97706',
                        color: '#ffffff',
                        fontSize: '0.6rem',
                        fontWeight: 700,
                        lineHeight: '15px',
                        textAlign: 'center',
                    }}
                >
                    {localPendingCount}
                </span>
            )}
        </button>
    );
};

export default SyncStatusButton;
