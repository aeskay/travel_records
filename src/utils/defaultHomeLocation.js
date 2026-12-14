const DEFAULT_HOME_LOCATION_KEY = 'default-home-location';

export const DEFAULT_HOME_COORDS = [33.58703457593024, -101.87436165377096];

export const DEFAULT_HOME_LOCATION = {
    name: 'Texas Tech',
    coordinates: '33.58703457593024, -101.87436165377096',
};

/**
 * Parses a "lat, lng" string into [lat, lng] if valid, else returns null.
 * @param {string} coordString
 * @returns {[number, number]|null}
 */
export const parseHomeCoords = (coordString) => {
    if (!coordString || typeof coordString !== 'string') return null;
    const parts = coordString.split(',').map((s) => parseFloat(s.trim()));
    if (parts.length === 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
        if (Math.abs(parts[0]) <= 90 && Math.abs(parts[1]) <= 180) {
            return [parts[0], parts[1]];
        }
    }
    return null;
};

/**
 * Reads the per-user/device default home location for new trips.
 * Falls back to Texas Tech when unset or invalid.
 * @returns {{ name: string, coordinates: string }}
 */
export const getDefaultHomeLocation = () => {
    try {
        const raw = localStorage.getItem(DEFAULT_HOME_LOCATION_KEY);
        if (!raw) return { ...DEFAULT_HOME_LOCATION };
        const parsed = JSON.parse(raw);
        if (parsed && parseHomeCoords(parsed.coordinates)) {
            return {
                name: (parsed.name || '').trim() || DEFAULT_HOME_LOCATION.name,
                coordinates: parsed.coordinates.trim(),
            };
        }
    } catch {
        // Ignore storage / parse errors
    }
    return { ...DEFAULT_HOME_LOCATION };
};

/**
 * Persists a custom default home location after validating its coordinates.
 * @param {{ name: string, coordinates: string }} loc
 * @returns {{ name: string, coordinates: string }}
 */
export const setDefaultHomeLocation = ({ name, coordinates }) => {
    const parsed = parseHomeCoords(coordinates);
    if (!parsed) {
        throw new Error('Invalid coordinates format. Use: lat, lng');
    }
    const normalized = {
        name: (name || '').trim() || 'Home',
        coordinates: `${parsed[0]}, ${parsed[1]}`,
    };
    try {
        localStorage.setItem(DEFAULT_HOME_LOCATION_KEY, JSON.stringify(normalized));
    } catch {
        // Ignore storage quota errors
    }
    return normalized;
};

/**
 * Resets the default home location back to Texas Tech.
 * @returns {{ name: string, coordinates: string }}
 */
export const resetDefaultHomeLocation = () => {
    try {
        localStorage.removeItem(DEFAULT_HOME_LOCATION_KEY);
    } catch {
        // Ignore storage errors
    }
    return { ...DEFAULT_HOME_LOCATION };
};

/**
 * Checks whether the current default home differs from Texas Tech.
 * @param {{ name: string, coordinates: string }} loc
 * @returns {boolean}
 */
export const isCustomDefaultHome = (loc) => {
    if (!loc) return false;
    return (
        loc.name !== DEFAULT_HOME_LOCATION.name ||
        loc.coordinates !== DEFAULT_HOME_LOCATION.coordinates
    );
};
