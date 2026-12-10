import defaultTheme from '../../../content/themes/default/theme.json';

interface ThemeJson {
  readonly tokens: {
    readonly colors: Record<string, string>;
    readonly fog: { unknown: string; explored: string; visible: string };
    readonly terrain: Record<string, string>;
  };
}

const themes = import.meta.glob('../../../content/themes/*/theme.json', {
  eager: true,
}) as Record<string, { default: ThemeJson }>;

function readThemeId(): string {
  if (typeof window === 'undefined') return 'default';
  const query = new URLSearchParams(window.location.search).get('theme');
  const stored = window.localStorage.getItem('hexrealms.theme');
  const candidate = query ?? stored ?? 'default';
  return themes[`../../../content/themes/${candidate}/theme.json`] ? candidate : 'default';
}

export const activeThemeId = readThemeId();

const selected =
  themes[`../../../content/themes/${activeThemeId}/theme.json`]?.default ??
  (defaultTheme as ThemeJson);

export const themeTokens = selected.tokens;

/** Палитра рендерера берётся из выбранной темы (ADR-0009). */
export const rendererPalette = {
  background: selected.tokens.colors.bg ?? '#0b1020',
  accent: selected.tokens.colors.accent ?? '#6ea8fe',
  fog: selected.tokens.fog,
  terrain: selected.tokens.terrain,
} as const;

/** Тема применяется к CSS-переменным без пересборки: ?theme=ember. */
export function applyThemeTokens(tokens: ThemeJson['tokens']): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const colors = tokens.colors;
  root.style.setProperty('--hr-bg', colors.bg ?? '#0b1020');
  root.style.setProperty('--hr-surface', colors.surface ?? '#141a2e');
  root.style.setProperty('--hr-border', colors.border ?? '#2a3350');
  root.style.setProperty('--hr-fg', colors.text ?? '#e8ecf8');
  root.style.setProperty('--hr-muted', colors.muted ?? '#9aa4c0');
  root.style.setProperty('--hr-accent', colors.accent ?? '#6ea8fe');
  root.style.setProperty('--hr-danger', colors.danger ?? '#ff6b6b');
  root.style.setProperty('--hr-fog-unknown', tokens.fog.unknown);
  root.style.setProperty('--hr-fog-explored', tokens.fog.explored);
  root.style.setProperty('--hr-fog-visible', tokens.fog.visible);
}

applyThemeTokens(selected.tokens);
