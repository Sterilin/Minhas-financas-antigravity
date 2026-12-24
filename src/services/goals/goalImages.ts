import { downloadFileBlob } from '@/services/drive/driveClient';
import { loadGoalImageBlob, saveGoalImageBlob } from '@/services/storage/indexedDb';

export interface GoalIconOption {
  id: string;
  label: string;
}

export const GOAL_ICON_OPTIONS: GoalIconOption[] = [
  { id: 'target', label: 'Objetivo' },
  { id: 'shield', label: 'Segurança' },
  { id: 'plane', label: 'Viagem' },
  { id: 'home', label: 'Casa' },
  { id: 'car', label: 'Carro' },
  { id: 'laptop', label: 'Tech' },
  { id: 'graduation', label: 'Estudos' },
  { id: 'heart', label: 'Saúde' },
  { id: 'flame', label: 'FIRE' },
  { id: 'wallet', label: 'Reserva' },
];

export interface CompressedGoalImage {
  blob: Blob;
  mimeType: string;
  extension: string;
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não foi possível abrir a imagem selecionada.'));
    img.src = src;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Redimensiona e comprime fotos de metas direto no navegador (até 900px, WebP/JPEG)
 * para manter a pasta `Imagens das Metas/` leve e rápida no celular.
 */
export async function compressGoalImage(
  file: File | Blob,
  maxDimension = 900,
  quality = 0.82,
): Promise<CompressedGoalImage> {
  if (
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    const mime = file.type || 'image/jpeg';
    return {
      blob: file,
      mimeType: mime,
      extension: mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg',
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadHtmlImage(objectUrl);
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;

    const longest = Math.max(width, height, 1);
    const scale = longest > maxDimension ? maxDimension / longest : 1;
    const outW = Math.max(1, Math.round(width * scale));
    const outH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Contexto gráfico indisponível para comprimir imagem.');
    }
    ctx.drawImage(img, 0, 0, outW, outH);

    // Tenta WebP primeiro (mais leve); faz fallback para JPEG se o navegador não suportar
    const webpBlob = await canvasToBlob(canvas, 'image/webp', quality);
    if (webpBlob && webpBlob.type === 'image/webp') {
      return { blob: webpBlob, mimeType: 'image/webp', extension: 'webp' };
    }

    const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', quality);
    if (jpegBlob) {
      return { blob: jpegBlob, mimeType: 'image/jpeg', extension: 'jpg' };
    }

    const fallbackMime = file.type || 'image/jpeg';
    return {
      blob: file,
      mimeType: fallbackMime,
      extension: fallbackMime.includes('png') ? 'png' : 'jpg',
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Resolve uma foto privada de meta usando cache offline (`IndexedDB`) primeiro e
 * baixando do Google Drive privado apenas quando necessário.
 */
export async function resolveGoalImageBlob(
  imageKey: string,
  accessToken: string | null,
  isDevPreview: boolean,
): Promise<Blob | null> {
  if (!imageKey) return null;

  const cached = await loadGoalImageBlob(imageKey);
  if (cached) return cached;

  if (isDevPreview || !accessToken || imageKey.startsWith('local_img_')) {
    return null;
  }

  try {
    const blob = await downloadFileBlob(accessToken, imageKey);
    await saveGoalImageBlob(imageKey, blob);
    return blob;
  } catch {
    return null;
  }
}
