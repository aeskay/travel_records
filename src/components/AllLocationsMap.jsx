import { useState, useEffect, useMemo, useRef } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import {
    MapPin,
    ExternalLink,
    Navigation,
    Search,
    Filter,
    X,
    ChevronRight,
    Maximize2,
    Loader,
    CheckCircle,
    Clock,
    Layers,
} from 'lucide-react';
import 'leaflet/dist/leaflet.css';
import { getSections } from '../db';
import { getAccurateCurrentPosition } from '../utils/geoUtils';

const DEFAULT_CENTER = [33.58703457593024, -101.87436165377096];
const CARTO_KEY = import.meta.env.VITE_CARTO_API_KEY || 'cb1_3x0o_1_0e98f5ff4c4adb42019dcfeb';
const DARK_TILES = `https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png${CARTO_KEY ? `?key=${CARTO_KEY}` : ''}`;
const LIGHT_TILES = `https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png${CARTO_KEY ? `?key=${CARTO_KEY}` : ''}`;

const parseCoords = (coordString) => {
    if (!coordString || typeof coordString !== 'string') return null;
    const parts = coordString.split(',').map((s) => parseFloat(s.trim()));
    if (parts.length === 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
        if (Math.abs(parts[0]) <= 90 && Math.abs(parts[1]) <= 180) {
            return [parts[0], parts[1]];
        }
    }
    return null;
};

const createLocationIcon = (hasEvaluated, tripCount) => {
    const bg = hasEvaluated ? '#22c55e' : '#f59e0b';
    const border = hasEvaluated ? '#15803d' : '#b45309';

    if (tripCount > 1) {
        return L.divIcon({
            className: 'custom-map-marker',
            html: `<div style="
                min-width: 24px; height: 24px; padding: 0 5px;
                background: ${bg};
                border: 2px solid #ffffff;
                outline: 2px solid ${border};
                border-radius: 9999px;
                color: #ffffff;
                font-size: 11px;
                font-weight: 700;
                display: flex;
                align-items: center;
                justify-content: center;
                box-shadow: 0 2px 6px rgba(0,0,0,0.45);
            ">${tripCount}</div>`,
            iconSize: [24, 24],
            iconAnchor: [12, 12],
            popupAnchor: [0, -14],
        });
    }

    return L.divIcon({
        className: 'custom-map-marker',
        html: `<div style="
            width: 14px; height: 14px;
            background: ${bg};
            border: 3px solid ${border};
            border-radius: 50%;
            box-shadow: 0 0 8px ${bg}88, 0 2px 6px rgba(0,0,0,0.4);
        "></div>`,
        iconSize: [20, 20],
        iconAnchor: [10, 10],
        popupAnchor: [0, -14],
    });
};

const userLocationIcon = L.divIcon({
    className: 'custom-map-marker',
    html: `<div style="
        width: 16px; height: 16px;
        background: #3b82f6;
        border: 3px solid #ffffff;
        border-radius: 50%;
        box-shadow: 0 0 0 6px rgba(59,130,246,0.28), 0 2px 6px rgba(0,0,0,0.4);
    "></div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    popupAnchor: [0, -14],
});

const MapController = ({ positions, fitTrigger, flyToPos }) => {
    const map = useMap();
    const hasInitialFitted = useRef(false);

    useEffect(() => {
        if (!hasInitialFitted.current && positions.length > 0) {
            const bounds = L.latLngBounds(positions);
            map.fitBounds(bounds, { padding: [40, 40], maxZoom: 12 });
            hasInitialFitted.current = true;
        }
    }, [positions, map]);

    useEffect(() => {
        if (fitTrigger > 0 && positions.length > 0) {
            const bounds = L.latLngBounds(positions);
            map.fitBounds(bounds, { padding: [40, 40], maxZoom: 12 });
        }
    }, [fitTrigger, positions, map]);

    useEffect(() => {
        if (flyToPos) {
            map.flyTo(flyToPos, 12, { duration: 0.8 });
        }
    }, [flyToPos, map]);

    return null;
};

const AllLocationsMap = ({ projects, theme, onOpenSection }) => {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [allEntries, setAllEntries] = useState([]); // [{ project, section }]

    // Filters
    const [searchQuery, setSearchQuery] = useState('');
    const [tripFilter, setTripFilter] = useState('all');
    const [districtFilter, setDistrictFilter] = useState('all');
    const [statusFilter, setStatusFilter] = useState('all');
    const [showFilters, setShowFilters] = useState(false);

    // Map controls
    const [fitTrigger, setFitTrigger] = useState(0);
    const [userPos, setUserPos] = useState(null);
    const [flyToPos, setFlyToPos] = useState(null);
    const [locating, setLocating] = useState(false);

    const projectIdsKey = useMemo(
        () => (projects || []).map((p) => p.id).sort().join(','),
        [projects]
    );

    useEffect(() => {
        let cancelled = false;

        const loadAllSections = async () => {
            if (!projects || projects.length === 0) {
                setAllEntries([]);
                setLoading(false);
                return;
            }
            setLoading(true);
            setError(null);
            try {
                const results = await Promise.all(
                    projects.map(async (project) => {
                        try {
                            const secs = await getSections(null, project.id);
                            return (secs || []).map((section) => ({ project, section }));
                        } catch (err) {
                            console.warn(`Failed to load sections for ${project.name}:`, err);
                            return [];
                        }
                    })
                );
                if (!cancelled) {
                    setAllEntries(results.flat());
                }
            } catch (err) {
                if (!cancelled) {
                    setError(err?.message || 'Failed to load locations.');
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        };

        loadAllSections();
        return () => {
            cancelled = true;
        };
    }, [projectIdsKey]); // eslint-disable-line react-hooks/exhaustive-deps

    // Deduplicate by normalized Section ID OR exact Start GPS
    const uniqueLocations = useMemo(() => {
        const sortedEntries = [...allEntries].sort(
            (a, b) => new Date(b.project.createdAt || 0) - new Date(a.project.createdAt || 0)
        );

        const locations = [];
        const idToIdx = new Map();
        const coordToIdx = new Map();

        for (const entry of sortedEntries) {
            const { project, section } = entry;
            const coords =
                parseCoords(section.startCoordinates) ||
                parseCoords(section.coordinates) ||
                parseCoords(section.endCoordinates);
            if (!coords) continue;

            const normId = (section.id || section.name || '').trim().toLowerCase();
            const coordKey = `${coords[0].toFixed(6)},${coords[1].toFixed(6)}`;

            let existingIdx = idToIdx.get(normId);
            if (existingIdx === undefined) {
                existingIdx = coordToIdx.get(coordKey);
            }

            if (existingIdx !== undefined) {
                const loc = locations[existingIdx];
                // Avoid duplicate entry for the exact same project
                if (!loc.occurrences.some((o) => o.project.id === project.id)) {
                    loc.occurrences.push({ project, section });
                }
                if (normId && !idToIdx.has(normId)) idToIdx.set(normId, existingIdx);
                if (!coordToIdx.has(coordKey)) coordToIdx.set(coordKey, existingIdx);
            } else {
                const newIdx = locations.length;
                locations.push({
                    key: `${coordKey}_${normId || newIdx}`,
                    id: section.id || section.name || 'Unnamed Section',
                    lat: coords[0],
                    lng: coords[1],
                    highway: section.highway || '',
                    district: section.district || '',
                    city: section.city || '',
                    county: section.county || '',
                    type: section.type || '',
                    startCoordinates: section.startCoordinates || section.coordinates || `${coords[0]}, ${coords[1]}`,
                    endCoordinates: section.endCoordinates || '',
                    occurrences: [{ project, section }],
                });
                if (normId) idToIdx.set(normId, newIdx);
                coordToIdx.set(coordKey, newIdx);
            }
        }

        return locations.map((loc) => ({
            ...loc,
            hasEvaluated: loc.occurrences.some((o) => o.section.status === 'Evaluated'),
        }));
    }, [allEntries]);

    const availableDistricts = useMemo(() => {
        const set = new Set();
        uniqueLocations.forEach((l) => {
            if (l.district) set.add(l.district);
        });
        return Array.from(set).sort();
    }, [uniqueLocations]);

    const stats = useMemo(() => {
        const districts = new Set();
        const counties = new Set();
        let evaluated = 0;
        let multiTrip = 0;

        uniqueLocations.forEach((loc) => {
            if (loc.district) districts.add(loc.district);
            if (loc.county) counties.add(loc.county);
            if (loc.hasEvaluated) evaluated++;
            if (loc.occurrences.length > 1) multiTrip++;
        });

        return {
            total: uniqueLocations.length,
            evaluated,
            pending: uniqueLocations.length - evaluated,
            districts: districts.size,
            counties: counties.size,
            multiTrip,
        };
    }, [uniqueLocations]);

    const filteredLocations = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return uniqueLocations.filter((loc) => {
            if (q) {
                const hay = [
                    loc.id,
                    loc.highway,
                    loc.district,
                    loc.city,
                    loc.county,
                    loc.type,
                    ...loc.occurrences.map((o) => o.project.name),
                ]
                    .filter(Boolean)
                    .join(' ')
                    .toLowerCase();
                if (!hay.includes(q)) return false;
            }
            if (tripFilter !== 'all' && !loc.occurrences.some((o) => o.project.id === tripFilter)) {
                return false;
            }
            if (districtFilter !== 'all' && loc.district !== districtFilter) {
                return false;
            }
            if (statusFilter === 'evaluated' && !loc.hasEvaluated) return false;
            if (statusFilter === 'pending' && loc.hasEvaluated) return false;
            if (statusFilter === 'multi' && loc.occurrences.length < 2) return false;
            return true;
        });
    }, [uniqueLocations, searchQuery, tripFilter, districtFilter, statusFilter]);

    const positions = useMemo(
        () => filteredLocations.map((l) => [l.lat, l.lng]),
        [filteredLocations]
    );

    const hasActiveFilters =
        searchQuery.trim() !== '' ||
        tripFilter !== 'all' ||
        districtFilter !== 'all' ||
        statusFilter !== 'all';

    const handleLocateMe = async () => {
        setLocating(true);
        try {
            const pos = await getAccurateCurrentPosition({ timeout: 6000, desiredAccuracy: 100 });
            if (pos?.coords) {
                const coords = [pos.coords.latitude, pos.coords.longitude];
                setUserPos(coords);
                setFlyToPos(coords);
            }
        } catch (err) {
            console.warn('Locate me failed:', err);
        } finally {
            setLocating(false);
        }
    };

    const resetFilters = () => {
        setSearchQuery('');
        setTripFilter('all');
        setDistrictFilter('all');
        setStatusFilter('all');
    };

    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center p-12 gap-3 text-[hsl(var(--muted-foreground))]">
                <Loader size={28} className="animate-spin text-[hsl(var(--primary))]" />
                <p className="text-sm">Loading visited locations across your trips...</p>
            </div>
        );
    }

    if (error) {
        return (
            <div className="p-6 text-center text-red-500 text-sm">
                {error}
            </div>
        );
    }

    if (uniqueLocations.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center p-12 text-center border-2 border-dashed border-[hsl(var(--border))] rounded-lg bg-[hsl(var(--card)/0.5)]">
                <MapPin size={44} className="text-[hsl(var(--muted-foreground))] mb-3 opacity-60" />
                <h3 className="text-lg font-bold mb-1">No GPS Locations Yet</h3>
                <p className="text-sm text-[hsl(var(--muted-foreground))] max-w-md">
                    Sections with Start GPS coordinates across your trips will appear here.
                </p>
            </div>
        );
    }

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {/* Summary Strip */}
            <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
                    <strong>{stats.total}</strong> Unique Locations
                </span>
                <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-green-500/10 text-green-600 border border-green-500/25">
                    <strong>{stats.evaluated}</strong> Evaluated
                </span>
                <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-600 border border-amber-500/25">
                    <strong>{stats.pending}</strong> Not Evaluated
                </span>
                {stats.multiTrip > 0 && (
                    <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-blue-500/10 text-blue-600 border border-blue-500/25">
                        <strong>{stats.multiTrip}</strong> Multi-Trip
                    </span>
                )}
                {stats.districts > 0 && (
                    <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
                        <strong>{stats.districts}</strong> {stats.districts === 1 ? 'District' : 'Districts'}
                    </span>
                )}
                {stats.counties > 0 && (
                    <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
                        <strong>{stats.counties}</strong> {stats.counties === 1 ? 'County' : 'Counties'}
                    </span>
                )}
            </div>

            {/* Search + Filter Controls */}
            <div className="flex flex-wrap items-center gap-2">
                <div style={{ position: 'relative', flex: '1 1 220px', minWidth: '180px' }}>
                    <Search
                        size={15}
                        style={{
                            position: 'absolute',
                            left: '10px',
                            top: '50%',
                            transform: 'translateY(-50%)',
                            color: 'hsl(var(--muted-foreground))',
                            pointerEvents: 'none',
                        }}
                    />
                    <input
                        type="text"
                        className="input"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search section ID, highway, city, county..."
                        style={{ paddingLeft: '32px', paddingRight: searchQuery ? '30px' : '10px', height: '36px', fontSize: '0.85rem' }}
                    />
                    {searchQuery && (
                        <button
                            type="button"
                            onClick={() => setSearchQuery('')}
                            style={{
                                position: 'absolute',
                                right: '8px',
                                top: '50%',
                                transform: 'translateY(-50%)',
                                background: 'none',
                                border: 'none',
                                cursor: 'pointer',
                                color: 'hsl(var(--muted-foreground))',
                            }}
                        >
                            <X size={14} />
                        </button>
                    )}
                </div>

                <button
                    type="button"
                    className={`filter-toggle-btn ${showFilters ? 'open' : ''} ${hasActiveFilters ? 'has-active' : ''}`}
                    onClick={() => setShowFilters((prev) => !prev)}
                    style={{ height: '36px' }}
                >
                    <Filter size={14} />
                    <span>Filters</span>
                </button>

                <button
                    type="button"
                    className="btn btn-outline"
                    onClick={handleLocateMe}
                    disabled={locating}
                    style={{ height: '36px', padding: '0 10px', fontSize: '0.8rem' }}
                    title="Center on my current GPS location"
                >
                    <Navigation size={14} className={locating ? 'animate-pulse' : ''} />
                    <span>{locating ? 'Locating...' : 'My Location'}</span>
                </button>

                <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => setFitTrigger((c) => c + 1)}
                    disabled={positions.length === 0}
                    style={{ height: '36px', padding: '0 10px', fontSize: '0.8rem' }}
                    title="Fit all visible markers"
                >
                    <Maximize2 size={14} />
                    <span>Fit All</span>
                </button>
            </div>

            {showFilters && (
                <div
                    className="flex flex-wrap items-center gap-2 p-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))]"
                >
                    <select
                        className="input"
                        value={tripFilter}
                        onChange={(e) => setTripFilter(e.target.value)}
                        style={{ flex: '1 1 180px', height: '34px', fontSize: '0.82rem' }}
                    >
                        <option value="all">All Trips ({projects.length})</option>
                        {projects.map((p) => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                    </select>

                    {availableDistricts.length > 0 && (
                        <select
                            className="input"
                            value={districtFilter}
                            onChange={(e) => setDistrictFilter(e.target.value)}
                            style={{ flex: '1 1 150px', height: '34px', fontSize: '0.82rem' }}
                        >
                            <option value="all">All Districts</option>
                            {availableDistricts.map((d) => (
                                <option key={d} value={d}>{d}</option>
                            ))}
                        </select>
                    )}

                    <select
                        className="input"
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        style={{ flex: '1 1 150px', height: '34px', fontSize: '0.82rem' }}
                    >
                        <option value="all">All Statuses</option>
                        <option value="evaluated">Evaluated</option>
                        <option value="pending">Not Evaluated</option>
                        <option value="multi">Visited in 2+ Trips</option>
                    </select>

                    {hasActiveFilters && (
                        <button
                            type="button"
                            onClick={resetFilters}
                            className="btn btn-ghost"
                            style={{ height: '34px', padding: '0 10px', fontSize: '0.8rem' }}
                        >
                            <X size={14} /> Clear
                        </button>
                    )}
                </div>
            )}

            {/* Map Container */}
            <div
                style={{
                    height: '68vh',
                    minHeight: '420px',
                    width: '100%',
                    borderRadius: '12px',
                    overflow: 'hidden',
                    border: '1px solid hsl(var(--border))',
                    position: 'relative',
                }}
            >
                <MapContainer
                    center={positions[0] || DEFAULT_CENTER}
                    zoom={6}
                    style={{ height: '100%', width: '100%' }}
                >
                    <TileLayer
                        url={theme === 'dark' ? DARK_TILES : LIGHT_TILES}
                        attribution="&copy; OpenStreetMap &copy; CARTO"
                    />
                    <MapController positions={positions} fitTrigger={fitTrigger} flyToPos={flyToPos} />

                    {userPos && (
                        <Marker position={userPos} icon={userLocationIcon}>
                            <Popup>
                                <div style={{ fontSize: '0.82rem', fontWeight: 600 }}>Your Current Location</div>
                            </Popup>
                        </Marker>
                    )}

                    {filteredLocations.map((loc) => (
                        <Marker
                            key={loc.key}
                            position={[loc.lat, loc.lng]}
                            icon={createLocationIcon(loc.hasEvaluated, loc.occurrences.length)}
                        >
                            <Popup maxWidth={300} minWidth={230}>
                                <div style={{ fontSize: '0.84rem', lineHeight: 1.45, color: '#0f172a' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '6px' }}>
                                        <strong style={{ fontSize: '0.95rem' }}>{loc.id}</strong>
                                        <span
                                            style={{
                                                fontSize: '0.7rem',
                                                fontWeight: 600,
                                                padding: '2px 7px',
                                                borderRadius: '9999px',
                                                background: loc.hasEvaluated ? '#dcfce7' : '#fef3c7',
                                                color: loc.hasEvaluated ? '#166534' : '#92400e',
                                                whiteSpace: 'nowrap',
                                            }}
                                        >
                                            {loc.hasEvaluated ? 'Evaluated' : 'Not Evaluated'}
                                        </span>
                                    </div>

                                    <div style={{ fontSize: '0.78rem', color: '#475569', display: 'flex', flexDirection: 'column', gap: '2px', marginBottom: '8px' }}>
                                        {loc.highway && <div><strong>Highway:</strong> {loc.highway}</div>}
                                        {loc.type && <div><strong>Type:</strong> {loc.type}</div>}
                                        {(loc.city || loc.county) && (
                                            <div><strong>Location:</strong> {[loc.city, loc.county].filter(Boolean).join(', ')}</div>
                                        )}
                                        {loc.district && <div><strong>District:</strong> {loc.district}</div>}
                                        <div><strong>Start GPS:</strong> {loc.lat.toFixed(6)}, {loc.lng.toFixed(6)}</div>
                                        {loc.endCoordinates && <div><strong>End GPS:</strong> {loc.endCoordinates}</div>}
                                    </div>

                                    <div style={{ display: 'flex', gap: '6px', marginBottom: loc.occurrences.length > 1 ? '8px' : '0' }}>
                                        <a
                                            href={`https://www.google.com/maps/search/?api=1&query=${loc.lat},${loc.lng}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            style={{
                                                flex: 1,
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                gap: '4px',
                                                padding: '6px 8px',
                                                borderRadius: '6px',
                                                border: '1px solid #cbd5e1',
                                                background: '#f8fafc',
                                                color: '#0f172a',
                                                fontSize: '0.76rem',
                                                fontWeight: 600,
                                                textDecoration: 'none',
                                            }}
                                        >
                                            <ExternalLink size={12} /> Google Maps
                                        </a>

                                        {loc.occurrences.length === 1 && (
                                            <button
                                                type="button"
                                                onClick={() => onOpenSection(loc.occurrences[0].project, loc.occurrences[0].section)}
                                                style={{
                                                    flex: 1,
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                    gap: '4px',
                                                    padding: '6px 8px',
                                                    borderRadius: '6px',
                                                    border: 'none',
                                                    background: '#2563eb',
                                                    color: '#ffffff',
                                                    fontSize: '0.76rem',
                                                    fontWeight: 600,
                                                    cursor: 'pointer',
                                                }}
                                            >
                                                Go to Details <ChevronRight size={13} />
                                            </button>
                                        )}
                                    </div>

                                    {loc.occurrences.length === 1 ? (
                                        <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '5px' }}>
                                            Trip: {loc.occurrences[0].project.name}
                                        </div>
                                    ) : (
                                        <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '6px' }}>
                                            <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#334155', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                                <Layers size={12} /> Go to Details ({loc.occurrences.length} trips):
                                            </div>
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '140px', overflowY: 'auto' }}>
                                                {loc.occurrences.map(({ project, section }) => {
                                                    const isEval = section.status === 'Evaluated';
                                                    return (
                                                        <button
                                                            key={project.id}
                                                            type="button"
                                                            onClick={() => onOpenSection(project, section)}
                                                            style={{
                                                                display: 'flex',
                                                                alignItems: 'center',
                                                                justifyContent: 'space-between',
                                                                gap: '6px',
                                                                width: '100%',
                                                                padding: '5px 8px',
                                                                borderRadius: '6px',
                                                                border: '1px solid #e2e8f0',
                                                                background: '#ffffff',
                                                                color: '#0f172a',
                                                                fontSize: '0.75rem',
                                                                textAlign: 'left',
                                                                cursor: 'pointer',
                                                            }}
                                                        >
                                                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 500 }}>
                                                                {project.name}
                                                            </span>
                                                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', flexShrink: 0, color: isEval ? '#16a34a' : '#d97706' }}>
                                                                {isEval ? <CheckCircle size={12} /> : <Clock size={12} />}
                                                                <ChevronRight size={12} />
                                                            </span>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </Popup>
                        </Marker>
                    ))}
                </MapContainer>
            </div>
        </div>
    );
};

export default AllLocationsMap;
