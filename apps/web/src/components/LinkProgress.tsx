/** 📊 A bar with its % - the copy, or the sessions. */
export function LinkProgress({ label, done, total }: { label: string; done: number; total: number }) {
  const pct = Math.max(0, Math.min(100, Math.floor((done / total) * 100)));
  return (
    <div className="device-link-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className="bulk-send-progress">
        <span>{label}</span>
        <b>
          <bdi dir="ltr">{pct}%</bdi> · <bdi dir="ltr">{done}/{total}</bdi>
        </b>
      </div>
      <div className="bulk-send-bar">
        <span style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
