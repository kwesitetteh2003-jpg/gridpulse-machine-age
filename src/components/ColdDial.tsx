"use client";

export function ColdDial({ tempC }: { tempC: number }) {
  const clamped = Math.max(0, Math.min(12, tempC));
  const angle = -120 + (clamped / 12) * 240;
  const safe = tempC >= 2 && tempC <= 8;
  return (
    <div style={{ display: "grid", placeItems: "center" }}>
      <svg viewBox="0 0 220 160" width="100%" style={{ maxWidth: 260 }} role="img" aria-label="Cold room dial">
        <path d="M30 130 A80 80 0 1 1 190 130" fill="none" stroke="rgba(243,234,215,0.12)" strokeWidth="14" />
        <path d="M58 78 A80 80 0 0 1 162 78" fill="none" stroke="#5ee0d0" strokeWidth="14" />
        <g transform={`rotate(${angle} 110 110)`}>
          <line x1="110" y1="110" x2="110" y2="46" stroke={safe ? "#f0c27a" : "#e25b3a"} strokeWidth="3" />
        </g>
        <circle cx="110" cy="110" r="6" fill="#f0c27a" />
        <text x="110" y="148" textAnchor="middle" fill="#f4efe4" fontSize="22" fontFamily="Fraunces, serif">
          {tempC.toFixed(2)}°C
        </text>
      </svg>
      <div className="badge" style={{ color: safe ? "var(--vaccine)" : "var(--ember)" }}>
        {safe ? "Inside 2–8°C envelope" : "Cold-chain envelope breached"}
      </div>
    </div>
  );
}
