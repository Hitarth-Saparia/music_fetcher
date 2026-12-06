# `music_fetcher` Design Tokens

Extracted directly from the Google Stitch exports in `stitch_music_fetcher_app_ui/` (`music_fetcher_design_system.md` and `home`, `home_dark`, `playlist_preview`, `queue`, `library`, `settings`).

---

## 1. Color Palette

### Brand & Semantic Accents
| Token | Hex | Usage |
| :--- | :--- | :--- |
| `--sky-wave` | `#38BDF8` | WebGL wave primary stop & accent |
| `--sky-wave-start` | `#38BDF8` | Gradient wave start |
| `--sky-wave-end` | `#38BDF8` | Gradient wave end |
| `--sky-tint` | `#E0F2FE` | Light container tint |
| `--youtube-badge` | `#DC2626` | YouTube source indicator |
| `--spotify-badge` | `#15803D` | Spotify source indicator |

### Light Theme Tokens (`:root`)
| Token | Hex | CSS Variable |
| :--- | :--- | :--- |
| `primary` | `#000000` | `--mf-primary` |
| `on-primary` | `#FFFFFF` | `--mf-on-primary` |
| `primary-container` | `#38BDF8` | `--mf-primary-container` |
| `on-primary-container` | `#002B3D` | `--mf-on-primary-container` |
| `secondary` | `#456275` | `--mf-secondary` |
| `on-secondary` | `#FFFFFF` | `--mf-on-secondary` |
| `secondary-container` | `#E0F2FE` | `--mf-secondary-container` |
| `on-secondary-container` | `#004C6C` | `--mf-on-secondary-container` |
| `surface` | `#FFFFFF` | `--mf-surface` |
| `on-surface` | `#000000` | `--mf-on-surface` |
| `surface-variant` | `#F1F4F8` | `--mf-surface-variant` |
| `on-surface-variant` | `#43474B` | `--mf-on-surface-variant` |
| `outline` | `#6F7880` | `--mf-outline` |
| `outline-variant` | `#DBE4EC` | `--mf-outline-variant` |
| `error` | `#BA1A1A` | `--mf-error` |
| `on-error` | `#FFFFFF` | `--mf-on-error` |

### Dark Theme Tokens (`.dark`)
| Token | Hex | CSS Variable |
| :--- | :--- | :--- |
| `primary` | `#FFFFFF` | `--mf-primary` |
| `on-primary` | `#000000` | `--mf-on-primary` |
| `primary-container` | `#0B1220` | `--mf-primary-container` |
| `on-primary-container` | `#38BDF8` | `--mf-on-primary-container` |
| `secondary` | `#A8C8E0` | `--mf-secondary` |
| `on-secondary` | `#0B1220` | `--mf-on-secondary` |
| `secondary-container` | `#13263A` | `--mf-secondary-container` |
| `on-secondary-container` | `#E0F2FE` | `--mf-on-secondary-container` |
| `surface` | `#0B1220` | `--mf-surface` |
| `surface-navy` | `#0B1220` | `--mf-surface-navy` |
| `on-surface` | `#FFFFFF` | `--mf-on-surface` |
| `surface-variant` | `#121B2B` | `--mf-surface-variant` |
| `on-surface-variant` | `#B8C4D4` | `--mf-on-surface-variant` |
| `outline` | `#7A8699` | `--mf-outline` |
| `outline-variant` | `#263244` | `--mf-outline-variant` |
| `error` | `#FFB4AB` | `--mf-error` |
| `on-error` | `#690005` | `--mf-on-error` |

---

## 2. Typography

| Role | Font Family | Weights |
| :--- | :--- | :--- |
| `display` / `headline` / `title` / `body` / `label` | `Inter`, sans-serif | 400, 500, 600, 700, 800 |
| `mono` | `JetBrains Mono`, monospace | 500, 600 |

| Token | Size | Line Height | Letter Spacing | Weight |
| :--- | :--- | :--- | :--- | :--- |
| `display-lg` | `44px` | `48px` | `-2.2px` | `700` |
| `display-lg-mobile` | `32px` | `36px` | `-1.6px` | `700` |
| `headline-md` | `24px` | `28px` | `-1.2px` | `700` |
| `title-md` | `16px` | `22px` | `-0.25px` | `600` |
| `body-md` | `15px` | `22px` | `-0.1px` | `400` |
| `body-sm` | `13px` | `18px` | `0px` | `400` |
| `label-lg` | `14px` | `18px` | `-0.1px` | `600` |
| `label-md` | `12px` | `16px` | `0px` | `500` |
| `mono-sm` | `13px` | `18px` | `-0.3px` | `600` |

---

## 3. Spacing & Radii

### Spacing Grid (`4px` / `8px` base)
| Token | Value |
| :--- | :--- |
| `gutter-xs` | `4px` |
| `gutter-sm` | `8px` |
| `gutter-md` | `16px` |
| `gutter-lg` | `24px` |
| `gutter-xl` | `32px` |
| `section` | `40px` |
| `page-margin` | `24px` |

### Corner Radii
| Token | Value | Usage |
| :--- | :--- | :--- |
| `sm` | `8px` | Thumbnails, checkboxes |
| `DEFAULT` | `12px` | Inner chips / list rows |
| `md` | `16px` | Playlist cover (`96px`), row containers |
| `lg` | `20px` | Intermediate containers |
| `xl` | `24px` | Frosted-glass cards, mini player |
| `full` | `9999px` | Pill inputs, buttons, badges, switches |

---

## 4. Glassmorphism, Blur & Elevation

- **Light glass surface**: `rgba(255, 255, 255, 0.60)` (`bg-surface/60`), `backdrop-blur-xl` (`24px` blur), hairline border `rgba(255, 255, 255, 0.40)`, shadow `0 12px 36px -12px rgba(0, 0, 0, 0.08)` (icon pills/badges use `0 8px 24px -8px rgba(0, 0, 0, 0.08)`).
- **Dark glass surface**: `rgba(255, 255, 255, 0.10)` (`bg-on-surface/10`), `backdrop-blur-xl` (`24px` blur), hairline border `rgba(255, 255, 255, 0.15)`, shadow `0 16px 40px -12px rgba(0, 0, 0, 0.50)`. Dark bottom nav bar uses `rgba(11, 18, 32, 0.80)` with `border-t rgba(255, 255, 255, 0.10)`.

---

## 5. Motion Tokens

| Token | Duration | Delay | Timing Function |
| :--- | :--- | :--- | :--- |
| `state-change` | `120ms` | `0ms` | `ease-out` |
| `surface-enter` | `220ms` | `0ms` | `cubic-bezier(0.2, 0, 0, 1)` |

---

## 6. Design Ambiguities & Resolutions

1. **Primary black & glass shadow discrepancy (`music_fetcher_design_system.md` prose vs `code.html`)**:
   - Prose mentions `#09090B`, `border-white/80`, and `rgba(0, 76, 108, 0.12)`; all 6 Stitch HTML files use `#000000`, `border-light-surface/40`, and `rgba(0, 0, 0, 0.08)`.
   - **Resolution**: Followed the Stitch HTML tokens (`#000000`, `border-surface/40`, `rgba(0,0,0,0.08)`) via semantic CSS variables (`--mf-primary`, `--mf-glass-bg`, `--mf-glass-border`, `--mf-glass-shadow`) so light/dark switches work uniformly with zero hardcoded hex values in components.
2. **Icon set (Material Symbols in Stitch HTML vs `lucide-react` in requirements)**:
   - Stitch HTML uses `Material Symbols Outlined` ligatures; app requirements specify `lucide-react`.
   - **Resolution**: Mapped each Stitch glyph 1:1 to its closest `lucide-react` icon (`ClipboardPaste`, `Link2`, `AudioLines`, `PlayCircle`, `Folder`, `Home`, `ListMusic`, `Library`, `ArrowLeft`, `X`, `RefreshCw`, `Pause`, `Play`, `Share`, `Server`, `Sun`, `Moon`, `ArrowUpRight`, `Scale`, `Settings`) at matching pixel sizes (`14px`–`22px`).
3. **Settings navigation entry point**:
   - Stitch `Home`, `Queue`, and `Library` show a 3-tab bottom bar (`Home`, `Queue`, `Library`) and a top-right GitHub button, while `Settings` is a standalone page with a back button.
   - **Resolution**: Preserved the 3-tab bottom bar (`Home`, `Queue`, `Library`) and placed a matching circular glass **Settings** button in the top bar alongside the GitHub button so Settings is 1-tap reachable from all primary tabs.
4. **Playlist Preview / Queue / Library dark-mode styling**:
   - Only `home_dark` was exported in dark mode.
   - **Resolution**: Applied the exact `home_dark` token rules (`#0B1220` navy canvas, `bg-white/10` glass, `border-white/15`, `#FFFFFF` primary pills with `#000000` text, `#B8C4D4` secondary text, `#FFB4AB` / `#690005` error badges) consistently across all 5 screens via semantic CSS variables.
5. **`gradient-wave.tsx` literal newline in `join("\n")`**:
   - The provided snippet had a literal line break inside `.join("...")` in `getUniformDeclarations`.
   - **Resolution**: Escaped as `.join("\n")` so TypeScript compiles cleanly while keeping the component behavior and API unchanged.
