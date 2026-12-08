import { useState, useEffect, useMemo, useRef } from 'react';
import { X, CheckCircle2, AlertTriangle } from 'lucide-react';
import { getAllSectionsCatalog } from '../db';

const ManualAddModal = ({ onClose, onComplete, existingTypes = [], projectId = null }) => {
    const [formData, setFormData] = useState({
        id: '',
        highway: '',
        type: '',
        district: '',
        city: '',
        county: '',
        coordinates: '',
        endCoordinates: '',
        testing_sn: ''
    });

    const [isNewType, setIsNewType] = useState(false);
    const [newType, setNewType] = useState('');
    const [errors, setErrors] = useState({});
    const [catalog, setCatalog] = useState([]);
    const [isSuggestionsOpen, setIsSuggestionsOpen] = useState(false);
    const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1);
    const [confirmedMatch, setConfirmedMatch] = useState(null);
    const comboboxRef = useRef(null);

    useEffect(() => {
        let active = true;
        getAllSectionsCatalog(projectId).then(entries => {
            if (active) {
                setCatalog(entries);
            }
        });
        return () => {
            active = false;
        };
    }, [projectId]);

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (comboboxRef.current && !comboboxRef.current.contains(e.target)) {
                setIsSuggestionsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // Filter out duplicates and empty types, and keep any auto-filled type selectable
    const uniqueTypes = useMemo(() => {
        const set = new Set(existingTypes.map(t => t?.trim()).filter(Boolean));
        if (formData.type?.trim()) {
            set.add(formData.type.trim());
        }
        return [...set].sort();
    }, [existingTypes, formData.type]);

    const filteredSuggestions = useMemo(() => {
        const q = formData.id.trim().toLowerCase();
        const matches = q
            ? catalog.filter(entry => entry.id.toLowerCase().includes(q))
            : catalog;

        return [...matches]
            .sort((a, b) => {
                if (q) {
                    const aStarts = a.id.toLowerCase().startsWith(q);
                    const bStarts = b.id.toLowerCase().startsWith(q);
                    if (aStarts !== bStarts) return aStarts ? -1 : 1;
                }
                return a.id.localeCompare(b.id);
            })
            .slice(0, 30);
    }, [catalog, formData.id]);

    const exactCatalogMatch = useMemo(() => {
        const trimmed = formData.id.trim().toLowerCase();
        if (!trimmed) return null;
        return catalog.find(entry => entry.id.toLowerCase() === trimmed) || null;
    }, [catalog, formData.id]);

    const handleSelectExistingSection = (entry) => {
        const src = entry.latestSection || {};
        const otherTrips = entry.trips.filter(t => !t.isCurrent).map(t => t.projectName);

        setFormData(prev => ({
            ...prev,
            id: entry.id,
            highway: src.highway || '',
            type: src.type || '',
            district: src.district || '',
            city: src.city || '',
            county: src.county || '',
            coordinates: src.coordinates || '',
            endCoordinates: src.endCoordinates || '',
        }));
        setIsNewType(false);
        setNewType('');
        setConfirmedMatch({
            id: entry.id,
            inCurrentTrip: entry.inCurrentTrip,
            tripNames: otherTrips,
        });
        setIsSuggestionsOpen(false);
        setActiveSuggestionIndex(-1);
        setErrors(prev => ({
            ...prev,
            id: entry.inCurrentTrip ? `Section ID "${entry.id}" already exists in this trip.` : null,
            highway: null,
            type: null,
        }));
    };

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({
            ...prev,
            [name]: value
        }));
        if (name === 'id') {
            if (confirmedMatch && value.trim() !== confirmedMatch.id) {
                setConfirmedMatch(null);
            }
            setIsSuggestionsOpen(true);
            setActiveSuggestionIndex(-1);
        }
        if (errors[name]) {
            setErrors(prev => ({ ...prev, [name]: null }));
        }
    };

    const handleIdKeyDown = (e) => {
        if (!isSuggestionsOpen || filteredSuggestions.length === 0) {
            if (e.key === 'ArrowDown' && filteredSuggestions.length > 0) {
                e.preventDefault();
                setIsSuggestionsOpen(true);
                setActiveSuggestionIndex(0);
            }
            return;
        }

        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActiveSuggestionIndex(prev => (prev + 1) % filteredSuggestions.length);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActiveSuggestionIndex(prev => (prev <= 0 ? filteredSuggestions.length - 1 : prev - 1));
        } else if (e.key === 'Enter' && activeSuggestionIndex >= 0) {
            e.preventDefault();
            handleSelectExistingSection(filteredSuggestions[activeSuggestionIndex]);
        } else if (e.key === 'Escape') {
            setIsSuggestionsOpen(false);
            setActiveSuggestionIndex(-1);
        }
    };

    const handleTypeChange = (e) => {
        const value = e.target.value;
        if (value === '__new__') {
            setIsNewType(true);
            setFormData(prev => ({ ...prev, type: '' }));
        } else {
            setIsNewType(false);
            setFormData(prev => ({ ...prev, type: value }));
        }
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        const newErrors = {};
        const trimmedId = formData.id.trim();

        if (!trimmedId) {
            newErrors.id = 'ID is required';
        } else if (exactCatalogMatch?.inCurrentTrip) {
            newErrors.id = `Section ID "${exactCatalogMatch.id}" already exists in this trip.`;
        }
        if (!formData.highway.trim()) newErrors.highway = 'Highway is required';

        const finalType = isNewType ? newType.trim() : formData.type;
        if (!finalType) newErrors.type = 'Type is required';

        if (Object.keys(newErrors).length > 0) {
            setErrors(newErrors);
            return;
        }

        const sectionData = {
            ...formData,
            id: trimmedId,
            type: finalType,
            status: 'Not Evaluated', // Default status
            details: {} // Init empty details
        };

        onComplete(sectionData);
    };

    const otherTripsForExactMatch = exactCatalogMatch
        ? exactCatalogMatch.trips.filter(t => !t.isCurrent).map(t => t.projectName)
        : [];

    return (
        <div className="modal-overlay">
            <div className="modal-content">
                <div className="modal-header">
                    <h2 id="manual-add-title">Add New Section</h2>
                    <button type="button" className="btn-icon" onClick={onClose} aria-label="Close"><X size={20} /></button>
                </div>

                <form aria-labelledby="manual-add-title" onSubmit={handleSubmit} className="modal-body">
                    <div className="grid-2">
                        <div className="form-group" ref={comboboxRef} style={{ position: 'relative' }}>
                            <label htmlFor="manual-add-id" className="text-sm font-semibold text-muted mb-1 block uppercase tracking-wider">
                                Section ID <span className="text-red-500">*</span>
                            </label>
                            <input
                                id="manual-add-id"
                                type="text"
                                name="id"
                                className="input"
                                value={formData.id}
                                onChange={handleChange}
                                onFocus={() => catalog.length > 0 && setIsSuggestionsOpen(true)}
                                onKeyDown={handleIdKeyDown}
                                placeholder="e.g., IH0035-A"
                                autoComplete="off"
                                autoCorrect="off"
                                autoCapitalize="none"
                                spellCheck={false}
                                role="combobox"
                                aria-expanded={isSuggestionsOpen && filteredSuggestions.length > 0}
                                aria-controls="existing-sections-listbox"
                                aria-autocomplete="list"
                                aria-activedescendant={
                                    isSuggestionsOpen && activeSuggestionIndex >= 0 && filteredSuggestions[activeSuggestionIndex]
                                        ? `existing-section-opt-${activeSuggestionIndex}`
                                        : undefined
                                }
                                autoFocus
                            />

                            {isSuggestionsOpen && filteredSuggestions.length > 0 && (
                                <div
                                    style={{
                                        position: 'absolute',
                                        top: '100%',
                                        left: 0,
                                        minWidth: '100%',
                                        width: 'max(100%, 340px)',
                                        maxWidth: '90vw',
                                        marginTop: '4px',
                                        backgroundColor: 'hsl(var(--card))',
                                        border: '1px solid hsl(var(--border))',
                                        borderRadius: 'var(--radius)',
                                        boxShadow: '0 10px 25px rgba(0,0,0,0.2)',
                                        zIndex: 60,
                                        overflow: 'hidden',
                                    }}
                                >
                                    <div
                                        style={{
                                            padding: '6px 10px',
                                            fontSize: '0.7rem',
                                            fontWeight: 700,
                                            textTransform: 'uppercase',
                                            letterSpacing: '0.05em',
                                            color: 'hsl(var(--muted-foreground))',
                                            backgroundColor: 'hsl(var(--muted) / 0.35)',
                                            borderBottom: '1px solid hsl(var(--border))',
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            alignItems: 'center',
                                        }}
                                    >
                                        <span>Existing Sections</span>
                                        <span>{filteredSuggestions.length}</span>
                                    </div>
                                    <ul
                                        id="existing-sections-listbox"
                                        role="listbox"
                                        aria-label="Existing Sections"
                                        style={{
                                            listStyle: 'none',
                                            margin: 0,
                                            padding: 0,
                                            maxHeight: '220px',
                                            overflowY: 'auto',
                                        }}
                                    >
                                        {filteredSuggestions.map((entry, idx) => {
                                            const otherTripNames = entry.trips.filter(t => !t.isCurrent).map(t => t.projectName);
                                            const metaParts = [
                                                entry.latestSection?.highway,
                                                entry.latestSection?.type,
                                                [entry.latestSection?.city, entry.latestSection?.county].filter(Boolean).join(', ')
                                            ].filter(Boolean);
                                            const isActive = idx === activeSuggestionIndex;

                                            return (
                                                <li
                                                    key={entry.id}
                                                    id={`existing-section-opt-${idx}`}
                                                    role="option"
                                                    aria-selected={confirmedMatch?.id === entry.id}
                                                    style={{ borderBottom: '1px solid hsl(var(--border) / 0.5)' }}
                                                >
                                                    <button
                                                        type="button"
                                                        onMouseDown={(e) => e.preventDefault()}
                                                        onClick={() => handleSelectExistingSection(entry)}
                                                        style={{
                                                            width: '100%',
                                                            textAlign: 'left',
                                                            padding: '8px 10px',
                                                            border: 'none',
                                                            cursor: 'pointer',
                                                            backgroundColor: isActive ? 'hsl(var(--accent))' : 'transparent',
                                                            color: 'hsl(var(--foreground))',
                                                            display: 'flex',
                                                            flexDirection: 'column',
                                                            gap: '3px',
                                                        }}
                                                        onMouseEnter={() => setActiveSuggestionIndex(idx)}
                                                    >
                                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                                                            <strong style={{ fontSize: '0.85rem' }}>{entry.id}</strong>
                                                            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                                                                {entry.inCurrentTrip && (
                                                                    <span style={{
                                                                        fontSize: '0.68rem',
                                                                        fontWeight: 600,
                                                                        padding: '1px 6px',
                                                                        borderRadius: '999px',
                                                                        background: 'rgba(239, 68, 68, 0.14)',
                                                                        color: '#dc2626',
                                                                    }}>
                                                                        Already in this trip
                                                                    </span>
                                                                )}
                                                                {otherTripNames.length > 0 && (
                                                                    <span style={{
                                                                        fontSize: '0.68rem',
                                                                        fontWeight: 500,
                                                                        padding: '1px 6px',
                                                                        borderRadius: '999px',
                                                                        background: 'rgba(59, 130, 246, 0.12)',
                                                                        color: '#2563eb',
                                                                    }}>
                                                                        In: {otherTripNames.join(', ')}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>
                                                        {metaParts.length > 0 && (
                                                            <span style={{ fontSize: '0.73rem', color: 'hsl(var(--muted-foreground))' }}>
                                                                {metaParts.join(' · ')}
                                                            </span>
                                                        )}
                                                    </button>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </div>
                            )}

                            {errors.id && <span className="text-xs text-red-500 mt-1 block">{errors.id}</span>}

                            {!errors.id && confirmedMatch && !confirmedMatch.inCurrentTrip && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '6px', fontSize: '0.75rem', color: '#16a34a' }}>
                                    <CheckCircle2 size={14} style={{ flexShrink: 0 }} />
                                    <span>
                                        Confirmed same section as in <strong>{confirmedMatch.tripNames.join(', ')}</strong> (details auto-filled).
                                    </span>
                                </div>
                            )}

                            {!errors.id && exactCatalogMatch && !exactCatalogMatch.inCurrentTrip && confirmedMatch?.id !== exactCatalogMatch.id && (
                                <div style={{
                                    marginTop: '6px',
                                    padding: '6px 8px',
                                    borderRadius: 'var(--radius)',
                                    background: 'rgba(245, 158, 11, 0.12)',
                                    border: '1px solid rgba(245, 158, 11, 0.35)',
                                    fontSize: '0.75rem',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '6px',
                                }}>
                                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
                                        <AlertTriangle size={14} style={{ color: '#d97706', flexShrink: 0, marginTop: '2px' }} />
                                        <span>
                                            Exists in <strong>{otherTripsForExactMatch.join(', ')}</strong>. Confirm if it&apos;s the same section or use a different ID.
                                        </span>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => handleSelectExistingSection(exactCatalogMatch)}
                                        className="btn"
                                        style={{
                                            alignSelf: 'flex-start',
                                            background: '#16a34a',
                                            color: '#ffffff',
                                            padding: '3px 8px',
                                            fontSize: '0.72rem',
                                        }}
                                    >
                                        Confirm &amp; Auto-fill
                                    </button>
                                </div>
                            )}
                        </div>
                        <div className="form-group">
                            <label htmlFor="manual-add-testing-sn" className="text-sm font-semibold text-muted mb-1 block uppercase tracking-wider">Testing S/N</label>
                            <input
                                id="manual-add-testing-sn"
                                type="text"
                                name="testing_sn"
                                className="input"
                                value={formData.testing_sn}
                                onChange={handleChange}
                                placeholder="Serial Number"
                            />
                        </div>
                    </div>

                    <div className="h-px bg-[hsl(var(--border))] w-full my-4"></div>

                    <div className="grid-2">
                        <div className="form-group">
                            <label htmlFor="manual-add-highway" className="text-sm font-semibold text-muted mb-1 block uppercase tracking-wider">Highway <span className="text-red-500">*</span></label>
                            <input
                                id="manual-add-highway"
                                type="text"
                                name="highway"
                                className="input"
                                value={formData.highway}
                                onChange={handleChange}
                                placeholder="e.g., IH-35"
                            />
                            {errors.highway && <span className="text-xs text-red-500 mt-1 block">{errors.highway}</span>}
                        </div>

                        <div className="form-group">
                            <label htmlFor="manual-add-type" className="text-sm font-semibold text-muted mb-1 block uppercase tracking-wider">Type <span className="text-red-500">*</span></label>
                            {!isNewType ? (
                                <select
                                    id="manual-add-type"
                                    name="type"
                                    className="input"
                                    value={formData.type || ''}
                                    onChange={handleTypeChange}
                                >
                                    <option value="">Select Type...</option>
                                    {uniqueTypes.map(t => (
                                        <option key={t} value={t}>{t}</option>
                                    ))}
                                    <option value="__new__">+ Add New Type</option>
                                </select>
                            ) : (
                                <div className="flex gap-2">
                                    <input
                                        id="manual-add-type"
                                        type="text"
                                        name="newType"
                                        className="input"
                                        value={newType}
                                        onChange={(e) => setNewType(e.target.value)}
                                        placeholder="Enter new type"
                                        autoFocus
                                    />
                                    <button
                                        type="button"
                                        className="btn"
                                        onClick={() => setIsNewType(false)}
                                    >Cancel</button>
                                </div>
                            )}
                            {errors.type && <span className="text-xs text-red-500 mt-1 block">{errors.type}</span>}
                        </div>
                    </div>

                    <div className="grid-2 mt-4">
                        <div className="form-group">
                            <label htmlFor="manual-add-district" className="text-sm font-semibold text-muted mb-1 block uppercase tracking-wider">District</label>
                            <input
                                id="manual-add-district"
                                type="text"
                                name="district"
                                className="input"
                                value={formData.district}
                                onChange={handleChange}
                            />
                        </div>
                        <div className="form-group">
                            <label htmlFor="manual-add-coordinates" className="text-sm font-semibold text-muted mb-1 block uppercase tracking-wider">Start Coordinates</label>
                            <div className="relative">
                                <input
                                    id="manual-add-coordinates"
                                    type="text"
                                    name="coordinates"
                                    className="input font-mono"
                                    value={formData.coordinates}
                                    onChange={handleChange}
                                    placeholder="Lat, Long"
                                />
                            </div>
                        </div>
                        <div className="form-group">
                            <label htmlFor="manual-add-end-coordinates" className="text-sm font-semibold text-muted mb-1 block uppercase tracking-wider">End Coordinates <span style={{fontSize:'0.65rem', fontWeight:400, textTransform:'none', letterSpacing:0}}>(optional)</span></label>
                            <div className="relative">
                                <input
                                    id="manual-add-end-coordinates"
                                    type="text"
                                    name="endCoordinates"
                                    className="input font-mono"
                                    value={formData.endCoordinates}
                                    onChange={handleChange}
                                    placeholder="Lat, Long"
                                />
                            </div>
                        </div>
                    </div>

                    <div className="grid-2 mt-4">
                        <div className="form-group">
                            <label htmlFor="manual-add-city" className="text-sm font-semibold text-muted mb-1 block uppercase tracking-wider">City</label>
                            <input
                                id="manual-add-city"
                                type="text"
                                name="city"
                                className="input"
                                value={formData.city}
                                onChange={handleChange}
                            />
                        </div>
                        <div className="form-group">
                            <label htmlFor="manual-add-county" className="text-sm font-semibold text-muted mb-1 block uppercase tracking-wider">County</label>
                            <input
                                id="manual-add-county"
                                type="text"
                                name="county"
                                className="input"
                                value={formData.county}
                                onChange={handleChange}
                            />
                        </div>
                    </div>

                </form>

                <div className="modal-footer">
                    <button type="button" className="btn" onClick={onClose}>Cancel</button>
                    <button type="button" className="btn btn-primary" onClick={handleSubmit}>Add Section</button>
                </div>
            </div>
        </div>
    );
};

export default ManualAddModal;
