import { useState, useEffect, useMemo } from 'react';
import { X, Save } from 'lucide-react';

const fieldStyle = (disabled) => ({
    padding: '0.5rem 0.75rem',
    fontSize: '0.875rem',
    border: '1px solid hsl(var(--border))',
    borderRadius: 'var(--radius)',
    background: disabled ? 'hsl(var(--muted)/0.3)' : 'hsl(var(--background))',
    color: 'hsl(var(--foreground))',
    opacity: disabled ? 0.6 : 1,
});

const labelStyle = {
    fontSize: '0.75rem',
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    color: 'hsl(var(--muted-foreground))',
};

const EditSectionModal = ({ section, existingTypes = [], onSave, onClose }) => {
    const [form, setForm] = useState({});
    const [isNewType, setIsNewType] = useState(false);

    const uniqueTypes = useMemo(() => {
        const types = new Set(existingTypes.map(t => t?.trim()).filter(Boolean));
        if (section?.type?.trim()) {
            types.add(section.type.trim());
        }
        return [...types].sort();
    }, [existingTypes, section]);

    useEffect(() => {
        if (section) {
            setForm({ ...section });
            const hasAnyTypes = existingTypes.some(t => t && t.trim() !== '') || Boolean(section.type?.trim());
            setIsNewType(!hasAnyTypes);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [section]);

    if (!section) return null;

    const handleChange = (key, value) => {
        setForm(prev => ({ ...prev, [key]: value }));
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        onSave({
            ...form,
            type: typeof form.type === 'string' ? form.type.trim() : form.type,
        });
    };

    // Define the editable fields
    const fields = [
        { key: 'id', label: 'Section ID', required: true, placeholder: 'Enter Section ID' },
        { key: 'test_sequence', label: 'Test Sequence', type: 'number', placeholder: 'Leave blank to exclude from Trip Map' },
        { key: 'highway', label: 'Highway' },
        { key: 'type', label: 'Type' },
        { key: 'city', label: 'City' },
        { key: 'county', label: 'County' },
        { key: 'district', label: 'District' },
        { key: 'coordinates', label: 'Start Coordinates', placeholder: 'e.g. 29.7604,-95.3698' },
        { key: 'endCoordinates', label: 'End Coordinates', placeholder: 'e.g. 29.8000,-95.3500 (optional)' },
    ];

    return (
        <div style={{
            position: 'fixed', inset: 0, zIndex: 9999,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: '1rem',
        }} onClick={onClose}>
            <div
                style={{
                    background: 'hsl(var(--card))',
                    border: '1px solid hsl(var(--border))',
                    borderRadius: 'var(--radius)',
                    width: '100%',
                    maxWidth: '500px',
                    maxHeight: '85vh',
                    overflowY: 'auto',
                    padding: '1.5rem',
                }}
                onClick={(e) => e.stopPropagation()}
            >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                    <h2 id="edit-section-title" style={{ fontSize: '1.25rem', fontWeight: 700 }}>Edit Section</h2>
                    <button type="button" onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'hsl(var(--muted-foreground))' }}>
                        <X size={20} />
                    </button>
                </div>

                <form aria-labelledby="edit-section-title" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    {fields.map(f => {
                        const inputId = `edit-section-${f.key}`;

                        if (f.key === 'type') {
                            return (
                                <fieldset key={f.key} style={{ border: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                    <legend style={{ ...labelStyle, padding: 0, marginBottom: '2px' }}>
                                        {f.label}
                                    </legend>

                                    <div style={{ display: 'flex', gap: '12px', marginBottom: '2px' }}>
                                        {uniqueTypes.length > 0 && (
                                            <label htmlFor="edit-section-type-mode-existing" style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.875rem', cursor: 'pointer' }}>
                                                <input
                                                    id="edit-section-type-mode-existing"
                                                    type="radio"
                                                    name="edit_section_type_mode"
                                                    checked={!isNewType}
                                                    onChange={() => {
                                                        setIsNewType(false);
                                                        const fallbackType = section?.type && uniqueTypes.includes(section.type)
                                                            ? section.type
                                                            : (uniqueTypes[0] || '');
                                                        handleChange('type', fallbackType);
                                                    }}
                                                />
                                                Existing Type
                                            </label>
                                        )}
                                        <label htmlFor="edit-section-type-mode-new" style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.875rem', cursor: 'pointer' }}>
                                            <input
                                                id="edit-section-type-mode-new"
                                                type="radio"
                                                name="edit_section_type_mode"
                                                checked={isNewType || uniqueTypes.length === 0}
                                                onChange={() => {
                                                    setIsNewType(true);
                                                    handleChange('type', '');
                                                }}
                                            />
                                            New Type
                                        </label>
                                    </div>

                                    {!isNewType && uniqueTypes.length > 0 ? (
                                        <select
                                            id={inputId}
                                            name={f.key}
                                            className="input"
                                            value={form.type || ''}
                                            onChange={(e) => handleChange('type', e.target.value)}
                                            style={fieldStyle(false)}
                                        >
                                            <option value="">-- Select a Type --</option>
                                            {uniqueTypes.map(t => (
                                                <option key={t} value={t}>{t}</option>
                                            ))}
                                        </select>
                                    ) : (
                                        <input
                                            id={inputId}
                                            name={f.key}
                                            type="text"
                                            className="input"
                                            value={form.type || ''}
                                            onChange={(e) => handleChange('type', e.target.value)}
                                            placeholder="Enter new type name..."
                                            style={fieldStyle(false)}
                                            autoFocus={isNewType && uniqueTypes.length > 0}
                                        />
                                    )}
                                </fieldset>
                            );
                        }

                        return (
                            <div key={f.key} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                <label htmlFor={inputId} style={labelStyle}>
                                    {f.label}
                                </label>
                                <input
                                    id={inputId}
                                    name={f.key}
                                    type={f.type || 'text'}
                                    className="input"
                                    value={form[f.key] || ''}
                                    onChange={(e) => handleChange(f.key, e.target.value)}
                                    disabled={f.disabled}
                                    required={f.required}
                                    placeholder={f.placeholder || ''}
                                    style={fieldStyle(f.disabled)}
                                />
                            </div>
                        );
                    })}

                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem', justifyContent: 'flex-end' }}>
                        <button type="button" onClick={onClose} className="btn btn-outline" style={{ padding: '0.5rem 1rem' }}>
                            Cancel
                        </button>
                        <button type="submit" className="btn btn-primary" style={{ padding: '0.5rem 1rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <Save size={16} /> Save Changes
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default EditSectionModal;
