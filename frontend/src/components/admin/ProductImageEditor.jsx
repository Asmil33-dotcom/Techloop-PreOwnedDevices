import { useEffect, useRef, useState } from 'react';

const MAX_OUTPUT_DIMENSION = 3000;

function ProductImageEditor({
    file,
    previewUrl,
    onSave,
    onCancel,
    title = 'Edit photo',
    subtitle = 'Crop, rotate, and resize before uploading.',
    initialPreset = '',
    circularCrop = false
}) {
    const canvasRef = useRef(null);
    const imageRef = useRef(null);
    const cancelButtonRef = useRef(null);
    const [imageSize, setImageSize] = useState(null);
    const [outputSize, setOutputSize] = useState({ width: 1200, height: 1200 });
    const [selectedPreset, setSelectedPreset] = useState(initialPreset);
    const [rotation, setRotation] = useState(0);
    const [zoom, setZoom] = useState(1);
    const [horizontalPosition, setHorizontalPosition] = useState(50);
    const [verticalPosition, setVerticalPosition] = useState(50);
    const [quality, setQuality] = useState(0.9);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        let isCurrentImage = true;
        const image = new Image();

        image.onload = () => {
            if (!isCurrentImage) return;

            imageRef.current = image;
            setImageSize({ width: image.naturalWidth, height: image.naturalHeight });

            if (initialPreset === 'square') {
                const side = Math.min(image.naturalWidth, image.naturalHeight, 1200);
                setOutputSize({ width: side, height: side });
            } else {
                const scale = Math.min(
                    1,
                    2400 / Math.max(image.naturalWidth, image.naturalHeight)
                );
                setOutputSize({
                    width: Math.max(1, Math.round(image.naturalWidth * scale)),
                    height: Math.max(1, Math.round(image.naturalHeight * scale))
                });
            }
        };
        image.onerror = () => {
            if (isCurrentImage) setError('This image could not be opened for editing.');
        };
        image.src = previewUrl;
        cancelButtonRef.current?.focus();

        return () => {
            isCurrentImage = false;
            image.onload = null;
            image.onerror = null;
        };
    }, [previewUrl]);

    useEffect(() => {
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        function handleKeyDown(event) {
            if (event.key === 'Escape' && !isSaving) onCancel();
        }

        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.body.style.overflow = previousOverflow;
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isSaving, onCancel]);

    useEffect(() => {
        const image = imageRef.current;
        const canvas = canvasRef.current;
        const width = Number(outputSize.width);
        const height = Number(outputSize.height);

        if (!image || !canvas || !width || !height) return;

        const rotatedWidth = rotation % 180 === 0
            ? image.naturalWidth
            : image.naturalHeight;
        const rotatedHeight = rotation % 180 === 0
            ? image.naturalHeight
            : image.naturalWidth;
        const rotatedCanvas = document.createElement('canvas');
        rotatedCanvas.width = rotatedWidth;
        rotatedCanvas.height = rotatedHeight;
        const rotatedContext = rotatedCanvas.getContext('2d');
        if (!rotatedContext) return;

        if (rotation === 90) {
            rotatedContext.translate(rotatedWidth, 0);
            rotatedContext.rotate(Math.PI / 2);
        } else if (rotation === 180) {
            rotatedContext.translate(rotatedWidth, rotatedHeight);
            rotatedContext.rotate(Math.PI);
        } else if (rotation === 270) {
            rotatedContext.translate(0, rotatedHeight);
            rotatedContext.rotate(-Math.PI / 2);
        }
        rotatedContext.drawImage(image, 0, 0);

        const aspectRatio = width / height;
        let cropWidth;
        let cropHeight;
        if (rotatedWidth / rotatedHeight > aspectRatio) {
            cropHeight = rotatedHeight / zoom;
            cropWidth = cropHeight * aspectRatio;
        } else {
            cropWidth = rotatedWidth / zoom;
            cropHeight = cropWidth / aspectRatio;
        }

        const cropX = (rotatedWidth - cropWidth) * horizontalPosition / 100;
        const cropY = (rotatedHeight - cropHeight) * verticalPosition / 100;
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context) return;
        context.imageSmoothingQuality = 'high';
        context.drawImage(
            rotatedCanvas,
            cropX,
            cropY,
            cropWidth,
            cropHeight,
            0,
            0,
            width,
            height
        );
    }, [
        horizontalPosition,
        imageSize,
        outputSize,
        rotation,
        verticalPosition,
        zoom
    ]);

    function updateDimension(dimension, value) {
        const nextValue = Math.min(
            MAX_OUTPUT_DIMENSION,
            Math.max(64, Number(value) || 64)
        );
        setSelectedPreset('');
        setOutputSize((currentSize) => ({
            ...currentSize,
            [dimension]: nextValue
        }));
    }

    function handlePresetChange(event) {
        const presets = {
            square: { width: 1200, height: 1200 },
            landscape: { width: 1600, height: 1200 },
            portrait: { width: 1200, height: 1600 },
            wide: { width: 1600, height: 900 }
        };
        const preset = presets[event.target.value];
        if (preset) {
            setSelectedPreset(event.target.value);
            setOutputSize(preset);
        }
    }

    function handleRotate(direction) {
        setSelectedPreset('');
        setRotation((currentRotation) => (
            (currentRotation + direction + 360) % 360
        ));
        setOutputSize((currentSize) => ({
            width: currentSize.height,
            height: currentSize.width
        }));
    }

    async function handleSave() {
        const canvas = canvasRef.current;
        if (!canvas) return;

        setIsSaving(true);
        setError('');
        try {
            const outputType = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
            const extension = outputType === 'image/png' ? 'png' : 'jpg';
            const blob = await new Promise((resolve, reject) => {
                canvas.toBlob(
                    (result) => (
                        result
                            ? resolve(result)
                            : reject(new Error('The edited image could not be created.'))
                    ),
                    outputType,
                    quality
                );
            });
            const baseName = file.name.replace(/\.[^.]+$/, '');
            onSave(new File([blob], `${baseName}-edited.${extension}`, {
                type: outputType,
                lastModified: Date.now()
            }));
        } catch (saveError) {
            console.error('Failed to edit product image:', saveError);
            setError('We couldn’t prepare this image. Please try again.');
        } finally {
            setIsSaving(false);
        }
    }

    return (
        <div
            className="admin-image-editor-backdrop"
            onMouseDown={(event) => {
                if (!isSaving && event.target === event.currentTarget) onCancel();
            }}
        >
            <section
                className="admin-image-editor"
                role="dialog"
                aria-modal="true"
                aria-labelledby="image-editor-title"
            >
                <header className="admin-image-editor-heading">
                    <div>
                        <h3 id="image-editor-title">{title}</h3>
                        <p>{subtitle}</p>
                    </div>
                    <button
                        type="button"
                        ref={cancelButtonRef}
                        className="admin-image-editor-close"
                        onClick={onCancel}
                        disabled={isSaving}
                        aria-label="Close image editor"
                    >
                        ×
                    </button>
                </header>

                <div className="admin-image-editor-content">
                    <div className={`admin-image-editor-preview${circularCrop ? ' is-circular-preview' : ''}`}>
                        {imageSize ? (
                            <canvas ref={canvasRef} role="img" aria-label="Edited image preview" />
                        ) : (
                            <p>Preparing image preview…</p>
                        )}
                    </div>

                    <div className="admin-image-editor-controls">
                        <div className="admin-image-editor-rotate">
                            <span>Rotate</span>
                            <button type="button" onClick={() => handleRotate(-90)}>Rotate left</button>
                            <button type="button" onClick={() => handleRotate(90)}>Rotate right</button>
                        </div>

                        <label>
                            Crop shape
                            <select value={selectedPreset} onChange={handlePresetChange}>
                                <option value="" disabled>Choose a preset</option>
                                <option value="square">Square</option>
                                <option value="landscape">Landscape 4:3</option>
                                <option value="portrait">Portrait 3:4</option>
                                <option value="wide">Wide 16:9</option>
                            </select>
                        </label>

                        <div className="admin-image-editor-dimensions">
                            <label>
                                Width (px)
                                <input
                                    type="number"
                                    min="64"
                                    max={MAX_OUTPUT_DIMENSION}
                                    value={outputSize.width}
                                    onChange={(event) => updateDimension('width', event.target.value)}
                                />
                            </label>
                            <label>
                                Height (px)
                                <input
                                    type="number"
                                    min="64"
                                    max={MAX_OUTPUT_DIMENSION}
                                    value={outputSize.height}
                                    onChange={(event) => updateDimension('height', event.target.value)}
                                />
                            </label>
                        </div>

                        <label className="admin-image-editor-range">
                            Zoom crop
                            <input
                                type="range"
                                min="1"
                                max="3"
                                step="0.05"
                                value={zoom}
                                onChange={(event) => setZoom(Number(event.target.value))}
                            />
                        </label>
                        <label className="admin-image-editor-range">
                            Horizontal position
                            <input
                                type="range"
                                min="0"
                                max="100"
                                value={horizontalPosition}
                                onChange={(event) => setHorizontalPosition(Number(event.target.value))}
                            />
                        </label>
                        <label className="admin-image-editor-range">
                            Vertical position
                            <input
                                type="range"
                                min="0"
                                max="100"
                                value={verticalPosition}
                                onChange={(event) => setVerticalPosition(Number(event.target.value))}
                            />
                        </label>
                        {file.type === 'image/jpeg' && (
                            <label className="admin-image-editor-range">
                                Image quality
                                <input
                                    type="range"
                                    min="0.6"
                                    max="1"
                                    step="0.05"
                                    value={quality}
                                    onChange={(event) => setQuality(Number(event.target.value))}
                                />
                            </label>
                        )}
                    </div>
                </div>

                {error && <p className="admin-error" role="alert">{error}</p>}

                <footer className="admin-image-editor-actions">
                    <button
                        type="button"
                        className="admin-cancel-link"
                        onClick={onCancel}
                        disabled={isSaving}
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        className="admin-primary-button"
                        onClick={handleSave}
                        disabled={!imageSize || isSaving}
                    >
                        {isSaving ? 'Preparing photo…' : 'Use edited photo'}
                    </button>
                </footer>
            </section>
        </div>
    );
}

export default ProductImageEditor;
