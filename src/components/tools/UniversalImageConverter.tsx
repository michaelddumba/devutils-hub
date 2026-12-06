import React, { useState, useEffect, useRef } from 'react';
import { Upload, Download, Image as ImageIcon, Loader2, MousePointerSquareDashed } from 'lucide-react';
// @ts-ignore
import ImageTracer from 'imagetracerjs';

const FORMATS = [
  { id: 'png', label: 'PNG (Lossless)', mime: 'image/png' },
  { id: 'jpg', label: 'JPG (Standard)', mime: 'image/jpeg' },
  { id: 'webp', label: 'WebP (Optimized)', mime: 'image/webp' },
  { id: 'svg', label: 'SVG (Vector Traced)', mime: 'image/svg+xml' },
  { id: 'ico', label: 'ICO (256x256 Icon)', mime: 'image/png' } // Encoded as PNG payload for browser compatibility
];

export default function UniversalImageConverter() {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [targetFormat, setTargetFormat] = useState<string>('png');
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Re-process image whenever the target format or uploaded file changes
  useEffect(() => {
    if (file && previewUrl) {
      processImage(file, previewUrl, targetFormat);
    }
  }, [targetFormat, file, previewUrl]);

  const handleFileDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      loadInputFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      loadInputFile(e.target.files[0]);
    }
  };

  const loadInputFile = (inputFile: File) => {
    if (!inputFile.type.startsWith('image/')) {
      alert('Please upload a valid image file (PNG, JPG, WebP, SVG).');
      return;
    }
    if (inputFile.size > 10 * 1024 * 1024) {
      alert('File is too large. Please use an image under 10MB.');
      return;
    }

    // Clean up old object URLs to prevent memory leaks
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    
    const objectUrl = URL.createObjectURL(inputFile);
    setFile(inputFile);
    setPreviewUrl(objectUrl);
  };

  const processImage = (inputFile: File, sourceUrl: string, targetId: string) => {
    setIsProcessing(true);

    setTimeout(() => {
      // SCENARIO 1: RASTER TO SVG (Tracing)
      if (targetId === 'svg') {
        if (inputFile.type === 'image/svg+xml') {
          // If already SVG, just pass it through
          setResultUrl(sourceUrl);
          setIsProcessing(false);
          return;
        }

        try {
          ImageTracer.imageToSVG(
            sourceUrl,
            (svgStr: string) => {
              const safeSvg = `data:image/svg+xml;utf8,${encodeURIComponent(svgStr)}`;
              setResultUrl(safeSvg);
              setIsProcessing(false);
            },
            'default'
          );
        } catch (err) {
          console.error(err);
          setIsProcessing(false);
          alert('Failed to vectorize image.');
        }
        return;
      }

      // SCENARIO 2: SVG/RASTER TO RASTER (Canvas Engine)
      const targetMime = FORMATS.find(f => f.id === targetId)?.mime || 'image/png';
      const img = new Image();
      
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) return setIsProcessing(false);

        let width = img.width;
        let height = img.height;

        // Force 256x256 square dimensions for ICO targets
        if (targetId === 'ico') {
          width = 256;
          height = 256;
        }

        canvas.width = width;
        canvas.height = height;

        // Fill white background for JPGs (otherwise transparent pixels render as black)
        if (targetId === 'jpg') {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
        }

        ctx.drawImage(img, 0, 0, width, height);
        
        const dataUrl = canvas.toDataURL(targetMime, 0.9);
        setResultUrl(dataUrl);
        setIsProcessing(false);
      };

      img.onerror = () => {
        setIsProcessing(false);
        alert('Failed to decode the image for conversion.');
      };

      img.src = sourceUrl;
    }, 50); // Small UI unblocking delay
  };

  const downloadResult = () => {
    if (!resultUrl) return;
    const link = document.createElement('a');
    link.href = resultUrl;
    link.download = `converted-${Date.now()}.${targetFormat}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const clearWorkspace = () => {
    setFile(null);
    setPreviewUrl(null);
    setResultUrl(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  };

  return (
    <div className="flex flex-col gap-6 w-full max-w-4xl">
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden p-5 flex flex-col">
        <div className="flex items-center gap-2 mb-6 text-zinc-100 border-b border-zinc-800/80 pb-3">
          <ImageIcon className="w-5 h-5 text-emerald-400" />
          <h2 className="text-sm font-semibold">Universal Image Converter</h2>
        </div>

        {!previewUrl ? (
          <div 
            onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleFileDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl flex flex-col items-center justify-center p-12 cursor-pointer transition-colors ${
              isDragging 
                ? 'border-emerald-500 bg-emerald-500/10' 
                : 'border-zinc-700 bg-zinc-950/50 hover:border-emerald-500/50'
            }`}
          >
            <Upload className={`w-10 h-10 mb-3 ${isDragging ? 'text-emerald-400' : 'text-zinc-500'}`} />
            <span className="text-sm text-zinc-300 font-medium">
              {isDragging ? 'Drop image here!' : 'Drag & drop image here, or click to browse'}
            </span>
            <span className="text-xs text-zinc-500 mt-2">Supports PNG, JPG, WebP, SVG (Max 10MB)</span>
            <input type="file" ref={fileInputRef} onChange={handleFileUpload} accept="image/*" className="hidden" />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            
            {/* Left: Preview */}
            <div className="md:col-span-5 flex flex-col gap-3">
              <span className="text-[10px] font-semibold text-zinc-500 uppercase tracking-wider">Source: {file?.name}</span>
              <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2 flex items-center justify-center h-48 relative">
                <img src={previewUrl} alt="Original" className="max-w-full max-h-full object-contain drop-shadow-md" />
              </div>
              <button 
                onClick={clearWorkspace}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium rounded-lg transition-colors"
              >
                Upload Different Image
              </button>
            </div>

            {/* Right: Controls & Output */}
            <div className="md:col-span-7 flex flex-col gap-3">
               <span className="text-[10px] font-semibold text-emerald-500 uppercase tracking-wider">Conversion Output</span>
               
               <div className="flex gap-2 bg-zinc-950 p-1 border border-zinc-800 rounded-lg overflow-x-auto">
                 {FORMATS.map(f => (
                   <button
                     key={f.id}
                     onClick={() => setTargetFormat(f.id)}
                     className={`px-3 py-1.5 rounded text-xs font-medium whitespace-nowrap transition-colors ${
                       targetFormat === f.id
                         ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                         : 'text-zinc-400 hover:text-zinc-200'
                     }`}
                   >
                     {f.label}
                   </button>
                 ))}
               </div>

               <div className="flex-1 bg-zinc-950 border border-zinc-800 rounded-lg flex items-center justify-center p-2 relative min-h-[192px]">
                 {isProcessing ? (
                    <div className="flex flex-col items-center text-emerald-500 gap-3">
                      <Loader2 className="w-6 h-6 animate-spin" />
                      <span className="text-xs font-medium animate-pulse">Converting...</span>
                    </div>
                 ) : resultUrl ? (
                    <img src={resultUrl} alt="Converted" className="max-w-full max-h-full object-contain" />
                 ) : null}
               </div>

               <button
                  onClick={downloadResult}
                  disabled={!resultUrl || isProcessing}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-medium rounded-lg transition-colors shadow-sm mt-auto"
                >
                  <Download className="w-4 h-4" />
                  Download .{targetFormat.toUpperCase()} File
                </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}