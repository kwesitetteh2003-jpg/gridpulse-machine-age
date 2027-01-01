"use client";

import type { StepResult } from "@/lib/physics/types";

function Node({
  x,
  y,
  label,
  value,
  accent,
}: {
  x: number;
  y: number;
  label: string;
  value: string;
  accent: string;
}) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="-62" y="-28" width="124" height="56" rx="14" fill="#10242c" stroke={accent} />
      <text textAnchor="middle" y="-4" fill="#9bb0b6" fontSize="10" letterSpacing="1.4">
        {label}
      </text>
      <text textAnchor="middle" y="16" fill="#f4efe4" fontSize="13" fontFamily="IBM Plex Mono, monospace">
        {value}
      </text>
    </g>
  );
}

function MobileNode({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <div
      style={{
        border: `1px solid ${accent}`,
        borderRadius: 14,
        padding: "10px 12px",
        background: "#10242c",
      }}
    >
      <div className="kicker">{label}</div>
      <div className="mono" style={{ fontSize: 16, marginTop: 4 }}>
        {value}
      </div>
    </div>
  );
}

export function PowerCanvas({ step }: { step: StepResult | null }) {
  const pv = step?.pvKw ?? 0;
  const grid = step?.gridKw ?? 0;
  const gen = step?.generatorKw ?? 0;
  const batt = step?.batterySoc ?? 0;
  const cold = step?.coldRoomC ?? 0;
  const demand = step?.demandKw ?? 0;
  const gridUp = step?.gridAvailable ?? true;

  return (
    <>
      <div className="topology-mobile" style={{ margin: "12px 0 16px" }}>
        <MobileNode label="Solar PV" value={`${pv.toFixed(2)} kW`} accent="#e8c36a" />
        <MobileNode label={gridUp ? "Grid up" : "Grid down"} value={`${grid.toFixed(2)} kW`} accent={gridUp ? "#d4924a" : "#e25b3a"} />
        <MobileNode label="Clinic load" value={`${demand.toFixed(2)} kW`} accent="#f4efe4" />
        <MobileNode label="LiFePO4" value={`${(batt * 100).toFixed(0)}%`} accent="#f0c27a" />
        <MobileNode label="Vaccine room" value={`${cold.toFixed(2)} °C`} accent={cold > 8 || cold < 2 ? "#e25b3a" : "#5ee0d0"} />
        <MobileNode label="Diesel gen" value={`${gen.toFixed(2)} kW`} accent="#e25b3a" />
      </div>
      <svg className="topology-desktop" viewBox="0 0 720 280" width="100%" role="img" aria-label="Live power topology">
        <defs>
          <linearGradient id="bus" x1="0" x2="1">
            <stop offset="0%" stopColor="#d4924a" />
            <stop offset="100%" stopColor="#5ee0d0" />
          </linearGradient>
        </defs>
        <path d="M120 70 H600" stroke="url(#bus)" strokeWidth="3" opacity="0.8" />
        <path d="M360 70 V150" stroke="#5ee0d0" strokeWidth="3" opacity={step?.compressorOn ? 1 : 0.35} />
        <path d="M200 70 V150" stroke="#f0c27a" strokeWidth="3" opacity={Math.abs(step?.batteryKw ?? 0) > 0.05 ? 1 : 0.3} />
        <path d="M520 70 V150" stroke="#e25b3a" strokeWidth="3" opacity={gen > 0.05 ? 1 : 0.25} />
        <Node x={120} y={70} label="SOLAR PV" value={`${pv.toFixed(2)} kW`} accent="#e8c36a" />
        <Node x={280} y={70} label={gridUp ? "GRID UP" : "GRID DOWN"} value={`${grid.toFixed(2)} kW`} accent={gridUp ? "#d4924a" : "#e25b3a"} />
        <Node x={440} y={70} label="CLINIC LOAD" value={`${demand.toFixed(2)} kW`} accent="#f4efe4" />
        <Node x={600} y={70} label="INVERTER BUS" value={step ? step.timeLabel : "--:--"} accent="#5ee0d0" />
        <Node x={200} y={190} label="LIFEPO4" value={`${(batt * 100).toFixed(0)}%`} accent="#f0c27a" />
        <Node x={360} y={190} label="VACCINE ROOM" value={`${cold.toFixed(2)} °C`} accent={cold > 8 || cold < 2 ? "#e25b3a" : "#5ee0d0"} />
        <Node x={520} y={190} label="DIESEL GEN" value={`${gen.toFixed(2)} kW`} accent="#e25b3a" />
      </svg>
    </>
  );
}
