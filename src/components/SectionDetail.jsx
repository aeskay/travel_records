import { useState, useEffect } from 'react';
import { Map, MapPin, Printer, BookLock, X, Save, ExternalLink, RotateCcw } from 'lucide-react';
import { getPrivateNote, savePrivateNote, getSectionOccurrencesAcrossProjects } from '../db';
import DetailEditor from './DetailEditor';
import ErrorBoundary from './ErrorBoundary';
import { useUser } from '../context/UserContext';
import SectionActionMenu from './SectionActionMenu';
import { printSections } from '../utils/printUtils';
import SectionWeatherPanel from './SectionWeatherPanel';

const SectionDetail = ({ section, onUpdate, allTypes, onChangeStatus, onChangeType, onDeleteSection, onEdit, onClone, onMove, onViewOnMap, isAdmin, projectId, projectName, onOpenOtherProjectSection }) => {
    const { user } = useUser();
    const [showPrivateNote, setShowPrivateNote] = useState(false);

    const occurrenceKey = `${projectId || ''}_${section?.docId || section?.id || ''}`;
    const [occurrenceState, setOccurrenceState] = useState({ key: '', items: [] });
    const [selectionState, setSelectionState] = useState({ key: '', projectId });

    const otherOccurrences = occurrenceState.key === occurrenceKey ? occurrenceState.items : [];
    const selectedOccurrenceProjectId = selectionState.key === occurrenceKey ? selectionState.projectId : projectId;

    const setSelectedOccurrenceProjectId = (nextProjectId) => {
        setSelectionState({ key: occurrenceKey, projectId: nextProjectId });
    };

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
                                Viewing historical record from <strong>{displayedProjectName}</strong> (Read-only)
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
                                    style={{ height: 'auto', minHeight: '2rem', padding: '0.25rem 0.5rem', fontSize: '0.875rem', width: 'auto', maxWidth: '260px' }}
                                >
                                    <option value={projectId}>{projectName || 'Current Trip'} (Current)</option>
                                    {otherOccurrences.map(occ => (
                                        <option key={occ.projectId} value={occ.projectId}>
                                            {occ.projectName} ({occ.section?.status || 'Not Evaluated'})
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}
                        <div className="flex flex-col gap-1">
                            <span className="text-xs font-semibold text-muted uppercase tracking-wider">Status</span>
                            <div className="flex flex-col">
                                <span className={`font-medium ${displayedSection.status === 'Evaluated' ? 'text-green-500' : 'text-yellow-500'}`}>
                                    {displayedSection.status}
                                </span>
                                {displayedSection.status === 'Evaluated' && displayedSection.evaluatedAt && (
                                    <span className="text-xs text-muted">
                                        {new Date(displayedSection.evaluatedAt).toLocaleString()}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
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
