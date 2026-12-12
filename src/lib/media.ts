export async function compressImageFile(file: File, maxWidth = 480, quality = 0.62): Promise<{ dataUrl: string; sizeKb: number }> {
  const bitmapOrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

  const scale = Math.min(1, maxWidth / Math.max(1, bitmapOrImg.width));
  const width = Math.max(1, Math.round(bitmapOrImg.width * scale));
  const height = Math.max(1, Math.round(bitmapOrImg.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas unavailable');
  }
  ctx.drawImage(bitmapOrImg, 0, 0, width, height);

  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  if (dataUrl.length > 65_000) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.42);
  }
  const base64Len = dataUrl.split(',')[1]?.length || 0;
  const sizeKb = Math.max(1, Math.round((base64Len * 3) / 4 / 1024));
  return { dataUrl, sizeKb };
}

export function createSampleWoundCaptureDataUrl(): { dataUrl: string; sizeKb: number } {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240" viewBox="0 0 320 240">
    <rect width="320" height="240" fill="#F1F5F9"/>
    <path d="M0 155 Q95 92 210 110 L320 125 L320 240 L0 240 Z" fill="#D59B78"/>
    <ellipse cx="168" cy="148" rx="44" ry="20" fill="#DC2626" fill-opacity="0.24"/>
    <path d="M136 148 Q168 138 200 150" stroke="#991B1B" stroke-width="5" stroke-linecap="round" fill="none"/>
    <rect x="12" y="12" width="166" height="24" rx="6" fill="#0F172A" fill-opacity="0.75"/>
    <text x="20" y="28" fill="#FFFFFF" font-family="monospace" font-size="11">Compressed • 2G Ready</text>
  </svg>`;
  return {
    dataUrl: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`,
    sizeKb: 36,
  };
}
