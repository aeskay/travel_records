import { useState, useEffect, useMemo } from 'react';
import {
    Calendar,
    Play,
    CloudDownload,
    RefreshCw,
    CheckCircle2,
    ChevronDown,
    ChevronRight,
    BarChart3
} from 'lucide-react';
import { getSharedDaysPlan } from '../db';
import { useUser } from '../context/UserContext';

const StatBox = ({ label, value, color }) => (
    <div className="stat-box" style={{ borderTop: `4px solid ${color}` }}>
        <span className="stat-box-value">{value}</span>
        <span className="stat-box-label">{label}</span>
    </div>
);

const TimelineItem = ({ section, onClick }) => {
    const timeAgo = (date) => {
        const seconds = Math.floor((new Date() - new Date(date)) / 1000);
        let interval = seconds / 31536000;
        if (interval > 1) return Math.floor(interval) + " years ago";
        interval = seconds / 2592000;
        if (interval > 1) return Math.floor(interval) + " months ago";
        interval = seconds / 86400;
        if (interval > 1) return Math.floor(interval) + " days ago";
        interval = seconds / 3600;
        if (interval > 1) return Math.floor(interval) + " hours ago";
        interval = seconds / 60;
        if (interval > 1) return Math.floor(interval) + " minutes ago";
        return Math.floor(seconds) + " seconds ago";
    };

    return (
        <div className="timeline-row" onClick={() => onClick(section)}>
            <div className="timeline-marker-col">
                <div className="timeline-dot" />
                <div className="timeline-line" />
            </div>

            <div className="timeline-body">
                <div className="timeline-header">
                    <h4 className="timeline-id">{section.id}</h4>
                    <span className="timeline-time">{timeAgo(section.lastModified)}</span>
                </div>
                <div className="timeline-desc">
                    <span>{section.highway}</span>
                    {section.city && <span className="timeline-sub"> — {section.city}</span>}
                    {section.lastModifiedBy && (
                        <span className="timeline-sub"> · by {section.lastModifiedBy}</span>
                    )}
                </div>
            </div>
        </div>
    );
};

const DashboardView = ({ sections, counts, projectId, onSelectSection, onPrepareOffline, isCachingOffline = false }) => {
    const { user } = useUser();
    const [daysPlan, setDaysPlan] = useState([]);
    const [activityScope, setActivityScope] = useState('all'); // 'all' | 'mine'
    const [showStats, setShowStats] = useState(true);
    const [showItinerary, setShowItinerary] = useState(false);

    useEffect(() => {
        let active = true;
        if (!projectId) return;
        getSharedDaysPlan(projectId).then(plan => {
            if (active && Array.isArray(plan)) {
                setDaysPlan(plan);
            }
        });
        return () => {
            active = false;
        };
    }, [projectId]);

    const nextPendingSection = useMemo(() => {
        return [...sections]
            .filter(s => s.status !== 'Evaluated')
            .sort((a, b) => {
                const seqA = a.test_sequence && String(a.test_sequence).trim() !== '' ? Number(a.test_sequence) : Infinity;
                const seqB = b.test_sequence && String(b.test_sequence).trim() !== '' ? Number(b.test_sequence) : Infinity;
                if (seqA !== seqB) return seqA - seqB;
                return (a.id || '').localeCompare(b.id || '');
            })[0] || null;
    }, [sections]);

    const sectionBySequence = useMemo(() => {
        const map = new Map();
        sections.forEach(s => {
            if (s.test_sequence !== undefined && s.test_sequence !== null && String(s.test_sequence).trim() !== '') {
                map.set(Number(s.test_sequence), s);
            }
        });
        return map;
    }, [sections]);

    // Recent Activity (Team vs Mine)
    const recentSections = useMemo(() => {
        return [...sections]
            .filter(s => {
                if (!s.lastModified) return false;
                if (activityScope === 'mine') {
                    return user && s.lastModifiedBy === user.username;
                }
                return true;
            })
            .sort((a, b) => new Date(b.lastModified) - new Date(a.lastModified))
            .slice(0, 6);
    }, [sections, user, activityScope]);

    return (
        <div className="dashboard-container fade-in">
            {/* Header */}
            <div className="flex justify-between items-center gap-4" style={{ flexWrap: 'wrap' }}>
                <h1 className="dashboard-title">Trip Overview</h1>

                <div className="flex items-center gap-2" style={{ flexWrap: 'wrap' }}>
                    {onPrepareOffline && (
                        <button
                            type="button"
                            onClick={onPrepareOffline}
                            disabled={isCachingOffline}
                            className="btn btn-outline"
                            style={{ fontSize: '0.82rem', padding: '0.45rem 0.85rem', whiteSpace: 'nowrap' }}
                            title="Pre-cache all trip sections, notes, and schedule for offline use"
                        >
                            {isCachingOffline ? <RefreshCw size={15} className="animate-spin" /> : <CloudDownload size={15} />}
                            {isCachingOffline ? 'Caching...' : 'Prepare Offline'}
                        </button>
                    )}
                    {nextPendingSection && (
                        <button
                            type="button"
                            onClick={() => onSelectSection(nextPendingSection)}
                            className="btn btn-primary"
                            style={{ fontSize: '0.82rem', padding: '0.45rem 0.9rem', whiteSpace: 'nowrap' }}
                            title={`Resume: ${nextPendingSection.test_sequence ? `#${nextPendingSection.test_sequence} ` : ''}${nextPendingSection.id}`}
                        >
                            <Play size={14} />
                            {nextPendingSection.test_sequence ? `Resume #${nextPendingSection.test_sequence}` : 'Resume'}
                        </button>
                    )}
                </div>
            </div>

            {/* Stats Grid (Collapsible) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                <button
                    type="button"
                    onClick={() => setShowStats(prev => !prev)}
                    style={{
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        width: '100%',
                        color: 'hsl(var(--foreground))',
                        textAlign: 'left',
                    }}
                >
                    <span className="text-xl font-bold flex items-center gap-2">
                        <BarChart3 size={20} className="text-[hsl(var(--primary))]" /> Progress Summary
                    </span>
                    {showStats ? <ChevronDown size={18} className="text-muted" /> : <ChevronRight size={18} className="text-muted" />}
                </button>
                {showStats && (
                    <div className="dashboard-stats-grid">
                        <StatBox label="Total Sections" value={counts.all} color="#6366f1" />
                        <StatBox label="Evaluated" value={counts.evaluated} color="#22c55e" />
                        <StatBox label="Pending" value={counts.pending} color="#f59e0b" />
                        <StatBox label="Excluded" value={counts.excluded} color="#ef4444" />
                    </div>
                )}
            </div>

            {/* Day-by-Day Itinerary (Collapsible, collapsed by default so Trip Sequence stays near top) */}
            {daysPlan.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                    <button
                        type="button"
                        onClick={() => setShowItinerary(prev => !prev)}
                        style={{
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            width: '100%',
                            color: 'hsl(var(--foreground))',
                            textAlign: 'left',
                        }}
                    >
                        <span className="text-xl font-bold flex items-center gap-2">
                            <Calendar size={20} className="text-[hsl(var(--primary))]" /> Day-by-Day Itinerary
                            <span className="badge" style={{ fontSize: '0.72rem', fontWeight: 600 }}>
                                {daysPlan.length} {daysPlan.length === 1 ? 'day' : 'days'}
                            </span>
                        </span>
                        {showItinerary ? <ChevronDown size={18} className="text-muted" /> : <ChevronRight size={18} className="text-muted" />}
                    </button>
                    {showItinerary && (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.75rem' }}>
                            {daysPlan.map(day => {
                                const daySections = (day.sequences || [])
                                    .map(seq => sectionBySequence.get(Number(seq)))
                                    .filter(Boolean);
                                const doneCount = daySections.filter(s => s.status === 'Evaluated').length;
                                const formattedDate = day.date
                                    ? new Date(`${day.date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
                                    : 'No date set';

                                return (
                                    <div
                                        key={day.day}
                                        className="card"
                                        style={{ margin: 0, padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}
                                    >
                                        <div className="flex justify-between items-center">
                                            <div>
                                                <strong style={{ fontSize: '0.95rem' }}>Day {day.day}</strong>
                                                <span className="text-xs text-muted" style={{ marginLeft: '0.5rem' }}>{formattedDate}</span>
                                            </div>
                                            <span className="text-xs font-semibold" style={{ color: doneCount === daySections.length && daySections.length > 0 ? '#16a34a' : 'hsl(var(--muted-foreground))' }}>
                                                {doneCount}/{daySections.length} done
                                            </span>
                                        </div>
                                        {daySections.length > 0 ? (
                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                                                {daySections.map(sec => {
                                                    const isDone = sec.status === 'Evaluated';
                                                    return (
                                                        <button
                                                            key={sec.docId || sec.id}
                                                            type="button"
                                                            onClick={() => onSelectSection(sec)}
                                                            style={{
                                                                border: `1px solid ${isDone ? 'rgba(34,197,94,0.4)' : 'rgba(245,158,11,0.4)'}`,
                                                                background: isDone ? 'rgba(34,197,94,0.1)' : 'rgba(245,158,11,0.1)',
                                                                color: isDone ? '#16a34a' : '#d97706',
                                                                borderRadius: '6px',
                                                                padding: '2px 7px',
                                                                fontSize: '0.73rem',
                                                                fontWeight: 600,
                                                                cursor: 'pointer',
                                                                display: 'inline-flex',
                                                                alignItems: 'center',
                                                                gap: '4px',
                                                            }}
                                                            title={`${sec.id} (${sec.status || 'Pending'})`}
                                                        >
                                                            {isDone && <CheckCircle2 size={11} />}
                                                            #{sec.test_sequence} {sec.id}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        ) : (
                                            <span className="text-xs text-muted">No stops assigned to this day.</span>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}

            {/* Trip Calendar - Sequence Grid */}
            <div className="flex flex-col gap-4">
                <h2 className="text-xl font-bold">Trip Sequence</h2>

                <div className="calendar-section">
                    <div className="sequence-grid">
                        {sections
                            .filter(s => s.test_sequence && String(s.test_sequence).trim() !== '')
                            .sort((a, b) => Number(a.test_sequence) - Number(b.test_sequence))
                            .map(section => {
                                const isEvaluated = section.status === 'Evaluated';
                                return (
                                    <div
                                        key={section.id}
                                        className={`sequence-item ${isEvaluated ? 'evaluated' : 'pending'}`}
                                        title={`#${section.test_sequence}: ${section.id} (${section.status || 'Pending'})`}
                                        onClick={() => onSelectSection(section)}
                                        style={{ cursor: 'pointer' }}
                                    >
                                        {section.test_sequence}
                                    </div>
                                );
                            })}
                    </div>
                    {sections.filter(s => s.test_sequence && String(s.test_sequence).trim() !== '').length === 0 && (
                        <div className="p-8 border border-dashed rounded-lg text-center text-muted w-full">
                            No sequenced stops found. Go to the Map view to sequence your trip.
                        </div>
                    )}
                </div>
            </div>

            {/* Recently Edited */}
            <div className="flex flex-col gap-4">
                <div className="flex justify-between items-center gap-2" style={{ flexWrap: 'wrap' }}>
                    <h2 className="text-xl font-bold">Recently Edited</h2>
                    <div className="flex gap-1" style={{ background: 'hsl(var(--muted) / 0.35)', padding: '3px', borderRadius: 'var(--radius)' }}>
                        <button
                            type="button"
                            onClick={() => setActivityScope('all')}
                            className="btn"
                            style={{
                                padding: '3px 10px',
                                fontSize: '0.75rem',
                                background: activityScope === 'all' ? 'hsl(var(--card))' : 'transparent',
                                color: activityScope === 'all' ? 'hsl(var(--foreground))' : 'hsl(var(--muted-foreground))',
                            }}
                        >
                            All Team
                        </button>
                        <button
                            type="button"
                            onClick={() => setActivityScope('mine')}
                            className="btn"
                            style={{
                                padding: '3px 10px',
                                fontSize: '0.75rem',
                                background: activityScope === 'mine' ? 'hsl(var(--card))' : 'transparent',
                                color: activityScope === 'mine' ? 'hsl(var(--foreground))' : 'hsl(var(--muted-foreground))',
                            }}
                        >
                            My Edits
                        </button>
                    </div>
                </div>

                <div className="timeline-container">
                    {recentSections.length > 0 ? (
                        recentSections.map(section => (
                            <TimelineItem
                                key={section.id}
                                section={section}
                                onClick={onSelectSection}
                            />
                        ))
                    ) : (
                        <div className="no-activity">
                            No recent activity found.
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default DashboardView;
