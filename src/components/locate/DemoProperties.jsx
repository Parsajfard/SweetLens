import { DEMO_LOTS } from '../../config.js';

// One-click demo lots (from config.js), styled like the frames' outline button
export default function DemoProperties({ onSelect, disabled }) {
  return (
    <div className="demo-properties">
      <p className="demo-label">Demo properties</p>
      <div className="demo-row">
        {DEMO_LOTS.map((d) => (
          <button key={d.number} type="button" className="btn btn-outline demo-btn" disabled={disabled} onClick={() => onSelect(d.number)}>
            <span className="demo-lot">{d.number}</span>
            <span className="demo-place">{d.place}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
