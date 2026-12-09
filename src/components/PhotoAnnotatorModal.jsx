import { useEffect, useRef, useState } from 'react';
import { X, Undo2, Trash2, Check, PenTool } from 'lucide-react';

const COLORS = [
    { label: 'Red', value: '#ef4444' },
    { label: 'Yellow', value: '#facc15' },
    { label: 'Cyan', value: '#06b6d4' },
    { label: 'White', value: '#ffffff' },
];

const PhotoAnnotatorModal = ({ imageSrc, onSave, onClose }) => {
    const canvasRef = useRef(null);
    const imgRef = useRef(null);
    const [color, setColor] = useState('#ef4444');
    const [lineWidth, setLineWidth] = useState(5);
    const [strokes, setStrokes] = useState([]);
    const [isDrawing, setIsDrawing] = useState(false);
    const currentStrokeRef = useRef(null);
    const [ready, setReady] = useState(false);

    useEffect(() => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
            imgRef.current = img;
            const canvas = canvasRef.current;
            if (!canvas) return;
            canvas.width = img.naturalWidth || img.width;
            canvas.height = img.naturalHeight || img.height;
            setReady(true);
        };
        img.src = imageSrc;
    }, [imageSrc]);

    useEffect(() => {
        if (!ready || !canvasRef.current || !imgRef.current) return;
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(imgRef.current, 0, 0, canvas.width, canvas.height);

        const drawStroke = (s) => {
            if (!s || s.points.length === 0) return;
            ctx.save();
            ctx.strokeStyle = s.color;
            ctx.lineWidth = s.width;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            ctx.moveTo(s.points[0].x, s.points[0].y);
            for (let i = 1; i < s.points.length; i++) {
                ctx.lineTo(s.points[i].x, s.points[i].y);
            }
            if (s.points.length === 1) {
                ctx.lineTo(s.points[0].x + 0.1, s.points[0].y + 0.1);
            }
            ctx.stroke();
            ctx.restore();
        };

        strokes.forEach(drawStroke);
        if (currentStrokeRef.current) drawStroke(currentStrokeRef.current);
    }, [ready, strokes, isDrawing]);

    const getCanvasPoint = (e) => {
        const canvas = canvasRef.current;
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        return {
            x: (e.clientX - rect.left) * scaleX,
            y: (e.clientY - rect.top) * scaleY,
        };
    };

    const handlePointerDown = (e) => {
        if (!ready) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const pt = getCanvasPoint(e);
        const scaleFactor = Math.max(1, Math.round((canvasRef.current.width || 800) / 600));
        currentStrokeRef.current = {
            color,
            width: lineWidth * scaleFactor,
            points: [pt],
        };
        setIsDrawing(true);
    };

    const handlePointerMove = (e) => {
        if (!isDrawing || !currentStrokeRef.current) return;
        const pt = getCanvasPoint(e);
        currentStrokeRef.current.points.push(pt);
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        const pts = currentStrokeRef.current.points;
        const prev = pts[pts.length - 2];
        ctx.save();
        ctx.strokeStyle = currentStrokeRef.current.color;
        ctx.lineWidth = currentStrokeRef.current.width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(pt.x, pt.y);
        ctx.stroke();
        ctx.restore();
    };

    const handlePointerUp = () => {
        if (!isDrawing) return;
        setIsDrawing(false);
        if (currentStrokeRef.current) {
            const finished = currentStrokeRef.current;
            currentStrokeRef.current = null;
            setStrokes(prev => [...prev, finished]);
        }
    };

    const handleSave = () => {
        if (!canvasRef.current) return;
        canvasRef.current.toBlob((blob) => {
            if (blob) onSave(blob);
        }, 'image/jpeg', 0.92);
    };

    return (
        <div className="modal-overlay" style={{ zIndex: 10000 }} onClick={onClose}>
            <div className="modal-content" style={{ maxWidth: '820px', maxHeight: '92vh' }} onClick={(e) => e.stopPropagation()}>
                <div className="modal-header">
                    <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <PenTool size={18} /> Annotate Photo
                    </h2>
                    <button type="button" className="btn-icon" onClick={onClose} aria-label="Close"><X size={20} /></button>
                </div>

                <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', alignItems: 'center' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span className="text-xs font-semibold text-muted">Color:</span>
                            {COLORS.map(c => (
                                <button
                                    key={c.value}
                                    type="button"
                                    onClick={() => setColor(c.value)}
                                    title={c.label}
                                    aria-label={c.label}
                                    style={{
                                        width: '24px',
                                        height: '24px',
                                        borderRadius: '999px',
                                        background: c.value,
                                        border: color === c.value ? '2px solid hsl(var(--primary))' : '1px solid hsl(var(--border))',
                                        boxShadow: color === c.value ? '0 0 0 2px hsl(var(--background)) inset' : 'none',
                                        cursor: 'pointer',
                                    }}
                                />
                            ))}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <label htmlFor="annotator-size" className="text-xs font-semibold text-muted">Size:</label>
                            <input
                                id="annotator-size"
                                type="range"
                                min="2"
                                max="12"
                                value={lineWidth}
                                onChange={(e) => setLineWidth(Number(e.target.value))}
                            />
                        </div>

                        <div style={{ display: 'flex', gap: '6px' }}>
                            <button
                                type="button"
                                className="btn btn-outline"
                                style={{ padding: '4px 10px', fontSize: '0.75rem' }}
                                onClick={() => setStrokes(prev => prev.slice(0, -1))}
                                disabled={strokes.length === 0}
                            >
                                <Undo2 size={14} /> Undo
                            </button>
                            <button
                                type="button"
                                className="btn btn-outline"
                                style={{ padding: '4px 10px', fontSize: '0.75rem' }}
                                onClick={() => setStrokes([])}
                                disabled={strokes.length === 0}
                            >
                                <Trash2 size={14} /> Clear
                            </button>
                        </div>
                    </div>

                    <div style={{ width: '100%', maxHeight: '60vh', overflow: 'auto', display: 'flex', justifyContent: 'center', background: '#111', borderRadius: 'var(--radius)', padding: '6px' }}>
                        <canvas
                            ref={canvasRef}
                            onPointerDown={handlePointerDown}
                            onPointerMove={handlePointerMove}
                            onPointerUp={handlePointerUp}
                            onPointerCancel={handlePointerUp}
                            style={{
                                maxWidth: '100%',
                                maxHeight: '58vh',
                                objectFit: 'contain',
                                touchAction: 'none',
                                cursor: 'crosshair',
                            }}
                        />
                    </div>
                </div>

                <div className="modal-footer">
                    <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
                    <button type="button" className="btn btn-primary" onClick={handleSave} disabled={!ready}>
                        <Check size={16} /> Save Annotation
                    </button>
                </div>
            </div>
        </div>
    );
};

export default PhotoAnnotatorModal;
