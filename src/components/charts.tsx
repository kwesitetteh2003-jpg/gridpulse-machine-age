"use client";

import type { StepResult } from "@/lib/physics/types";

function pathFrom(values: number[], width: number, height: number, min: number, max: number): string {
  const span = Math.max(0.001, max - min);
  return values
    .map((value, index) => {
      const x = (index / Math.max(1, values.length - 1)) * width;
      const y = height - ((value - min) / span) * height;
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

export function ColdChart({ steps, cursor }: { steps: StepResult[]; cursor: number }) {
  const width = 640;
  const height = 180;
  const temps = steps.map((step) => step.coldRoomC);
  const min = Math.min(1.5, ...temps);
  const max = Math.max(8.5, ...temps);
  const yFor = (value: number) => height - ((value - min) / (max - min)) * height;
  const x = (cursor / Math.max(1, steps.length - 1)) * width;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" role="img" aria-label="Cold room temperature">
      <rect x="0" y={yFor(8)} width={width} height={Math.max(0, yFor(2) - yFor(8))} fill="rgba(94,224,208,0.08)" />
      <line x1="0" x2={width} y1={yFor(8)} y2={yFor(8)} stroke="#e25b3a" strokeDasharray="4 4" />
      <line x1="0" x2={width} y1={yFor(2)} y2={yFor(2)} stroke="#e25b3a" strokeDasharray="4 4" />
      <path d={pathFrom(temps, width, height, min, max)} fill="none" stroke="#5ee0d0" strokeWidth="2.4" />
      <line x1={x} x2={x} y1="0" y2={height} stroke="#f0c27a" strokeWidth="1.2" />
      <text x="8" y="14" fill="#9bb0b6" fontSize="11">
        8°C ceiling
      </text>
    </svg>
  );
}

export function PowerChart({ steps, cursor }: { steps: StepResult[]; cursor: number }) {
  const width = 640;
  const height = 180;
  const series = [
    { key: "pvKw", color: "#e8c36a" },
    { key: "gridKw", color: "#d4924a" },
    { key: "generatorKw", color: "#e25b3a" },
    { key: "demandKw", color: "#5ee0d0" },
  ] as const;
  const max = Math.max(
    1,
    ...steps.flatMap((step) => [step.pvKw, step.gridKw, step.generatorKw, step.demandKw, Math.abs(step.batteryKw)]),
  );
  const x = (cursor / Math.max(1, steps.length - 1)) * width;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" role="img" aria-label="Power flows">
      {series.map((item) => (
        <path
          key={item.key}
          d={pathFrom(
            steps.map((step) => step[item.key]),
            width,
            height,
            0,
            max,
          )}
          fill="none"
          stroke={item.color}
          strokeWidth="2"
        />
      ))}
      <line x1={x} x2={x} y1="0" y2={height} stroke="#f0c27a" strokeWidth="1.2" />
    </svg>
  );
}

export function SocChart({ steps, cursor }: { steps: StepResult[]; cursor: number }) {
  const width = 640;
  const height = 120;
  const x = (cursor / Math.max(1, steps.length - 1)) * width;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" role="img" aria-label="Battery state of charge">
      <path
        d={pathFrom(
          steps.map((step) => step.batterySoc * 100),
          width,
          height,
          0,
          100,
        )}
        fill="none"
        stroke="#f0c27a"
        strokeWidth="2.2"
      />
      <line x1={x} x2={x} y1="0" y2={height} stroke="#5ee0d0" strokeWidth="1.2" />
    </svg>
  );
}
