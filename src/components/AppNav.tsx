"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Control room" },
  { href: "/fleet", label: "Fleet" },
  { href: "/benchmark", label: "Benchmark" },
  { href: "/docs", label: "Docs" },
];

export function AppNav() {
  const pathname = usePathname();
  return (
    <header className="shell" style={{ padding: "18px 0 8px" }}>
      <div
        className="panel"
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: 16,
          alignItems: "center",
          padding: "12px 16px",
          flexWrap: "wrap",
        }}
      >
        <Link href="/" style={{ textDecoration: "none", display: "flex", gap: 12, alignItems: "center" }}>
          <span
            aria-hidden
            style={{
              width: 36,
              height: 36,
              borderRadius: 12,
              background: "radial-gradient(circle at 30% 30%, #f0c27a, #d4924a 45%, #1f6f68)",
              boxShadow: "0 0 24px rgba(212,146,74,0.35)",
            }}
          />
          <span>
            <strong style={{ fontFamily: "var(--font-fraunces)", fontSize: 22, letterSpacing: "-0.03em" }}>GridPulse</strong>
            <div className="kicker">Cold chain under an unreliable grid</div>
          </span>
        </Link>
        <nav style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {LINKS.map((link) => {
            const active = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                className="badge"
                style={{
                  textDecoration: "none",
                  background: active ? "rgba(212,146,74,0.16)" : "transparent",
                  color: active ? "var(--copper-2)" : "var(--paper)",
                }}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
