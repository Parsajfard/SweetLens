// Card icons drawn after the wireframe shapes (circle, diamond, arc, triangle)
const common = { viewBox: '0 0 24 24', 'aria-hidden': true, className: 'card-icon-svg' };
export const CircleIcon = () => (
  <svg {...common}><circle cx="12" cy="12" r="7.5" fill="none" stroke="#3f5e3f" strokeWidth="2.4" /></svg>
);
export const DiamondIcon = () => (
  <svg {...common}><rect x="6.5" y="6.5" width="11" height="11" transform="rotate(45 12 12)" fill="none" stroke="#3f5e3f" strokeWidth="2.4" /></svg>
);
export const ArcIcon = () => (
  <svg {...common}><path d="M18.5 9.5 A7.5 7.5 0 1 0 17 17.5" fill="none" stroke="#478a98" strokeWidth="2.6" strokeLinecap="round" /></svg>
);
export const TriangleIcon = () => (
  <svg {...common}><path d="M12 5 L19.5 18.5 H4.5 Z" fill="#3f5e3f" opacity="0.85" /><path d="M12 10.5 L15 16 H9 Z" fill="#f0eee4" /></svg>
);
export const DocIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="btn-icon"><path d="M6 3h8l4 4v14H6z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
);
export const ArrowLeftIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="btn-icon"><path d="M20 12H5m6-6-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
export const DownloadIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="btn-icon"><path d="M12 4v14m-6-6 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
