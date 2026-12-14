import { useState, useEffect, useRef } from 'react';
import { Home, Navigation, Search, RotateCcw, Edit2, Check, X, Loader } from 'lucide-react';
import {
    DEFAULT_HOME_LOCATION,
    getDefaultHomeLocation,
    setDefaultHomeLocation,
    resetDefaultHomeLocation,
    isCustomDefaultHome,
    parseHomeCoords,
} from '../utils/defaultHomeLocation';
import { getAccurateCurrentPosition } from '../utils/geoUtils';
import { useNotification } from '../context/NotificationContext';

const DefaultHomeSettingCard = () => {
    const { showToast } = useNotification();
    const [savedHome, setSavedHome] = useState(() => getDefaultHomeLocation());
    const [isEditing, setIsEditing] = useState(false);

    const [nameInput, setNameInput] = useState(savedHome.name);
    const [coordsInput, setCoordsInput] = useState(savedHome.coordinates);
    const [error, setError] = useState('');

    // Address Search State
    const [searchQuery, setSearchQuery] = useState('');
    const [suggestions, setSuggestions] = useState([]);
    const [isSearching, setIsSearching] = useState(false);
    const [isLocating, setIsLocating] = useState(false);
    const searchTimeoutRef = useRef(null);

    useEffect(() => {
        return () => {
            if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
        };
    }, []);

    const openEditor = () => {
        setNameInput(savedHome.name);
        setCoordsInput(savedHome.coordinates);
        setSearchQuery('');
        setSuggestions([]);
        setError('');
        setIsEditing(true);
    };

    const handleCancel = () => {
        setIsEditing(false);
        setSearchQuery('');
        setSuggestions([]);
        setError('');
    };

    const handleSearchChange = (value) => {
        setSearchQuery(value);
        if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
        if (!value || value.trim().length < 3) {
            setSuggestions([]);
            setIsSearching(false);
            return;
        }

        setIsSearching(true);
        searchTimeoutRef.current = setTimeout(async () => {
            try {
                const res = await fetch(
                    `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(value.trim())}&limit=5`
                );
                const data = await res.json();
                setSuggestions(Array.isArray(data) ? data : []);
            } catch {
                setSuggestions([]);
            } finally {
                setIsSearching(false);
            }
        }, 350);
    };

    const handleSelectSuggestion = (item) => {
        const lat = parseFloat(item.lat);
        const lon = parseFloat(item.lon);
        if (!Number.isNaN(lat) && !Number.isNaN(lon)) {
            const shortLabel = (item.display_name || '').split(',')[0].trim() || item.display_name;
            setNameInput(shortLabel);
            setCoordsInput(`${lat.toFixed(6)}, ${lon.toFixed(6)}`);
            setSearchQuery(item.display_name || shortLabel);
            setSuggestions([]);
            setError('');
        }
    };

    const handleUseMyLocation = async () => {
        setIsLocating(true);
        setError('');
        try {
            const pos = await getAccurateCurrentPosition({ timeout: 6000, desiredAccuracy: 50 });
            const coords = `${pos.coords.latitude.toFixed(7)}, ${pos.coords.longitude.toFixed(7)}`;
            setCoordsInput(coords);
            if (nameInput.trim() === DEFAULT_HOME_LOCATION.name) {
                setNameInput('My Home');
            }
        } catch (err) {
            setError(err?.message || 'Could not acquire GPS location.');
        } finally {
            setIsLocating(false);
        }
    };

    const handleSave = (e) => {
        e.preventDefault();
        setError('');
        if (!parseHomeCoords(coordsInput)) {
            setError('Invalid coordinates format. Use: lat, lng (e.g. 33.587035, -101.874362)');
            return;
        }
        try {
            const updated = setDefaultHomeLocation({
                name: nameInput,
                coordinates: coordsInput,
            });
            setSavedHome(updated);
            setIsEditing(false);
            setSuggestions([]);
            showToast?.(`Default home set to "${updated.name}"`);
        } catch (err) {
            setError(err?.message || 'Failed to save default home.');
        }
    };

    const handleReset = () => {
        const def = resetDefaultHomeLocation();
        setSavedHome(def);
        setNameInput(def.name);
        setCoordsInput(def.coordinates);
        setSearchQuery('');
        setSuggestions([]);
        setError('');
        setIsEditing(false);
        showToast?.('Default home reset to Texas Tech');
    };

    const customSet = isCustomDefaultHome(savedHome);

    return (
        <div className="card">
            <div className="flex justify-between items-center gap-3 flex-wrap">
                <div style={{ flex: 1, minWidth: 0 }}>
                    <h3 className="text-lg font-medium flex items-center gap-2" style={{ margin: 0 }}>
                        <Home size={20} className="text-primary" />
                        <span>Default Home (New Trips)</span>
                    </h3>
                    {!isEditing && (
                        <p className="text-sm text-muted" style={{ margin: '4px 0 0' }}>
                            <strong style={{ color: 'hsl(var(--foreground))' }}>{savedHome.name}</strong>
                            {' · '}
                            <span style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>{savedHome.coordinates}</span>
                        </p>
                    )}
                </div>

                {!isEditing && (
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            className="btn btn-outline"
                            onClick={openEditor}
                            style={{ padding: '6px 12px', fontSize: '0.82rem' }}
                        >
                            <Edit2 size={14} /> Change
                        </button>
                        {customSet && (
                            <button
                                type="button"
                                className="btn btn-outline"
                                onClick={handleReset}
                                title="Reset to Texas Tech"
                                style={{ padding: '6px 8px', fontSize: '0.82rem' }}
                            >
                                <RotateCcw size={14} />
                            </button>
                        )}
                    </div>
                )}
            </div>

            {isEditing && (
                <form
                    onSubmit={handleSave}
                    style={{
                        marginTop: '14px',
                        paddingTop: '14px',
                        borderTop: '1px solid hsl(var(--border))',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '12px',
                    }}
                >
                    {/* Address / Place Search */}
                    <div style={{ position: 'relative' }}>
                        <label className="block text-xs font-semibold text-muted uppercase mb-1">Search Address or Place</label>
                        <div style={{ position: 'relative' }}>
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
                                onChange={(e) => handleSearchChange(e.target.value)}
                                placeholder="Search address, city, campus, office..."
                                style={{ paddingLeft: '32px', paddingRight: '30px' }}
                            />
                            {isSearching && (
                                <Loader
                                    size={14}
                                    className="animate-spin"
                                    style={{
                                        position: 'absolute',
                                        right: '10px',
                                        top: '50%',
                                        transform: 'translateY(-50%)',
                                        color: 'hsl(var(--muted-foreground))',
                                    }}
                                />
                            )}
                        </div>
                        {suggestions.length > 0 && (
                            <div
                                style={{
                                    position: 'absolute',
                                    left: 0,
                                    right: 0,
                                    top: '100%',
                                    zIndex: 50,
                                    marginTop: '4px',
                                    borderRadius: '8px',
                                    border: '1px solid hsl(var(--border))',
                                    backgroundColor: 'hsl(var(--card))',
                                    boxShadow: '0 8px 24px rgba(0,0,0,0.2)',
                                    maxHeight: '200px',
                                    overflowY: 'auto',
                                }}
                            >
                                {suggestions.map((item) => (
                                    <button
                                        key={item.place_id}
                                        type="button"
                                        onClick={() => handleSelectSuggestion(item)}
                                        style={{
                                            width: '100%',
                                            textAlign: 'left',
                                            padding: '8px 12px',
                                            fontSize: '0.82rem',
                                            background: 'transparent',
                                            border: 'none',
                                            borderBottom: '1px solid hsl(var(--border) / 0.5)',
                                            color: 'hsl(var(--foreground))',
                                            cursor: 'pointer',
                                        }}
                                    >
                                        {item.display_name}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Label Name */}
                    <div>
                        <label className="block text-xs font-semibold text-muted uppercase mb-1">Label Name</label>
                        <input
                            type="text"
                            className="input"
                            value={nameInput}
                            onChange={(e) => setNameInput(e.target.value)}
                            placeholder="e.g. Texas Tech"
                            required
                        />
                    </div>

                    {/* Coordinates + GPS */}
                    <div>
                        <label className="block text-xs font-semibold text-muted uppercase mb-1">Coordinates (Lat, Lng)</label>
                        <div className="flex gap-2">
                            <input
                                type="text"
                                className="input flex-1"
                                value={coordsInput}
                                onChange={(e) => setCoordsInput(e.target.value)}
                                placeholder="e.g. 33.587035, -101.874362"
                                required
                            />
                            <button
                                type="button"
                                className="btn btn-outline"
                                onClick={handleUseMyLocation}
                                disabled={isLocating}
                                title="Use Current GPS Location"
                            >
                                {isLocating ? <Loader size={16} className="animate-spin" /> : <Navigation size={16} />}
                            </button>
                        </div>
                    </div>

                    {error && (
                        <p style={{ margin: 0, fontSize: '0.78rem', color: '#ef4444' }}>{error}</p>
                    )}

                    <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                        <button
                            type="button"
                            className="btn btn-ghost"
                            onClick={handleReset}
                            style={{ fontSize: '0.82rem', padding: '6px 10px' }}
                        >
                            <RotateCcw size={14} /> Reset to Texas Tech
                        </button>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                className="btn btn-ghost"
                                onClick={handleCancel}
                                style={{ fontSize: '0.82rem' }}
                            >
                                <X size={14} /> Cancel
                            </button>
                            <button
                                type="submit"
                                className="btn btn-primary"
                                style={{ fontSize: '0.82rem' }}
                            >
                                <Check size={14} /> Save Default
                            </button>
                        </div>
                    </div>
                </form>
            )}
        </div>
    );
};

export default DefaultHomeSettingCard;
