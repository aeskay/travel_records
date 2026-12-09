import { useState, useEffect, useMemo, useRef } from 'react';
import { Map, MapPin, Printer, BookLock, X, Save, ExternalLink, RotateCcw, ChevronLeft, ChevronRight, Plus, CheckCircle2, Circle } from 'lucide-react';
import { addSection, getPrivateNote, savePrivateNote, getSectionOccurrencesAcrossProjects } from '../db';
import DetailEditor from './DetailEditor';
import ErrorBoundary from './ErrorBoundary';
import { useUser } from '../context/UserContext';
import SectionActionMenu from './SectionActionMenu';
import { printSections } from '../utils/printUtils';
import SectionWeatherPanel from './SectionWeatherPanel';

const SectionDetail = ({ section, onUpdate, allTypes, onChangeStatus, onChangeType, onDeleteSection, onEdit, onClone, onMove, onViewOnMap, isAdmin, projectId, projectName, onOpenOtherProjectSection, orderedSections = [], onSelectSection = null }) => {
    const { user } = useUser();
    const [showPrivateNote, setShowPrivateNote] = useState(false);
    const [customTag, setCustomTag] = useState('');
    const [showTagInput, setShowTagInput] = useState(false);
    const [savingEval, setSavingEval] = useState(false);
    const tagBoxRef = useRef(null);

    const occurrenceKey = `${projectId || ''}_${section?.docId || section?.id || ''}`;
    const [occurrenceState, setOccurrenceState] = useState({ key: '', items: [] });
    const [selectionState, setSelectionState] = useState({ key: '', projectId });

    const otherOccurrences = occurrenceState.key === occurrenceKey ? occurrenceState.items : [];
    const selectedOccurrenceProjectId = selectionState.key === occurrenceKey ? selectionState.projectId : projectId;

    const setSelectedOccurrenceProjectId = (nextProjectId) => {
        setSelectionState({ key: occurrenceKey, projectId: nextProjectId });
    };

    useEffect(() => {
        const handleOutside = (e) => {
            if (tagBoxRef.current && !tagBoxRef.current.contains(e.target)) {
                setShowTagInput(false);
            }
        };
        document.addEventListener('mousedown', handleOutside);
        return () => document.removeEventListener('mousedown', handleOutside);
    }, []);

    useEffect(() => {
        let active = true;
        if (!section?.id || !projectId) return;

        getSectionOccurrencesAcrossProjects(section.id, projectId).then(occurrences => {
            if (active) {
                setOccurrenceState({ key: occurrenceKey, items: occurrences });
            }
        });

        return () => {
            active = false;
        };
    }, [section?.id, projectId, occurrenceKey]);

    const activeOccurrence = selectedOccurrenceProjectId !== projectId
        ? otherOccurrences.find(o => o.projectId === selectedOccurrenceProjectId)
        : null;
    const isViewingOtherTrip = Boolean(activeOccurrence);
    const displayedSection = activeOccurrence ? activeOccurrence.section : section;
    const displayedProjectId = activeOccurrence ? activeOccurrence.projectId : projectId;
    const displayedProjectName = activeOccurrence ? activeOccurrence.projectName : projectName;

    const noteKey = `${displayedProjectId || ''}_${displayedSection?.id || ''}_${user?.username || ''}`;
    const [noteState, setNoteState] = useState({ key: '', content: '', loading: false });
    const privateNoteContent = noteState.key === noteKey ? noteState.content : '';
    const loadingNote = Boolean(displayedSection?.id && user && displayedProjectId) && (noteState.key !== noteKey || noteState.loading);

    useEffect(() => {
        let active = true;
        if (displayedSection?.id && user && displayedProjectId) {
            getPrivateNote(displayedSection.id, user.username, displayedProjectId).then(note => {
                if (active) {
                    setNoteState({ key: noteKey, content: note?.content || '', loading: false });
                }
            });
        }
        return () => {
            active = false;
        };
    }, [displayedSection?.id, user, displayedProjectId, noteKey]);

    const handleSavePrivateNote = async () => {
        if (isViewingOtherTrip || !user || !displayedSection || !displayedProjectId) return;
        setNoteState(prev => ({ ...prev, key: noteKey, loading: true }));
        await savePrivateNote(displayedSection.id, user.username, privateNoteContent, displayedProjectId);
        setNoteState({ key: noteKey, content: privateNoteContent, loading: false });
        setShowPrivateNote(false);
    };

    const handleSaveFieldEval = async (updates) => {
        if (!user || !projectId || !section) return;
        setSavingEval(true);
        try {
            await addSection({ ...section, ...updates }, user.username, projectId);
            if (onUpdate) onUpdate();
        } finally {
            setSavingEval(false);
        }
    };

    const handleAddTag = (tagToAdd) => {
        const trimmed = String(tagToAdd || '').trim();
        if (!trimmed) return;
        const currentTags = Array.isArray(section.tags) ? section.tags : [];
        if (!currentTags.some(t => t.toLowerCase() === trimmed.toLowerCase())) {
            handleSaveFieldEval({ tags: [...currentTags, trimmed] });
        }
        setCustomTag('');
        setShowTagInput(false);
    };

    const handleRemoveTag = (tagToRemove) => {
        const currentTags = Array.isArray(section.tags) ? section.tags : [];
        handleSaveFieldEval({ tags: currentTags.filter(t => t !== tagToRemove) });
    };

    const existingTripTags = useMemo(() => {
        const set = new Set();
        orderedSections.forEach(s => {
            if (Array.isArray(s.tags)) {
                s.tags.forEach(t => {
                    const trimmed = String(t || '').trim();
                    if (trimmed) set.add(trimmed);
                });
            }
        });
        return Array.from(set).sort((a, b) => a.localeCompare(b));
    }, [orderedSections]);

    const currentSectionTags = useMemo(
        () => (Array.isArray(section?.tags) ? section.tags : []),
        [section?.tags]
    );

    const tagSuggestions = useMemo(() => {
        const q = customTag.trim().toLowerCase();
        return existingTripTags
            .filter(t => !currentSectionTags.some(cur => cur.toLowerCase() === t.toLowerCase()))
            .filter(t => !q || t.toLowerCase().includes(q))
            .slice(0, 8);
    }, [existingTripTags, currentSectionTags, customTag]);

    const currentOrderedIdx = orderedSections.findIndex(s => s.docId === section?.docId);
    const prevSection = currentOrderedIdx > 0 ? orderedSections[currentOrderedIdx - 1] : null;
    const nextSection = currentOrderedIdx >= 0 && currentOrderedIdx < orderedSections.length - 1 ? orderedSections[currentOrderedIdx + 1] : null;

    if (!section || !section.id) return (
        <div style={{ padding: '2rem', textAlign: 'center', opacity: 0.5 }}>
            <p>No section selected or data is invalid.</p>
        </div>
    );

    return (
        <div className="page-container">
            <div className="dashboard-grid">

                {/* Header Card (Title + Actions + Horizontal Metadata) */}
                <div className="card dashboard-header-card flex-col items-start gap-4">
                    <div className="w-full flex justify-between items-start gap-2 flex-wrap">
                        <div>
                            <div className="flex items-center gap-6">
                                <h1 className="text-lg md:text-2xl font-extrabold tracking-tight text-[hsl(var(--foreground))]">{displayedSection.id}</h1>
                                {/* Badge next to title — desktop only */}
                                <span className="badge bg-sky-500/10 text-sky-600 border border-sky-200/20 text-xs font-medium px-2 py-0.5 rounded">
                                    {displayedSection.type || 'Uncategorized'}
                                </span>
                            </div>
                            <div className="flex items-center gap-2 text-muted mt-1 text-sm">
                                <MapPin size={16} />
                                <span>{displayedSection.city || 'Unknown'}, {displayedSection.county || 'Unknown'}</span>
                            </div>

                        </div>

                        <div className="flex gap-2 items-center flex-wrap map-print">
                            {!isViewingOtherTrip && onSelectSection && orderedSections.length > 1 && (
                                <div className="flex items-center gap-1" style={{ marginRight: '2px' }}>
                                    <button
                                        type="button"
                                        onClick={() => prevSection && onSelectSection(prevSection)}
                                        disabled={!prevSection}
                                        className="btn btn-outline"
                                        style={{ padding: '0.4rem 0.55rem', fontSize: '0.8rem', opacity: prevSection ? 1 : 0.45 }}
                                        title={prevSection ? `Previous: ${prevSection.test_sequence ? `#${prevSection.test_sequence} ` : ''}${prevSection.id}` : 'No previous section'}
                                    >
                                        <ChevronLeft size={16} />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => nextSection && onSelectSection(nextSection)}
                                        disabled={!nextSection}
                                        className="btn btn-outline"
                                        style={{ padding: '0.4rem 0.55rem', fontSize: '0.8rem', opacity: nextSection ? 1 : 0.45 }}
                                        title={nextSection ? `Next: ${nextSection.test_sequence ? `#${nextSection.test_sequence} ` : ''}${nextSection.id}` : 'No next section'}
                                    >
                                        <ChevronRight size={16} />
                                    </button>
                                </div>
                            )}
                            {/* Badge removed from here for mobile */}
                            {displayedSection.coordinates && (() => {
                                const mapsUrl = displayedSection.endCoordinates
                                    ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(displayedSection.endCoordinates)}&waypoints=${encodeURIComponent(displayedSection.coordinates)}`
                                    : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(displayedSection.coordinates)}`;
                                return (
                                    <a
                                        href={mapsUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="btn btn-outline"
                                        title={displayedSection.endCoordinates ? 'Navigate: Current Location → Start → End' : 'Navigate: Current Location → Start'}
                                    >
                                        <Map size={18} /> {displayedSection.endCoordinates ? 'Map (Start→End)' : 'Map'}
                                    </a>
                                );
                            })()}
                            <button
                                type="button"
                                onClick={() => printSections(displayedSection, user?.username)}
                                className="btn btn-outline"
                                title="Print to PDF"
                            >
                                <Printer size={18} /> Print
                            </button>
                            {isViewingOtherTrip ? (
                                onOpenOtherProjectSection && activeOccurrence?.project && (
                                    <button
                                        type="button"
                                        onClick={() => onOpenOtherProjectSection(activeOccurrence.project, activeOccurrence.section)}
                                        className="btn"
                                        style={{ background: '#dc2626', color: '#ffffff' }}
                                        title={`Switch to ${displayedProjectName} to modify this section`}
                                    >
                                        <ExternalLink size={16} /> Open in {displayedProjectName}
                                    </button>
                                )
                            ) : (
                                <SectionActionMenu
                                    section={displayedSection}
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
                            )}
                        </div>
                    </div>

                    {isViewingOtherTrip && (
                        <div
                            className="w-full flex items-center justify-between gap-2 text-sm"
                            style={{
                                flexWrap: 'wrap',
                                padding: '0.625rem 0.875rem',
                                borderRadius: 'var(--radius)',
                                background: 'rgba(245, 158, 11, 0.12)',
                                border: '1px solid rgba(245, 158, 11, 0.35)',
                            }}
                        >
                            <span style={{ color: 'hsl(var(--foreground))' }}>
                                Viewing record from <strong>{displayedProjectName}</strong>
                            </span>
                            <button
                                type="button"
                                onClick={() => setSelectedOccurrenceProjectId(projectId)}
                                className="btn"
                                style={{
                                    background: '#16a34a',
                                    color: '#ffffff',
                                    padding: '0.35rem 0.75rem',
                                    fontSize: '0.8rem',
                                }}
                            >
                                <RotateCcw size={14} /> Back to {projectName || 'Current Trip'}
                            </button>
                        </div>
                    )}

                    {/* Horizontal Metadata - Now inside Header */}
                    <div className="w-full flex flex-wrap gap-6 pt-4 border-t border-[hsl(var(--border))] mt-2">
                        <div className="flex flex-col gap-1">
                            <span className="text-xs font-semibold text-muted uppercase tracking-wider">Highway</span>
                            <span className="font-medium">{displayedSection.highway || 'N/A'}</span>
                        </div>
                        <div className="flex flex-col gap-1">
                            <span className="text-xs font-semibold text-muted uppercase tracking-wider">District</span>
                            <span className="font-medium">{displayedSection.district || 'N/A'}</span>
                        </div>
                        <div className="flex flex-col gap-1">
                            <span className="text-xs font-semibold text-muted uppercase tracking-wider">Sequence</span>
                            <span className="font-medium">{displayedSection.test_sequence || 'N/A'}</span>
                        </div>
                        <div className="flex flex-col gap-1">
                            <span className="text-xs font-semibold text-muted uppercase tracking-wider">Start Coordinates</span>
                            <span className="font-mono text-sm">{displayedSection.coordinates || 'N/A'}</span>
                        </div>
                        {displayedSection.endCoordinates && (
                            <div className="flex flex-col gap-1">
                                <span className="text-xs font-semibold text-muted uppercase tracking-wider">End Coordinates</span>
                                <span className="font-mono text-sm">{displayedSection.endCoordinates}</span>
                            </div>
                        )}
                        <div className="flex flex-col gap-1">
                            <span className="text-xs font-semibold text-muted uppercase tracking-wider">Status</span>
                            <div className="flex flex-col">
                                {!isViewingOtherTrip && isAdmin && onChangeStatus ? (
                                    <button
                                        type="button"
                                        onClick={() => onChangeStatus(section, section.status === 'Evaluated' ? 'Pending' : 'Evaluated')}
                                        title="Click to toggle evaluation status"
                                        style={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '5px',
                                            padding: '2px 8px',
                                            borderRadius: '999px',
                                            fontSize: '0.82rem',
                                            fontWeight: 600,
                                            cursor: 'pointer',
                                            border: `1px solid ${section.status === 'Evaluated' ? 'rgba(34,197,94,0.4)' : 'rgba(234,179,8,0.45)'}`,
                                            background: section.status === 'Evaluated' ? 'rgba(34,197,94,0.12)' : 'rgba(234,179,8,0.12)',
                                            color: section.status === 'Evaluated' ? '#16a34a' : '#ca8a04',
                                            alignSelf: 'flex-start',
                                        }}
                                    >
                                        {section.status === 'Evaluated' ? <CheckCircle2 size={13} /> : <Circle size={13} />}
                                        {section.status || 'Not Evaluated'}
                                    </button>
                                ) : (
                                    <span className={`font-medium ${displayedSection.status === 'Evaluated' ? 'text-green-500' : 'text-yellow-500'}`}>
                                        {displayedSection.status}
                                    </span>
                                )}
                                {displayedSection.status === 'Evaluated' && displayedSection.evaluatedAt && (
                                    <span className="text-xs text-muted">
                                        {new Date(displayedSection.evaluatedAt).toLocaleString()}
                                    </span>
                                )}
                            </div>
                        </div>
                        {otherOccurrences.length > 0 && (
                            <div className="flex flex-col gap-1">
                                <label htmlFor="section-also-in-select" className="text-xs font-semibold text-muted uppercase tracking-wider">
                                    Also In
                                </label>
                                <select
                                    id="section-also-in-select"
                                    name="alsoInProject"
                                    className="input"
                                    value={selectedOccurrenceProjectId}
                                    onChange={(e) => setSelectedOccurrenceProjectId(e.target.value)}
                                    style={{
                                        height: 'auto',
                                        minHeight: '1.85rem',
                                        padding: '0.15rem 0.35rem',
                                        fontSize: '0.8rem',
                                        width: 'auto',
                                        maxWidth: '125px',
                                        textOverflow: 'ellipsis',
                                        overflow: 'hidden',
                                        whiteSpace: 'nowrap',
                                    }}
                                >
                                    <option value={projectId}>{projectName || 'Current'}</option>
                                    {otherOccurrences.map(occ => (
                                        <option key={occ.projectId} value={occ.projectId}>
                                            {occ.projectName}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}
                    </div>

                    {/* Section Tags (only shows tags actually added to this section + typeahead +Tag) */}
                    {(!isViewingOtherTrip || (Array.isArray(displayedSection.tags) && displayedSection.tags.length > 0)) && (
                        <div className="w-full flex flex-wrap items-center gap-2 pt-3 border-t border-[hsl(var(--border))]">
                            <span className="text-xs font-semibold text-muted uppercase tracking-wider">
                                Tags
                            </span>
                            {(isViewingOtherTrip ? (displayedSection.tags || []) : currentSectionTags).map(tag => (
                                <span
                                    key={tag}
                                    style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '5px',
                                        padding: '2px 8px',
                                        borderRadius: '999px',
                                        fontSize: '0.75rem',
                                        fontWeight: 600,
                                        border: '1px solid hsl(var(--primary) / 0.4)',
                                        background: 'hsl(var(--primary) / 0.12)',
                                        color: 'hsl(var(--primary))',
                                    }}
                                >
                                    {tag}
                                    {!isViewingOtherTrip && (
                                        <button
                                            type="button"
                                            onClick={() => handleRemoveTag(tag)}
                                            disabled={savingEval}
                                            aria-label={`Remove ${tag}`}
                                            style={{
                                                background: 'none',
                                                border: 'none',
                                                padding: 0,
                                                cursor: 'pointer',
                                                color: 'inherit',
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                lineHeight: 1,
                                            }}
                                        >
                                            <X size={12} />
                                        </button>
                                    )}
                                </span>
                            ))}
                            {!isViewingOtherTrip && (
                                <div ref={tagBoxRef} style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
                                    {showTagInput ? (
                                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                            <input
                                                type="text"
                                                className="input"
                                                value={customTag}
                                                onChange={(e) => setCustomTag(e.target.value)}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter') {
                                                        e.preventDefault();
                                                        if (customTag.trim()) {
                                                            handleAddTag(customTag);
                                                        } else if (tagSuggestions.length > 0) {
                                                            handleAddTag(tagSuggestions[0]);
                                                        }
                                                    } else if (e.key === 'Escape') {
                                                        setShowTagInput(false);
                                                        setCustomTag('');
                                                    }
                                                }}
                                                placeholder="Type tag..."
                                                aria-label="Add tag"
                                                style={{ height: '1.75rem', width: '135px', padding: '0 8px', fontSize: '0.78rem' }}
                                                autoFocus
                                            />
                                            <button
                                                type="button"
                                                onClick={() => handleAddTag(customTag)}
                                                disabled={!customTag.trim() || savingEval}
                                                className="btn btn-primary"
                                                style={{ padding: '3px 8px', fontSize: '0.72rem' }}
                                            >
                                                Add
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => { setShowTagInput(false); setCustomTag(''); }}
                                                className="btn btn-ghost"
                                                style={{ padding: '3px 5px', fontSize: '0.72rem' }}
                                                aria-label="Cancel tag"
                                            >
                                                <X size={13} />
                                            </button>

                                            {(tagSuggestions.length > 0 || customTag.trim()) && (
                                                <div
                                                    style={{
                                                        position: 'absolute',
                                                        top: 'calc(100% + 4px)',
                                                        left: 0,
                                                        minWidth: '180px',
                                                        maxWidth: '240px',
                                                        backgroundColor: 'hsl(var(--card))',
                                                        border: '1px solid hsl(var(--border))',
                                                        borderRadius: 'var(--radius)',
                                                        boxShadow: '0 8px 20px rgba(0,0,0,0.18)',
                                                        zIndex: 50,
                                                        maxHeight: '180px',
                                                        overflowY: 'auto',
                                                    }}
                                                >
                                                    {tagSuggestions.map(sug => (
                                                        <button
                                                            key={sug}
                                                            type="button"
                                                            onMouseDown={(e) => e.preventDefault()}
                                                            onClick={() => handleAddTag(sug)}
                                                            style={{
                                                                width: '100%',
                                                                textAlign: 'left',
                                                                padding: '6px 10px',
                                                                border: 'none',
                                                                borderBottom: '1px solid hsl(var(--border) / 0.4)',
                                                                background: 'transparent',
                                                                color: 'hsl(var(--foreground))',
                                                                fontSize: '0.78rem',
                                                                cursor: 'pointer',
                                                            }}
                                                        >
                                                            {sug}
                                                        </button>
                                                    ))}
                                                    {customTag.trim() && !tagSuggestions.some(s => s.toLowerCase() === customTag.trim().toLowerCase()) && (
                                                        <button
                                                            type="button"
                                                            onMouseDown={(e) => e.preventDefault()}
                                                            onClick={() => handleAddTag(customTag)}
                                                            style={{
                                                                width: '100%',
                                                                textAlign: 'left',
                                                                padding: '6px 10px',
                                                                border: 'none',
                                                                background: 'hsl(var(--primary) / 0.08)',
                                                                color: 'hsl(var(--primary))',
                                                                fontSize: '0.78rem',
                                                                fontWeight: 600,
                                                                cursor: 'pointer',
                                                            }}
                                                        >
                                                            + Create &ldquo;{customTag.trim()}&rdquo;
                                                        </button>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => setShowTagInput(true)}
                                            style={{
                                                padding: '2px 8px',
                                                borderRadius: '999px',
                                                fontSize: '0.74rem',
                                                border: '1px dashed hsl(var(--border))',
                                                background: 'transparent',
                                                color: 'hsl(var(--muted-foreground))',
                                                cursor: 'pointer',
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '3px',
                                            }}
                                        >
                                            <Plus size={12} /> Tag
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* Weather Panel — between header and activity log */}
                <SectionWeatherPanel
                    key={displayedSection.docId || `${displayedProjectId}_${displayedSection.id}`}
                    section={displayedSection}
                />

                {/* Main Content (Editor) - Full Width */}
                <div className="card dashboard-main-card">
                    <DetailEditor
                        key={displayedSection.docId || `${displayedProjectId}_${displayedSection.id}`}
                        section={displayedSection}
                        projectId={displayedProjectId}
                        onUpdate={isViewingOtherTrip ? undefined : onUpdate}
                        readOnly={isViewingOtherTrip}
                        currentTripName={projectName}
                        viewingTripName={displayedProjectName}
                        onReturnToCurrentTrip={() => setSelectedOccurrenceProjectId(projectId)}
                        onOpenOtherTrip={
                            isViewingOtherTrip && onOpenOtherProjectSection && activeOccurrence?.project
                                ? () => onOpenOtherProjectSection(activeOccurrence.project, activeOccurrence.section)
                                : null
                        }
                    />
                </div>

            </div>

            {/* Private Note Floating Action Button */}
            <button
                onClick={() => setShowPrivateNote(true)}
                className="fixed bottom-6 right-6 btn btn-circle btn-primary shadow-lg z-50 w-14 h-14"
                title="Private Note" style={{ marginTop: '10px' }}
            >
                <BookLock size={24} />
            </button>

            {/* Private Note Modal */}
            {
                showPrivateNote && (
                    <div className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4">
                        <div className="bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-lg shadow-2xl w-full max-w-lg flex flex-col max-h-[90vh]">
                            <div className="flex justify-between items-center p-4 border-b border-[hsl(var(--border))]">
                                <h3 className="text-lg font-bold flex items-center gap-2">
                                    <BookLock className="text-[hsl(var(--primary))]" size={20} />
                                    Private Note{isViewingOtherTrip ? ` (${displayedProjectName} — Read-only)` : ''}
                                </h3>
                                <button type="button" onClick={() => setShowPrivateNote(false)} className="btn btn-ghost btn-sm btn-circle">
                                    <X size={20} />
                                </button>
                            </div>
                            <div className="p-4 flex-1 flex flex-col gap-2">
                                <p className="text-sm text-muted">
                                    {isViewingOtherTrip
                                        ? `Viewing read-only note from ${displayedProjectName}. Open in ${displayedProjectName} to edit.`
                                        : `This note is only visible to you (${user?.username}).`}
                                </p>
                                <textarea
                                    className="w-full flex-1 min-h-[200px] p-3 rounded-md bg-[hsl(var(--background))] border border-[hsl(var(--input))] resize-none focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]"
                                    placeholder={isViewingOtherTrip ? 'No private note in this trip.' : 'Write your private thoughts here...'}
                                    value={privateNoteContent}
                                    onChange={(e) => {
                                        if (!isViewingOtherTrip) {
                                            setNoteState({ key: noteKey, content: e.target.value, loading: false });
                                        }
                                    }}
                                    readOnly={isViewingOtherTrip}
                                />
                            </div>
                            <div className="p-4 border-t border-[hsl(var(--border))] flex justify-end gap-2">
                                <button type="button" onClick={() => setShowPrivateNote(false)} className="btn btn-ghost">
                                    {isViewingOtherTrip ? 'Close' : 'Cancel'}
                                </button>
                                {isViewingOtherTrip ? (
                                    onOpenOtherProjectSection && activeOccurrence?.project && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setShowPrivateNote(false);
                                                onOpenOtherProjectSection(activeOccurrence.project, activeOccurrence.section);
                                            }}
                                            className="btn"
                                            style={{ background: '#dc2626', color: '#ffffff' }}
                                        >
                                            <ExternalLink size={16} /> Open in {displayedProjectName}
                                        </button>
                                    )
                                ) : (
                                    <button type="button" onClick={handleSavePrivateNote} className="btn btn-primary" disabled={loadingNote}>
                                        <Save size={16} />
                                        {loadingNote ? 'Saving...' : 'Save Note'}
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                )
            }
        </div>
    );
};

export default function SectionDetailWithBoundary(props) {
    return (
        <ErrorBoundary>
            <SectionDetail {...props} />
        </ErrorBoundary>
    );
};
