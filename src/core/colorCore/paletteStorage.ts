import type { CustomColorPalette } from './types';

const CUSTOM_PALETTES_STORAGE_KEY = 'pixiom_custom_palettes_v1';
const LEGACY_PALETTES_STORAGE_KEY = 'pixom_custom_palettes_v1';

export function sanitizeHexColor(raw: string): string | null {
  const trimmed = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(trimmed)) {
    return (
      '#' +
      trimmed
        .split('')
        .map((c) => c + c)
        .join('')
        .toLowerCase()
    );
  }
  if (/^[0-9a-fA-F]{6}$/.test(trimmed)) {
    return `#${trimmed.toLowerCase()}`;
  }
  return null;
}

export function sanitizePaletteName(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 42);
  return cleaned || 'Untitled Palette';
}

export function loadSavedCustomPalettes(): CustomColorPalette[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    let raw = localStorage.getItem(CUSTOM_PALETTES_STORAGE_KEY);
    if (!raw) {
      const legacy = localStorage.getItem(LEGACY_PALETTES_STORAGE_KEY);
      if (legacy) {
        raw = legacy;
        try {
          localStorage.setItem(CUSTOM_PALETTES_STORAGE_KEY, legacy);
        } catch {
          // ignore quota error during migration
        }
      }
    }
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is CustomColorPalette =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          Array.isArray(item.colors) &&
          item.colors.length >= 2
      )
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  } catch {
    return [];
  }
}

function persistCustomPalettes(list: CustomColorPalette[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(CUSTOM_PALETTES_STORAGE_KEY, JSON.stringify(list.slice(0, 32)));
  } catch {
    // ignore storage quota errors
  }
}

export function upsertCustomPalette(
  name: string,
  colors: readonly string[],
  existingId?: string | null
): CustomColorPalette[] {
  const validColors = colors
    .map((c) => sanitizeHexColor(c))
    .filter((c): c is string => Boolean(c));
  const safeColors = validColors.length >= 2 ? validColors : ['#0d1117', '#f2f0e6'];

  const current = loadSavedCustomPalettes();
  const id = existingId || `pal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const entry: CustomColorPalette = {
    id,
    name: sanitizePaletteName(name),
    colors: safeColors,
    updatedAt: Date.now(),
  };

  const next = [entry, ...current.filter((p) => p.id !== id)];
  persistCustomPalettes(next);
  return next;
}

export function deleteSavedCustomPalette(id: string): CustomColorPalette[] {
  const next = loadSavedCustomPalettes().filter((p) => p.id !== id);
  persistCustomPalettes(next);
  return next;
}
