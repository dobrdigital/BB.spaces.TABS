import { jetbrainsMonoCss } from "./font";

// BB.spaces.TABS — design system.
//
// Single source of truth for every visual value used by the plugin: colors,
// typography, spacing, radii, shadows, sizes, z-index and the style objects /
// helpers that app.tsx applies. app.tsx should not hard-code visual values.
import type { CSSProperties } from "react";

// Standard web palette (CSS named colors), assigned randomly per workspace.
export const palette = [
  "#ff6347", "#ff7f50", "#ffa07a", "#e9967a", "#ffd700", "#f4a460",
  "#deb887", "#9acd32", "#20b2aa", "#40e0d0", "#7fffd4", "#87ceeb",
  "#6495ed", "#b0c4de", "#9370db", "#da70d6", "#f08080", "#66cdaa",
] as const;

export const ds = {
  sizes: {
    barHeight: 38,
    barHeightTouch: 44,
    barBorderWidth: 2,
    pillHeight: 26,
    pillActiveHeight: 32,
    tabRadius: 13,
    pillMaxWidth: 190,
    pillAllMaxWidth: 84,
    badgeSlotWidth: 18,
    dotsSize: 15,
    chevronSize: 14,
    pinSize: 11,
    statusDotSize: 12,
    statusDotSmallSize: 8,
    iconButtonSize: 22,
    burgerIconSize: 18,
    plusIconSize: 20,
    menuMinWidth: 200,
    plusMenuWidth: 244,
    burgerMinWidth: 190,
    threadMenuMinWidth: 296,
    renameInputWidth: 200,
    swatchSize: 18,
    paletteColumns: 6,
    palettePopupWidth: 162,
    badgeHeight: 13,
    badgeMaxWidth: 78,
    edgeMargin: 8,
  },
  gaps: {
    none: 0,
    hairline: 1,
    xs: 2,
    sm: 4,
    bar: 6,
    menu: 8,
  },
  radii: {
    sm: 7,
    md: 8,
    lg: 10,
    pill: 999,
  },
  typography: {
    family: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    sizes: {
      badge: 10,
      tiny: 11,
      restore: 12,
      status: 13,
      pill: 13,
      menu: 13.5,
      input: 14,
    },
    weights: {
      hairline: 100,
      regular: 400,
      medium: 500,
      semibold: 600,
      bold: 700,
    },
    lineHeights: {
      badge: "11px",
      pill: "16px",
      restore: 1,
    },
  },
  colors: {
    activeBg: "#000000",
    activeText: "#ffffff",
    pillText: "#16161a",
    pillTextMuted: "var(--popover-foreground, #c9c9cf)",
    neutralPill: "var(--accent, rgba(255,255,255,0.08))",
    barBg: "var(--surface-recessed-solid, rgba(20,20,24,0.98))",
    barBorder: "#000000",
    divider: "var(--border-seam, rgba(255,255,255,0.14))",
    dividerSoft: "var(--border-seam, rgba(255,255,255,0.10))",
    restoreBorder: "var(--border, rgba(255,255,255,0.18))",
    textMuted: "var(--subtle-foreground, #8e8e93)",
    textIcon: "var(--subtle-foreground, #9a9aa2)",
    textIconHover: "var(--popover-foreground, #e4e4e7)",
    textMenu: "var(--popover-foreground, #e4e4e7)",
    textInput: "var(--popover-foreground, #f4f4f5)",
    textCurrentThread: "var(--popover-foreground, #ffffff)",
    surface: "var(--popover, #1c1c20)",
    surfaceDeep: "var(--surface-recessed-solid, #101013)",
    border: "var(--border, rgba(255,255,255,0.12))",
    borderStrong: "var(--border, rgba(255,255,255,0.14))",
    borderInput: "var(--border, rgba(255,255,255,0.2))",
    hover: "var(--accent, rgba(255,255,255,0.08))",
    dangerText: "#f87171",
    dangerTextSoft: "#fca5a5",
    dangerHover: "rgba(248,113,113,0.12)",
    dangerBorder: "rgba(239,68,68,0.6)",
    dangerBg: "rgba(239,68,68,0.15)",
    workingDot: "#22c55e",
    workingGlow: "rgba(34,197,94,0.9)",
    errorGlow: "rgba(248,113,113,0.9)",
    threadDotActive: "#fb923c",
    threadDotIdle: "#4b5563",
    idleDotOnDark: "#71717a",
    pendingDot: "#f59e0b",
    focusRing: "#ffffff",
    dropLine: "#ffffff",
    transparent: "transparent",
  },
  shadows: {
    pillActive: "0 1px 6px rgba(0,0,0,0.4)",
    popup: "0 10px 28px rgba(0,0,0,0.55)",
    none: "none",
  },
  filters: {
    pillHover: "brightness(1.25)",
    none: "none",
  },
  zIndex: {
    bar: 2147483000,
    backdrop: 2147483001,
    popup: 2147483002,
  },
  opacity: {
    dots: 0.55,
    dotsHover: 1,
    pin: 0.75,
    dragging: 0.45,
  },
  animations: {
    pulse: "tabsPulse 1.1s ease-in-out infinite",
  },
  popup: {
    maxHeightBurger: "70vh",
    maxHeightThread: "60vh",
    gap: 6,
    verticalReserve: 240,
    clampWidths: { menu: 220, thread: 316, rename: 240, burger: 212, plus: 272 },
  },
  pill: {
    paddingDots: "4px 4px 4px 8px",
    paddingPlain: "4px 12px",
    // The active tab is 6px taller and flush with the bar bottom; extra bottom
    // padding keeps its label on the same line as the idle pills' labels.
    paddingDotsActive: "5px 4px 9px 8px",
    paddingPlainActive: "5px 12px 9px",
  },
} as const;

// Global CSS injected once by ShellShift: shifts BB's shell down by the bar,
// hides the tab strip scrollbar and defines the sidebar badge + pulse.
export const globalCss = `
${jetbrainsMonoCss}
:root { --tabs-bar-height: ${ds.sizes.barHeight}px; }
@media (pointer: coarse) { :root { --tabs-bar-height: ${ds.sizes.barHeightTouch}px; } }
#root {
  /* BB already handles env(safe-area-inset-top) inside its own layout/header;
     adding it here too (while the bar itself starts at the safe-area inset)
     created an extra status-bar-sized gap above the app on Android. Shift the
     shell by the bar height only; the bar still sits at top: safe-area-inset.
     --tabs-bar-height is 38px on desktop and 44px on touch (larger targets). */
  --bb-shell-height: calc(100dvh - var(--tabs-bar-height)) !important;
  height: calc(100% - var(--tabs-bar-height)) !important;
  /* transform keeps bb's fixed-position sidebar inside the shifted root,
     so the sidebar header (project picker / new thread) moves down too */
  transform: translateY(var(--tabs-bar-height));
}
/* One font everywhere in the plugin UI (loaded from Google Fonts). */
[data-tabs-bar], [data-tabs-bar] *, [data-tabs-popup], [data-tabs-popup] *,
.tabs-top-sidebar-badge, .tabs-top-model {
  font-family: ${ds.typography.family} !important;
}
[data-tabs-scroller] { scrollbar-width: none; -ms-overflow-style: none; }
[data-tabs-scroller]::-webkit-scrollbar { display: none; }
@keyframes tabsPulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.25; } }
/* Reduced motion: drop hover/UI transitions; keep the green working pulse
   (explicitly requested as an important live status signal). */
@media (prefers-reduced-motion: reduce) {
  [data-tabs-bar], [data-tabs-bar] *, [data-tabs-popup], [data-tabs-popup] *,
  .tabs-top-sidebar-badge, .tabs-top-model {
    transition-duration: 0.01ms !important;
    transition-delay: 0s !important;
    scroll-behavior: auto !important;
  }
}
/* Compact strip on narrow windows (mobile APK / small web widths): inactive
   tabs collapse to status dot + count, the active tab keeps its label. */
@media (max-width: 640px) {
  /* Compact strip on narrow windows / Android APK: inactive tabs keep the
     first 5 characters of the workspace name next to the dot/count, so equal
     workspace names stay distinguishable. */
  [data-tabs-scroller] [role="tab"]:not(.tabs-top-active-tab) .tabs-top-pill-label {
    display: block !important;
    max-width: 5ch !important;
    min-width: 5ch !important;
    overflow: hidden !important;
    text-overflow: clip !important;
  }
  [data-tabs-scroller] [role="tab"]:not(.tabs-top-active-tab) { padding-left: 4px !important; padding-right: 4px !important; gap: 4px !important; }
}
.tabs-top-tab:focus-visible {
  outline: 2px solid ${ds.colors.focusRing};
  outline-offset: -2px;
}
/* Touch/pen hit areas: icon buttons fill the bar (30x38px), tabs get a
   transparent pseudo-element extending their tap area to the full bar height. */
@media (pointer: coarse) {
  [data-tabs-bar] { gap: 4px !important; padding-left: 6px !important; padding-right: 6px !important; }
  /* 44x44dp physical hit area; negative margins keep the 36dp layout pitch
     so the tab strip keeps the same visible width. */
  .tabs-top-icon-btn { width: ${ds.sizes.barHeightTouch}px !important; height: ${ds.sizes.barHeightTouch}px !important; margin-left: -4px !important; margin-right: -4px !important; }
  .tabs-top-tab { -webkit-touch-callout: none; }
  .tabs-top-tab > * { position: relative; z-index: 1; }
  .tabs-top-tab::before {
    content: "";
    position: absolute;
    left: -2px;
    right: -2px;
    top: -10px;
    bottom: -10px;
    z-index: 0;
  }
}
/* Active tab: rounded top, flat bottom flush with the bar line. */
.tabs-top-active-tab { border-radius: ${ds.sizes.tabRadius}px ${ds.sizes.tabRadius}px 0 0 !important; }
/* Sidebar row meta: project monogram hidden, agent icon + short model text. */
[data-tabs-top-project-hidden="1"], [data-tabs-top-provider-hidden="1"] { display: none !important; }
.tabs-top-agent-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  flex-shrink: 0;
  pointer-events: none;
}
.tabs-top-model {
  font-size: ${ds.typography.sizes.badge}px;
  line-height: ${ds.typography.lineHeights.badge};
  color: ${ds.colors.textMuted};
  opacity: 0.9;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 86px;
  flex-shrink: 0;
  margin-left: 2px;
  pointer-events: none;
}
.tabs-top-sidebar-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  height: ${ds.sizes.badgeHeight}px;
  max-width: ${ds.sizes.badgeMaxWidth}px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 1px 6px;
  box-sizing: border-box;
  border-radius: ${ds.radii.pill}px;
  font-size: ${ds.typography.sizes.badge}px;
  line-height: ${ds.typography.lineHeights.badge};
  font-weight: ${ds.typography.weights.bold};
  pointer-events: none;
  color: ${ds.colors.pillText};
}
`;

export const style = {
  errorToast: {
    position: "fixed",
    fontFamily: ds.typography.family,
    top: 0,
    left: ds.sizes.edgeMargin,
    zIndex: ds.zIndex.bar,
    pointerEvents: "auto",
    marginTop: ds.gaps.sm,
    borderRadius: ds.radii.md,
    border: `1px solid ${ds.colors.dangerBorder}`,
    background: ds.colors.dangerBg,
    padding: "2px 8px",
    fontSize: ds.typography.sizes.status,
    color: ds.colors.dangerTextSoft,
    display: "flex",
    alignItems: "center",
    gap: ds.gaps.menu,
  } as CSSProperties,

  retryButton: {
    fontFamily: "inherit",
    border: `1px solid ${ds.colors.dangerBorder}`,
    background: ds.colors.transparent,
    color: ds.colors.dangerTextSoft,
    borderRadius: ds.radii.sm,
    fontSize: ds.typography.sizes.restore,
    padding: "1px 6px",
    cursor: "pointer",
  } as CSSProperties,

  bar: {
    position: "fixed",
    top: "env(safe-area-inset-top, 0px)",
    left: 0,
    right: 0,
    height: `var(--tabs-bar-height, ${ds.sizes.barHeight}px)`,
    boxSizing: "border-box",
    zIndex: ds.zIndex.bar,
    display: "flex",
    alignItems: "center",
    gap: ds.gaps.bar,
    padding: "0 10px",
    overflowY: "hidden",
    background: ds.colors.barBg,
    // Full-width black line under the tabs.
    borderBottom: `${ds.sizes.barBorderWidth}px solid ${ds.colors.barBorder}`,
  } as CSSProperties,

  scroller: {
    display: "flex",
    alignItems: "center",
    gap: ds.gaps.bar,
    minWidth: 0,
    flex: "1 1 auto",
    height: "100%",
    boxSizing: "border-box",
    position: "relative",
    overflowX: "auto",
    overflowY: "hidden",
  } as CSSProperties,

  pillLabel: {
    display: "block",
    height: ds.typography.lineHeights.pill,
    lineHeight: ds.typography.lineHeights.pill,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    minWidth: 0,
    flex: "0 1 auto",
    position: "relative",
    top: "0.5px",
  } as CSSProperties,

  pillBadgeSlot: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: ds.sizes.badgeSlotWidth,
    flexShrink: 0,
  } as CSSProperties,

  pillCount: {
    fontSize: ds.typography.sizes.pill,
    lineHeight: ds.typography.lineHeights.pill,
    fontWeight: ds.typography.weights.hairline,
    color: ds.colors.activeText,
    flexShrink: 0,
    // Same 0.5px optical offset as the tab label so the count sits on the
    // same line as the workspace name.
    position: "relative",
    top: "0.5px",
  } as CSSProperties,

  pillDots: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    // Same 16px line box as the tab label so the dots icon sits on the exact
    // same vertical line in active and idle tabs.
    width: ds.typography.lineHeights.pill,
    height: ds.typography.lineHeights.pill,
    opacity: ds.opacity.dots,
    flexShrink: 0,
  } as CSSProperties,

  pinWrap: {
    display: "inline-flex",
    alignItems: "center",
    flexShrink: 0,
    opacity: ds.opacity.pin,
  } as CSSProperties,

  chevronButton: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: ds.typography.lineHeights.pill,
    height: ds.typography.lineHeights.pill,
    border: "none",
    background: ds.colors.transparent,
    color: ds.colors.activeText,
    cursor: "pointer",
    padding: 0,
    flexShrink: 0,
  } as CSSProperties,

  iconButton: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: ds.sizes.iconButtonSize,
    height: ds.sizes.iconButtonSize,
    color: ds.colors.textIcon,
    background: ds.colors.transparent,
    border: "none",
    cursor: "pointer",
    flexShrink: 0,
    padding: 0,
  } as CSSProperties,

  divider: {
    width: 1,
    alignSelf: "stretch",
    margin: `${ds.gaps.bar}px ${ds.gaps.xs}px`,
    background: ds.colors.divider,
    flexShrink: 0,
  } as CSSProperties,

  popup: {
    position: "fixed",
    zIndex: ds.zIndex.popup,
    background: ds.colors.surface,
    border: `1px solid ${ds.colors.border}`,
    borderRadius: ds.radii.lg,
    padding: ds.gaps.sm,
    boxShadow: ds.shadows.popup,
  } as CSSProperties,

  renamePopup: {
    position: "fixed",
    zIndex: ds.zIndex.popup,
    background: ds.colors.surface,
    border: `1px solid ${ds.colors.borderStrong}`,
    borderRadius: ds.radii.lg,
    padding: ds.gaps.menu,
    boxShadow: ds.shadows.popup,
  } as CSSProperties,

  renameInput: {
    width: ds.sizes.renameInputWidth,
    boxSizing: "border-box",
    fontSize: ds.typography.sizes.input,
    padding: "6px 8px",
    borderRadius: ds.radii.sm,
    border: `1px solid ${ds.colors.borderInput}`,
    background: ds.colors.surfaceDeep,
    color: ds.colors.textInput,
    outline: "none",
  } as CSSProperties,

  searchInput: {
    width: "100%",
    boxSizing: "border-box",
    fontSize: ds.typography.sizes.pill,
    padding: "5px 8px",
    marginBottom: ds.gaps.sm,
    borderRadius: ds.radii.sm,
    border: `1px solid ${ds.colors.borderInput}`,
    background: ds.colors.surfaceDeep,
    color: ds.colors.textInput,
    outline: "none",
  } as CSSProperties,

  paletteGrid: {
    display: "grid",
    gridTemplateColumns: `repeat(${ds.sizes.paletteColumns}, ${ds.sizes.swatchSize}px)`,
    gap: ds.gaps.bar,
    padding: ds.gaps.sm,
  } as CSSProperties,

  quickBackdrop: {
    position: "fixed",
    inset: 0,
    zIndex: ds.zIndex.backdrop,
    background: "rgba(0,0,0,0.38)",
  } as CSSProperties,

  quickPopup: {
    position: "fixed",
    zIndex: ds.zIndex.popup,
    left: "50%",
    top: `calc(env(safe-area-inset-top, 0px) + var(--tabs-bar-height, ${ds.sizes.barHeight}px) + 8px)`,
    transform: "translateX(-50%)",
    width: "min(560px, calc(100vw - 24px))",
    maxHeight: `min(66vh, calc(100dvh - env(safe-area-inset-top, 0px) - var(--tabs-bar-height, ${ds.sizes.barHeight}px) - 16px))`,
    display: "flex",
    flexDirection: "column",
    boxSizing: "border-box",
    padding: ds.gaps.menu,
  } as CSSProperties,

  quickList: {
    display: "flex",
    flexDirection: "column",
    gap: 2,
    marginTop: 4,
    overflowY: "auto",
    minHeight: 0,
    flex: "1 1 auto",
  } as CSSProperties,

  quickSection: {
    padding: "6px 8px 2px",
    fontSize: ds.typography.sizes.tiny,
    color: ds.colors.textMuted,
    whiteSpace: "nowrap",
  } as CSSProperties,

  quickFooter: {
    padding: "6px 8px 0",
    marginTop: 4,
    borderTop: `1px solid ${ds.colors.dividerSoft}`,
    fontSize: ds.typography.sizes.tiny,
    color: ds.colors.textMuted,
    whiteSpace: "nowrap",
  } as CSSProperties,

  quickHighlight: {
    background: "var(--accent, rgba(250,204,21,0.25))",
    color: "inherit",
    borderRadius: 2,
    padding: 0,
  } as CSSProperties,

  quickSnippet: {
    marginTop: 2,
    paddingLeft: ds.typography.sizes.pill,
    fontSize: ds.typography.sizes.tiny,
    lineHeight: "14px",
    color: ds.colors.textMuted,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  } as CSSProperties,

  quickArchivedBadge: {
    flexShrink: 0,
    padding: "1px 5px",
    borderRadius: ds.radii.sm,
    border: `1px solid ${ds.colors.border}`,
    fontSize: ds.typography.sizes.badge,
    lineHeight: ds.typography.lineHeights.badge,
    color: ds.colors.textMuted,
    whiteSpace: "nowrap",
  } as CSSProperties,

  quickWorkspaceDot: {
    width: 10,
    height: 10,
    borderRadius: ds.radii.pill,
    flexShrink: 0,
  } as CSSProperties,

  paletteEmpty: {
    padding: "10px",
    fontSize: ds.typography.sizes.pill,
    color: ds.colors.textMuted,
    textAlign: "center",
  } as CSSProperties,

  menuItem: {
    display: "flex",
    alignItems: "center",
    gap: ds.gaps.menu,
    padding: "7px 10px",
    borderRadius: ds.radii.sm,
    fontSize: ds.typography.sizes.menu,
    color: ds.colors.textMenu,
    cursor: "pointer",
    whiteSpace: "nowrap",
  } as CSSProperties,

  plusItem: {
    display: "flex",
    alignItems: "center",
    gap: ds.gaps.menu,
    padding: "7px 10px",
    borderRadius: ds.radii.sm,
    fontSize: ds.typography.sizes.menu,
    color: ds.colors.textMenu,
    cursor: "pointer",
  } as CSSProperties,

  plusItemText: {
    display: "flex",
    flexDirection: "column",
    gap: 1,
    minWidth: 0,
  } as CSSProperties,

  plusItemSub: {
    fontSize: ds.typography.sizes.tiny,
    color: ds.colors.textMuted,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    maxWidth: ds.sizes.plusMenuWidth - 64,
  } as CSSProperties,

  plusItemIcon: {
    width: 18,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    fontSize: ds.typography.sizes.status,
  } as CSSProperties,

  plusItemArrow: {
    marginLeft: "auto",
    color: ds.colors.textMuted,
    fontSize: ds.typography.sizes.tiny,
    flexShrink: 0,
  } as CSSProperties,

  plusSeparator: {
    height: 1,
    margin: "4px 2px",
    background: ds.colors.dividerSoft,
  } as CSSProperties,

  menuItemDanger: {
    display: "flex",
    alignItems: "center",
    gap: ds.gaps.menu,
    padding: "7px 10px",
    borderRadius: ds.radii.sm,
    fontSize: ds.typography.sizes.menu,
    color: ds.colors.dangerText,
    cursor: "pointer",
    whiteSpace: "nowrap",
  } as CSSProperties,

  menuIcon: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: 16,
    height: 16,
    flexShrink: 0,
  } as CSSProperties,

  menuHeader: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    padding: "4px 10px 2px",
    fontSize: ds.typography.sizes.tiny,
    color: ds.colors.textMuted,
    whiteSpace: "nowrap",
  } as CSSProperties,

  quickHintRow: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
  } as CSSProperties,

  langRow: {
    display: "flex",
    alignItems: "center",
    gap: 2,
    padding: "4px 10px 7px",
    borderRadius: ds.radii.sm,
    fontSize: ds.typography.sizes.tiny,
    color: ds.colors.textMuted,
    borderBottom: `1px solid ${ds.colors.dividerSoft}`,
    marginBottom: 3,
  } as CSSProperties,

  langBtn: {
    border: "none",
    background: "transparent",
    color: ds.colors.textMuted,
    fontFamily: "inherit",
    fontSize: ds.typography.sizes.tiny,
    lineHeight: "16px",
    padding: "2px 7px",
    borderRadius: ds.radii.sm,
    cursor: "pointer",
  } as CSSProperties,

  langBtnActive: {
    background: ds.colors.hover,
    color: ds.colors.textMenu,
    fontWeight: ds.typography.weights.semibold,
  } as CSSProperties,

  menuItemLang: {
    display: "flex",
    alignItems: "center",
    gap: ds.gaps.menu,
    padding: "7px 10px",
    borderRadius: ds.radii.sm,
    fontSize: ds.typography.sizes.menu,
    color: ds.colors.textMenu,
    cursor: "pointer",
    whiteSpace: "nowrap",
    borderBottom: `1px solid ${ds.colors.dividerSoft}`,
    marginBottom: 3,
  } as CSSProperties,

  menuCount: {
    fontSize: ds.typography.sizes.tiny,
    color: ds.colors.textMuted,
  } as CSSProperties,

  threadTitle: {
    overflow: "hidden",
    textOverflow: "ellipsis",
  } as CSSProperties,

  threadDot: {
    width: 6,
    height: 6,
    borderRadius: ds.radii.pill,
    flexShrink: 0,
  } as CSSProperties,

  threadList: {
    display: "flex",
    flexDirection: "column",
    gap: ds.gaps.bar,
  } as CSSProperties,

  threadCard: {
    display: "flex",
    flexDirection: "column",
    gap: ds.gaps.sm,
    padding: "8px 10px",
    borderRadius: ds.radii.lg + 2,
    border: `1px solid ${ds.colors.border}`,
    background: "rgba(255,255,255,0.04)",
    cursor: "pointer",
    boxSizing: "border-box",
    transition: "background 120ms ease, border-color 120ms ease",
  } as CSSProperties,

  threadCardActive: {
    border: `1px solid ${ds.colors.borderStrong}`,
    background: "rgba(255,255,255,0.09)",
  } as CSSProperties,

  threadCardSelected: {
    border: `1px solid ${ds.colors.borderInput}`,
    background: "rgba(255,255,255,0.12)",
  } as CSSProperties,

  threadPending: {
    width: 12,
    height: 12,
    borderRadius: ds.radii.pill,
    flexShrink: 0,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    background: ds.colors.pendingDot,
    color: ds.colors.activeBg,
    fontSize: 9,
    fontWeight: ds.typography.weights.bold,
    lineHeight: 1,
  } as CSSProperties,

  threadCardTop: {
    display: "flex",
    alignItems: "center",
    gap: ds.gaps.bar,
    minWidth: 0,
  } as CSSProperties,

  threadCardTitle: {
    flex: "1 1 auto",
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: ds.typography.sizes.menu,
    color: ds.colors.textMenu,
  } as CSSProperties,

  threadCardTitleActive: {
    color: ds.colors.textCurrentThread,
    fontWeight: ds.typography.weights.semibold,
  } as CSSProperties,

  threadCardTime: {
    flexShrink: 0,
    fontSize: ds.typography.sizes.tiny,
    color: ds.colors.textMuted,
    fontVariantNumeric: "tabular-nums",
  } as CSSProperties,

  threadCardMeta: {
    display: "flex",
    alignItems: "center",
    gap: ds.gaps.sm,
    minWidth: 0,
    paddingLeft: ds.typography.sizes.pill,
  } as CSSProperties,

  threadCardModel: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: ds.typography.sizes.badge,
    lineHeight: ds.typography.lineHeights.badge,
    color: ds.colors.textMuted,
  } as CSSProperties,

  threadCardActivity: {
    marginLeft: "auto",
    flexShrink: 0,
    fontSize: ds.typography.sizes.badge,
    lineHeight: ds.typography.lineHeights.badge,
    color: ds.colors.pendingDot,
    whiteSpace: "nowrap",
  } as CSSProperties,

  threadCardTitleUnread: {
    color: ds.colors.textCurrentThread,
    fontWeight: ds.typography.weights.semibold,
  } as CSSProperties,
};

// Dynamic style builders that need state / data values.
export const pillStyle = (opts: { active: boolean; dots?: boolean; color?: string | null; maxWidth?: number }): CSSProperties => {
  const base: CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: ds.gaps.bar,
    flexShrink: 0,
    maxWidth: opts.maxWidth ?? ds.sizes.pillMaxWidth,
    height: opts.active ? ds.sizes.pillActiveHeight : ds.sizes.pillHeight,
    boxSizing: "border-box",
    // Same padding/weight in active and idle state: switching tabs must not
    // change a pill's width (otherwise the strip jumps).
    padding: opts.dots
      ? opts.active
        ? ds.pill.paddingDotsActive
        : ds.pill.paddingDots
      : opts.active
        ? ds.pill.paddingPlainActive
        : ds.pill.paddingPlain,
    position: "relative",
    borderRadius: opts.active ? `${ds.sizes.tabRadius}px ${ds.sizes.tabRadius}px 0 0` : ds.radii.pill,
    alignSelf: opts.active ? "flex-end" : undefined,
    cursor: "pointer",
    fontSize: ds.typography.sizes.pill,
    lineHeight: ds.typography.lineHeights.pill,
    fontFamily: ds.typography.family,
    userSelect: "none",
    border: "1px solid transparent",
    background: opts.active ? ds.colors.activeBg : opts.color ?? ds.colors.neutralPill,
    color: opts.active ? ds.colors.activeText : opts.color ? ds.colors.pillText : ds.colors.pillTextMuted,
    fontWeight: ds.typography.weights.semibold,
    boxShadow: opts.active ? ds.shadows.pillActive : ds.shadows.none,
  };
  return base;
};

export const menuPopupStyle = (extra: CSSProperties): CSSProperties => ({
  ...style.popup,
  ...extra,
});

export const swatchStyle = (color: string, selected: boolean): CSSProperties => ({
  width: ds.sizes.swatchSize,
  height: ds.sizes.swatchSize,
  boxSizing: "border-box",
  padding: 0,
  borderRadius: ds.radii.pill,
  background: color,
  border: selected ? `2px solid ${ds.colors.activeText}` : `1px solid ${ds.colors.restoreBorder}`,
  cursor: "pointer",
  outline: "none",
  flexShrink: 0,
});

export const menuItemStyle = (active = false): CSSProperties => ({
  ...style.menuItem,
  ...(active ? { color: ds.colors.textCurrentThread, fontWeight: ds.typography.weights.semibold } : { fontWeight: ds.typography.weights.regular }),
  overflow: "hidden",
});

export const statusDotBase = (size: number): CSSProperties => ({
  position: "relative",
  width: size,
  height: size,
  borderRadius: ds.radii.pill,
  background: ds.colors.activeBg,
  flexShrink: 0,
  display: "inline-block",
});

export const pendingBadge = (size: number): CSSProperties => ({
  ...style.threadPending,
  width: size,
  height: size,
  fontSize: Math.max(7, Math.round(size * 0.68)),
});

export const dropLineShadow = (side: "before" | "after", active: boolean): string => {
  const line = `inset ${side === "after" ? "-2px" : "2px"} 0 0 ${ds.colors.dropLine}`;
  return active ? `${ds.shadows.pillActive}, ${line}` : line;
};

export const statusDotInner = (state: "idle" | "working" | "error" | "pending", size: number, onDark = false): CSSProperties | null => {
  const inner = size * (2 / 3);
  const common: CSSProperties = {
    position: "absolute",
    inset: (size - inner) / 2,
    width: inner,
    height: inner,
    borderRadius: ds.radii.pill,
  };
  if (state === "working") return { ...common, background: ds.colors.workingDot, boxShadow: `0 0 6px ${ds.colors.workingGlow}`, animation: ds.animations.pulse };
  if (state === "error") return { ...common, background: ds.colors.dangerText, boxShadow: `0 0 6px ${ds.colors.errorGlow}` };
  // Black idle dot vanishes on the black active tab — show a grey core there.
  if (onDark) return { ...common, background: ds.colors.idleDotOnDark };
  return null;
};

export const threadDotColor = (runtimeStatus?: string | null): string => {
  if (runtimeStatus === "error") return ds.colors.dangerText;
  if (runtimeStatus === "active" || runtimeStatus === "starting") return ds.colors.threadDotActive;
  return ds.colors.threadDotIdle;
};

// Hover interactions (colors/filters kept in the design system too).
type HoverTarget = { currentTarget: HTMLElement };
export const interactions = {
  pillEnter: (e: HoverTarget, active: boolean) => {
    if (!active) e.currentTarget.style.filter = ds.filters.pillHover;
  },
  pillLeave: (e: HoverTarget) => {
    e.currentTarget.style.filter = ds.filters.none;
  },
  menuItemEnter: (e: HoverTarget) => {
    e.currentTarget.style.background = ds.colors.hover;
  },
  menuItemLeave: (e: HoverTarget) => {
    e.currentTarget.style.background = ds.colors.transparent;
  },
  dangerItemEnter: (e: HoverTarget) => {
    e.currentTarget.style.background = ds.colors.dangerHover;
  },
  dangerItemLeave: (e: HoverTarget) => {
    e.currentTarget.style.background = ds.colors.transparent;
  },
  iconEnter: (e: HoverTarget) => {
    e.currentTarget.style.color = ds.colors.textIconHover;
  },
  iconLeave: (e: HoverTarget) => {
    e.currentTarget.style.color = ds.colors.textIcon;
  },
  dotsEnter: (e: HoverTarget) => {
    e.currentTarget.style.opacity = String(ds.opacity.dotsHover);
  },
  dotsLeave: (e: HoverTarget) => {
    e.currentTarget.style.opacity = String(ds.opacity.dots);
  },
};
