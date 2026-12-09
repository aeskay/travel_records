import { useState, useMemo, useEffect } from 'react';
import { ChevronLeft, ChevronRight, Upload, Plus, Search, ChevronDown, ChevronUp, CheckCircle, Settings as SettingsIcon, Printer, MapPinned, ArrowLeft, CloudDownload, RefreshCw } from 'lucide-react';
import SectionActionMenu from './SectionActionMenu';
import SyncStatusButton from './SyncStatusButton';
import { printSections } from '../utils/printUtils';

const Sidebar = ({
    sections,
    onSelectSection,
    selectedSectionId,
    onOpenImport,
    onOpenManual,
    filterType,
    setFilterType,
    isCollapsed,
    toggleSidebar,
    counts,
    onOpenSettings,
    onOpenMap,
    allTypes,
    onChangeStatus,
    onChangeType,
    onDeleteSection,
    onEdit,
    allSections,
    username,
    onViewOnMap,
    isAdmin,
    projectName,
    onSwitchProject,
    onClone,
    onMove,
    pendingMedia = { localCount: 0, remoteCount: 0 },
    onTriggerSync = null,
    isSyncingMedia = false,
    onPrepareOffline = null,
    isCachingOffline = false
}) => {
    const [searchTerm, setSearchTerm] = useState('');
    const [expandedGroups, setExpandedGroups] = useState({});
    const [isOnline, setIsOnline] = useState(navigator.onLine);

    useEffect(() => {
        const handleOnline = () => setIsOnline(true);
        const handleOffline = () => setIsOnline(false);
        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);
        return () => {
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
        };
    }, []);

    const toggleGroup = (type) => {
        setExpandedGroups(prev => ({ ...prev, [type]: !prev[type] }));
    };

    const groupedSections = useMemo(() => {
        if (!sections) return {};
        const filtered = sections.filter(s =>
            s.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
            s.type.toLowerCase().includes(searchTerm.toLowerCase()) ||
            (s.city && s.city.toLowerCase().includes(searchTerm.toLowerCase()))
        );

        const groups = {};
        filtered.forEach(s => {
            const type = s.type || 'Uncategorized';
            if (!groups[type]) groups[type] = [];
            groups[type].push(s);
        });
        return groups;
    }, [sections, searchTerm]);

    return (
        <aside className={`sidebar ${isCollapsed ? 'collapsed' : 'open'}`}>
            {/* Header */}
            <div className="sidebar-header flex justify-between items-center relative">
                <div style={{ position: 'absolute', top: '8px', right: '40px', zIndex: 10 }}>
                    <SyncStatusButton
                        isOnline={isOnline}
                        isSyncing={isSyncingMedia}
                        localPendingCount={pendingMedia.localCount}
                        remotePendingCount={pendingMedia.remoteCount}
                        onSync={onTriggerSync}
                    />
                </div>
                <div className="flex-1 overflow-hidden mr-8">
                    <h2
                        className="text-lg font-bold cursor-pointer hover:text-primary transition-colors flex items-center gap-2"
                        onClick={() => onSelectSection(null)}
                        title="Go to Dashboard"
                    >
                        <img src="/ttu-logo.svg" style={{ width: '24px', height: '24px' }} alt="TTU Logo" />
                        TechMRT Trip Records
                    </h2>
                    {projectName && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '4px', overflow: 'hidden', minWidth: 0 }}>
                            <button
                                onClick={onSwitchProject}
                                style={{
                                    display: 'flex', alignItems: 'center', gap: '4px',
                                    fontSize: '0.7rem', padding: '2px 7px',
                                    borderRadius: '999px', whiteSpace: 'nowrap', flexShrink: 0,
                                    background: 'hsl(var(--primary) / 0.12)',
                                    color: 'hsl(var(--primary))',
                                    border: '1px solid hsl(var(--primary) / 0.25)',
                                    fontWeight: 600, cursor: 'pointer'
                                }}
                                title="Go back to trip selection"
                            >
                                <ArrowLeft size={10} />
                                All Trips
                            </button>
                            <span style={{ color: 'hsl(var(--muted-foreground))', fontSize: '0.7rem', flexShrink: 0 }}>/</span>
                            <span style={{
                                fontSize: '0.7rem', fontWeight: 500, overflow: 'hidden',
                                textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                                color: 'hsl(var(--foreground) / 0.7)', minWidth: 0
                            }} title={projectName}>
                                {projectName}
                            </span>
                        </div>
                    )}
                </div>
                <button onClick={toggleSidebar} className="btn-icon shrink-0 mobile-shrink">
                    {isCollapsed ? <ChevronRight size={20} /> : <ChevronLeft size={20} />}
                </button>
            </div>

            {!isCollapsed && (
                <>
                    <div className="p-4 flex flex-col gap-4 border-b border-[hsl(var(--border))]">
                        {/* Actions */}
                        {isAdmin && (
                            <div className="flex gap-2">
                                <button className="btn btn-primary w-full" onClick={onOpenImport}>
                                    <Upload size={16} /> Import
                                </button>
                                <button className="btn btn-outline w-full" onClick={onOpenManual}>
                                    <Plus size={16} /> Add
                                </button>
                            </div>
                        )}

                        {/* Search */}
                        <div className="relative">
                            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" style={{ top: '50%', transform: 'translateY(-50%)', marginLeft: '10px' }} />
                            <input
                                type="text"
                                className="input pl-9"
                                style={{ paddingLeft: '2.25rem' }}
                                placeholder="Search..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                            />
                        </div>

                        {/* Filter Tabs */}
                        <div className="sidebar-tabs">
                            {['all', 'evaluated', 'pending', 'excluded'].map(type => (
                                <button
                                    key={type}
                                    onClick={() => setFilterType(type)}
                                    className={`tab-btn ${filterType === type ? 'active' : ''}`}
                                >
                                    {type.charAt(0).toUpperCase() + type.slice(1)} ({counts[type]})
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Scrollable Content */}
                    <div className="sidebar-scroll">
                        {Object.keys(groupedSections).sort().map(type => (
                            <div key={type} className="section-group">
                                <div
                                    className="group-header"
                                    onClick={() => toggleGroup(type)}
                                >
                                    <span className="group-title">{type}</span>
                                    <div className="flex items-center gap-2">
                                        <span className="badge">{groupedSections[type].length}</span>
                                        {expandedGroups[type] ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                    </div>
                                </div>

                                {expandedGroups[type] && (
                                    <div className="mt-1 flex flex-col gap-1 pl-2">
                                        {groupedSections[type].map(section => (
                                            <div
                                                key={section.docId}
                                                className={`section-item ${selectedSectionId === section.docId ? 'active' : ''}`}
                                                onClick={() => onSelectSection(section)}
                                                style={{ flexDirection: 'row', alignItems: 'center' }}
                                            >
                                                <div className="section-info" style={{ flex: 1, minWidth: 0 }}>
                                                    <div className="section-title-row">
                                                        <span className="section-id">{section.id}</span>
                                                        {section.status === 'Evaluated' && <CheckCircle size={14} color="hsl(var(--primary))" />}
                                                    </div>
                                                    <span className="section-subtitle">
                                                        {section.city || 'No City'} • {section.county || 'No County'}
                                                    </span>
                                                </div>
                                                <SectionActionMenu
                                                    section={section}
                                                    allTypes={allTypes}
                                                    onChangeStatus={onChangeStatus}
                                                    onChangeType={onChangeType}
                                                    onDelete={onDeleteSection}
                                                    onEdit={onEdit}
                                                    onClone={onClone}
                                                    onMove={onMove}
                                                    onViewOnMap={onViewOnMap}
                                                    isAdmin={isAdmin}
                                                />
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>

                    {/* Footer */}
                    <div className="sidebar-footer" style={{ display: 'flex', justifyContent: 'space-around', padding: '0.75rem 0.5rem', position: 'relative' }}>
                        {/* Network Status */}


                        <button
                            onClick={onOpenMap}
                            className="btn btn-ghost"
                            style={{ flexDirection: 'column', gap: '4px', padding: '0.5rem', fontSize: '0.7rem', minWidth: '60px' }}
                            title="View trip on map"
                        >
                            <MapPinned size={20} />
                            <span>Trip Map</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => printSections(allSections || [], username)}
                            className="btn btn-ghost"
                            style={{ flexDirection: 'column', gap: '4px', padding: '0.5rem', fontSize: '0.7rem', minWidth: '54px' }}
                            title="Print all sections to PDF"
                        >
                            <Printer size={20} />
                            <span>Print All</span>
                        </button>
                        {onPrepareOffline && (
                            <button
                                type="button"
                                onClick={onPrepareOffline}
                                disabled={isCachingOffline}
                                className="btn btn-ghost"
                                style={{ flexDirection: 'column', gap: '4px', padding: '0.5rem', fontSize: '0.7rem', minWidth: '54px' }}
                                title="Cache trip data for offline field work"
                            >
                                {isCachingOffline ? <RefreshCw size={20} className="animate-spin" /> : <CloudDownload size={20} />}
                                <span>{isCachingOffline ? 'Caching' : 'Offline'}</span>
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={onOpenSettings}
                            className="btn btn-ghost"
                            style={{ flexDirection: 'column', gap: '4px', padding: '0.5rem', fontSize: '0.7rem', minWidth: '54px' }}
                        >
                            <SettingsIcon size={20} />
                            <span>Settings</span>
                        </button>
                    </div>
                </>
            )}
        </aside>
    );
};

export default Sidebar;
