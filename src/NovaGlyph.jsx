/* NovaGlyph: Nova's small chrome mark (2026-12-22).
   The mark this replaces was one dark circle cut by one
   horizontal gold bar, drawn on 2026-11-01 for the drop form
   that retired the next day. It stayed in the sidebar, the
   mobile tab bar, and the Desk panel long after the figure
   came back, and the owner named it on 2026-12-22: the line
   thing for Nova is still there. It is gone.

   What stands here now is her head at chrome size, cut from
   the same approved figure in NovaFigure.jsx: the skin tone
   head, the deeper gill tone in three filaments a side, the
   gold glasses, and the ink eyes and mouth, in the figure's
   own values (#CC7A75, #B06068, #c89a3a, #2A1A12). No bar,
   no circle body, nothing that reads as a line with a name
   under it. At 20 to 30px the head, gills, and glasses are
   the three shapes that survive, so those are the three
   shapes drawn, bold enough to read at tab size.

   This mark is chrome only. Where she speaks, her figure
   renders at every size now (NovaRive.jsx); the mark never
   stands in for her there. Nothing here animates. */

export function NovaGlyph({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" data-nova-mark="head" style={{ display: "block", flexShrink: 0 }}>
      {/* Gills: three filaments a side, behind the head. */}
      <g fill="#B06068" stroke="#2A1A12" strokeWidth="0.7" strokeLinejoin="round">
        <path d="M6.2 8.6 C4.4 6.8 3.2 4.8 2.9 2.8 C4.7 3.4 6.1 4.8 6.8 6.8 Z" />
        <path d="M5.6 11 C3.6 10.2 1.9 8.8 1.1 6.9 C3 6.9 4.7 7.8 5.9 9.4 Z" />
        <path d="M5.8 13.6 C3.9 13.6 2.2 12.9 1 11.6 C2.8 10.9 4.6 11.2 6 12.2 Z" />
        <path d="M17.8 8.6 C19.6 6.8 20.8 4.8 21.1 2.8 C19.3 3.4 17.9 4.8 17.2 6.8 Z" />
        <path d="M18.4 11 C20.4 10.2 22.1 8.8 22.9 6.9 C21 6.9 19.3 7.8 18.1 9.4 Z" />
        <path d="M18.2 13.6 C20.1 13.6 21.8 12.9 23 11.6 C21.2 10.9 19.4 11.2 18 12.2 Z" />
      </g>
      {/* Her head. */}
      <ellipse cx="12" cy="12.6" rx="7.4" ry="6.9" fill="#CC7A75" stroke="#2A1A12" strokeWidth="0.8" />
      {/* Eyes and mouth, ink on skin. */}
      <circle cx="8.5" cy="12.3" r="0.95" fill="#2A1A12" />
      <circle cx="15.5" cy="12.3" r="0.95" fill="#2A1A12" />
      <path d="M10.7 15.9 Q12 16.7 13.3 15.9" fill="none" stroke="#2A1A12" strokeWidth="0.75" strokeLinecap="round" />
      {/* The gold glasses, the one gold she wears. */}
      <g fill="none" stroke="#c89a3a" strokeWidth="1.35" strokeLinejoin="round" strokeLinecap="round">
        <rect x="5.7" y="9.7" width="5.3" height="4.9" rx="1.3" />
        <rect x="13" y="9.7" width="5.3" height="4.9" rx="1.3" />
        <path d="M11 11.3 Q12 10.7 13 11.3" />
      </g>
    </svg>
  );
}
