"use client";

import { useState, useEffect } from "react";

const steps = [
  {
    title: "Point your camera at the wall",
    desc: "WallMapper uses your camera to detect walls and electrical fixtures — socket positions, switch boxes, and surface features.",
  },
  {
    title: "Tap to drop an anchor",
    desc: "Tap anywhere on the wall to place an anchor point. Anchors lock to the detected surface and stay put even as you move.",
  },
  {
    title: "Draw wires from any anchor",
    desc: "Start from an anchor and draw a wire to map your conduit runs or cable paths visually across the wall surface.",
  },
  {
    title: "Your wall is mapped",
    desc: "All anchors and wires persist in AR. Walk away and come back — your layout stays exactly where you left it.",
  },
];

// ── SVG scenes ────────────────────────────────────────────────────────────────

function Scene0() {
  return (
    <div style={{ width: "100%", height: "100%", position: "relative" }}>
      <img
        src="/image.png"
        alt="Point camera at wall"
        style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
        onError={e => { e.currentTarget.style.display = "none"; e.currentTarget.nextElementSibling.style.display = "block"; }}
      />
      {/* Fallback SVG */}
      <svg viewBox="0 0 640 260" xmlns="http://www.w3.org/2000/svg"
        style={{ display: "none", position: "absolute", top: 0, left: 0, width: "100%", height: "100%" }}>
        <rect width="640" height="260" fill="#0e0e0e" />
        <line x1="80" y1="0" x2="80" y2="260" stroke="#1a1a1a" strokeWidth="2" />
        <line x1="240" y1="0" x2="240" y2="260" stroke="#1a1a1a" strokeWidth="2" />
        <g transform="translate(120,100)">
          <rect width="48" height="48" rx="8" fill="#181818" stroke="#252525" strokeWidth="2" />
          <rect x="4" y="4" width="40" height="40" rx="4" fill="#1f1f1f" />
          <circle cx="24" cy="14" r="3.5" fill="#0e0e0e" />
          <circle cx="15" cy="30" r="3" fill="#0e0e0e" />
          <circle cx="33" cy="30" r="3" fill="#0e0e0e" />
        </g>
        <path d="M 280 130 L 420 70 L 420 190 Z" fill="url(#lightCone)" opacity="0.15" />
        <defs>
          <linearGradient id="lightCone" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#f0c040" stopOpacity="0" />
            <stop offset="100%" stopColor="#f0c040" stopOpacity="1" />
          </linearGradient>
        </defs>
        <g style={{ animation: "breathe 3s ease-in-out infinite" }} transform="translate(420,50)">
          <path d="M 120 220 L 70 80 Q 60 50 80 40 Q 100 30 110 50 L 140 220 Z" fill="#1a1a1a" />
          <circle cx="85" cy="20" r="18" fill="#222" />
          <path d="M 100 15 Q 110 15 105 5 Q 90 -5 75 5 Q 70 15 80 20 Z" fill="#f0c040" />
        </g>
      </svg>
    </div>
  );
}

function Scene1() {
  return (
    <svg viewBox="0 0 640 260" xmlns="http://www.w3.org/2000/svg" style={{ width: "100%", height: "100%" }}>
      <rect width="640" height="260" fill="#121212" />
      <g opacity="0.1">
        <line x1="0" y1="65" x2="640" y2="65" stroke="#fff" strokeWidth="1" />
        <line x1="0" y1="130" x2="640" y2="130" stroke="#fff" strokeWidth="1" />
        <line x1="0" y1="195" x2="640" y2="195" stroke="#fff" strokeWidth="1" />
        <line x1="160" y1="0" x2="160" y2="260" stroke="#fff" strokeWidth="1" />
        <line x1="320" y1="0" x2="320" y2="260" stroke="#fff" strokeWidth="1" />
        <line x1="480" y1="0" x2="480" y2="260" stroke="#fff" strokeWidth="1" />
      </g>
      <g transform="translate(100,60) scale(1.5)">
        <rect width="48" height="48" rx="8" fill="#181818" stroke="#252525" strokeWidth="2" />
        <rect x="4" y="4" width="40" height="40" rx="4" fill="#1f1f1f" />
        <circle cx="24" cy="14" r="3.5" fill="#0e0e0e" />
        <circle cx="15" cy="30" r="3" fill="#0e0e0e" />
        <circle cx="33" cy="30" r="3" fill="#0e0e0e" />
      </g>
      <defs>
        <linearGradient id="scan" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#4a90e2" stopOpacity="0" />
          <stop offset="95%" stopColor="#4a90e2" stopOpacity="0.8" />
          <stop offset="100%" stopColor="#4a90e2" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="640" height="120" fill="url(#scan)" opacity="0.15"
        style={{ animation: "scanline 3s linear infinite" }} />
      <path d="M 40 60 L 40 40 L 60 40" fill="none" stroke="#f0c040" strokeWidth="3" opacity="0.6" />
      <path d="M 600 60 L 600 40 L 580 40" fill="none" stroke="#f0c040" strokeWidth="3" opacity="0.6" />
      <path d="M 40 200 L 40 220 L 60 220" fill="none" stroke="#f0c040" strokeWidth="3" opacity="0.6" />
      <path d="M 600 200 L 600 220 L 580 220" fill="none" stroke="#f0c040" strokeWidth="3" opacity="0.6" />
      <g fill="#4a90e2">
        <circle cx="200" cy="80" r="1.5" style={{ animation: "twinkle 1s infinite alternate" }} />
        <circle cx="450" cy="120" r="1.5" style={{ animation: "twinkle 1.2s infinite alternate" }} />
        <circle cx="350" cy="180" r="1.5" style={{ animation: "twinkle 0.9s infinite alternate" }} />
        <circle cx="550" cy="90" r="1.5" style={{ animation: "twinkle 1.5s infinite alternate" }} />
        <circle cx="120" cy="200" r="1.5" style={{ animation: "twinkle 1.1s infinite alternate" }} />
      </g>
      <g transform="translate(320,130)">
        <circle cx="0" cy="0" r="0" fill="none" stroke="#f0c040"
          style={{ animation: "pulseRing 2s cubic-bezier(0.22,1,0.36,1) infinite" }} />
        <circle cx="0" cy="0" r="4" fill="#f0c040" />
        <circle cx="0" cy="0" r="12" fill="#f0c040" opacity="0.2" />
      </g>
      <g transform="translate(340,150)" style={{ animation: "popIn 0.5s cubic-bezier(0.22,1,0.36,1) forwards" }}>
        <circle cx="0" cy="0" r="14" fill="#ffffff" opacity="0.2" />
        <circle cx="0" cy="0" r="6" fill="#ffffff" opacity="0.8" />
      </g>
    </svg>
  );
}

function Scene2() {
  return (
    <svg viewBox="0 0 640 260" xmlns="http://www.w3.org/2000/svg" style={{ width: "100%", height: "100%" }}>
      <rect width="640" height="260" fill="#121212" />
      <g opacity="0.1">
        <line x1="0" y1="65" x2="640" y2="65" stroke="#fff" strokeWidth="1" />
        <line x1="0" y1="130" x2="640" y2="130" stroke="#fff" strokeWidth="1" />
        <line x1="0" y1="195" x2="640" y2="195" stroke="#fff" strokeWidth="1" />
        <line x1="160" y1="0" x2="160" y2="260" stroke="#fff" strokeWidth="1" />
        <line x1="320" y1="0" x2="320" y2="260" stroke="#fff" strokeWidth="1" />
        <line x1="480" y1="0" x2="480" y2="260" stroke="#fff" strokeWidth="1" />
      </g>
      <g transform="translate(100,60) scale(1.5)">
        <rect width="48" height="48" rx="8" fill="#181818" stroke="#252525" strokeWidth="2" />
        <rect x="4" y="4" width="40" height="40" rx="4" fill="#1f1f1f" />
        <circle cx="24" cy="14" r="3.5" fill="#0e0e0e" />
        <circle cx="15" cy="30" r="3" fill="#0e0e0e" />
        <circle cx="33" cy="30" r="3" fill="#0e0e0e" />
      </g>
      <path d="M 40 60 L 40 40 L 60 40" fill="none" stroke="#f0c040" strokeWidth="3" opacity="0.6" />
      <path d="M 600 60 L 600 40 L 580 40" fill="none" stroke="#f0c040" strokeWidth="3" opacity="0.6" />
      <path d="M 40 200 L 40 220 L 60 220" fill="none" stroke="#f0c040" strokeWidth="3" opacity="0.6" />
      <path d="M 600 200 L 600 220 L 580 220" fill="none" stroke="#f0c040" strokeWidth="3" opacity="0.6" />
      <g transform="translate(320,130)">
        <circle cx="0" cy="0" r="4" fill="#f0c040" />
      </g>
      <path d="M 320 130 L 320 60 L 500 60" fill="none" stroke="#f0c040" strokeWidth="4"
        strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1000" strokeDashoffset="1000"
        style={{ animation: "drawWire 1.5s cubic-bezier(0.22,1,0.36,1) forwards 0.2s" }} />
      <g style={{ animation: "popIn 0.4s cubic-bezier(0.22,1,0.36,1) forwards 1.7s", opacity: 0 }}>
        <circle cx="500" cy="60" r="3" fill="#fff" />
        <circle cx="500" cy="60" r="10" fill="none" stroke="#f0c040" strokeWidth="2" />
      </g>
    </svg>
  );
}

function Scene3() {
  return (
    <svg viewBox="0 0 640 260" xmlns="http://www.w3.org/2000/svg" style={{ width: "100%", height: "100%" }}>
      <rect width="640" height="260" fill="#121212" />
      <g opacity="0.05">
        <line x1="0" y1="65" x2="640" y2="65" stroke="#fff" strokeWidth="1" />
        <line x1="0" y1="130" x2="640" y2="130" stroke="#fff" strokeWidth="1" />
        <line x1="0" y1="195" x2="640" y2="195" stroke="#fff" strokeWidth="1" />
        <line x1="160" y1="0" x2="160" y2="260" stroke="#fff" strokeWidth="1" />
        <line x1="320" y1="0" x2="320" y2="260" stroke="#fff" strokeWidth="1" />
        <line x1="480" y1="0" x2="480" y2="260" stroke="#fff" strokeWidth="1" />
      </g>
      <g transform="translate(100,60) scale(1.5)">
        <rect width="48" height="48" rx="8" fill="#181818" stroke="#252525" strokeWidth="2" />
        <rect x="4" y="4" width="40" height="40" rx="4" fill="#1f1f1f" />
        <circle cx="24" cy="14" r="3.5" fill="#0e0e0e" />
        <circle cx="15" cy="30" r="3" fill="#0e0e0e" />
        <circle cx="33" cy="30" r="3" fill="#0e0e0e" />
      </g>
      <path d="M 40 60 L 40 40 L 60 40" fill="none" stroke="#f0c040" strokeWidth="3" opacity="0.6" />
      <path d="M 600 60 L 600 40 L 580 40" fill="none" stroke="#f0c040" strokeWidth="3" opacity="0.6" />
      <path d="M 40 200 L 40 220 L 60 220" fill="none" stroke="#f0c040" strokeWidth="3" opacity="0.6" />
      <path d="M 600 200 L 600 220 L 580 220" fill="none" stroke="#f0c040" strokeWidth="3" opacity="0.6" />
      <g style={{ animation: "glowPulse 2s infinite" }}>
        <circle cx="320" cy="130" r="4" fill="#f0c040" />
        <path d="M 320 130 L 320 60 L 500 60" fill="none" stroke="#f0c040" strokeWidth="4"
          strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="500" cy="60" r="4" fill="#f0c040" />
      </g>
      <defs>
        <clipPath id="safeZone">
          <rect x="80" y="40" width="480" height="180" />
        </clipPath>
      </defs>
      <g clipPath="url(#safeZone)">
        <g transform="translate(320,130)">
          <rect x="-4" y="-4" width="8" height="8" fill="#f0c040"
            style={{ "--dx": "-30px", "--dy": "-40px", animation: "confettiBurst 0.8s cubic-bezier(0.22,1,0.36,1) forwards" }} />
          <rect x="-4" y="-4" width="8" height="8" fill="#fff"
            style={{ "--dx": "40px", "--dy": "-30px", animation: "confettiBurst 0.8s cubic-bezier(0.22,1,0.36,1) forwards" }} />
          <circle cx="0" cy="0" r="4" fill="#f0c040"
            style={{ "--dx": "-20px", "--dy": "30px", animation: "confettiBurst 0.8s cubic-bezier(0.22,1,0.36,1) forwards" }} />
          <circle cx="0" cy="0" r="4" fill="#fff"
            style={{ "--dx": "30px", "--dy": "40px", animation: "confettiBurst 0.8s cubic-bezier(0.22,1,0.36,1) forwards" }} />
        </g>
        <g transform="translate(500,60)">
          <rect x="-4" y="-4" width="8" height="8" fill="#f0c040"
            style={{ "--dx": "-30px", "--dy": "-40px", animation: "confettiBurst 0.8s cubic-bezier(0.22,1,0.36,1) forwards 0.2s" }} />
          <rect x="-4" y="-4" width="8" height="8" fill="#fff"
            style={{ "--dx": "40px", "--dy": "-30px", animation: "confettiBurst 0.8s cubic-bezier(0.22,1,0.36,1) forwards 0.2s" }} />
          <circle cx="0" cy="0" r="4" fill="#f0c040"
            style={{ "--dx": "-20px", "--dy": "30px", animation: "confettiBurst 0.8s cubic-bezier(0.22,1,0.36,1) forwards 0.2s" }} />
        </g>
      </g>
      <g transform="translate(320,130)"
        style={{ animation: "popIn 0.6s cubic-bezier(0.34,1.56,0.64,1) forwards" }}>
        <circle cx="0" cy="0" r="28" fill="#f0c040" />
        <path d="M -10 2 L -4 8 L 12 -6" fill="none" stroke="#0e0e0e" strokeWidth="4"
          strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

const scenes = [Scene0, Scene1, Scene2, Scene3];

// ── Main component ─────────────────────────────────────────────────────────────

export default function WallMapperOnboarding({ onComplete }) {
  const [cur, setCur] = useState(0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setVisible(true), 100);
    return () => clearTimeout(t);
  }, [cur]);

  const goNext = () => {
    if (cur < steps.length - 1) {
      setVisible(false);
      setTimeout(() => setCur(c => c + 1), 80);
    } else {
      onComplete?.();
    }
  };

  const SceneComponent = scenes[cur];

  return (
    <>
      <style>{`
        @keyframes breathe { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-3px)} }
        @keyframes scanline { 0%{transform:translateY(-100%)} 100%{transform:translateY(300%)} }
        @keyframes pulseRing { 0%{r:0;opacity:1;stroke-width:3px} 100%{r:24px;opacity:0;stroke-width:0px} }
        @keyframes twinkle { 0%,100%{opacity:0.2} 50%{opacity:0.8} }
        @keyframes drawWire { from{stroke-dashoffset:1000} to{stroke-dashoffset:0} }
        @keyframes popIn { 0%{transform:scale(0);opacity:0} 70%{transform:scale(1.1);opacity:1} 100%{transform:scale(1);opacity:1} }
        @keyframes confettiBurst { 0%{transform:translate(0,0) scale(1);opacity:1} 100%{transform:translate(var(--dx),var(--dy)) scale(0);opacity:0} }
        @keyframes glowPulse { 0%,100%{filter:drop-shadow(0 0 4px rgba(240,192,64,0.4))} 50%{filter:drop-shadow(0 0 12px rgba(240,192,64,0.8))} }
      `}</style>

      <div style={{
        width: "100%", maxWidth: 640,
        background: "#0e0e0e", borderRadius: 20, overflow: "hidden",
        border: "1px solid #2a2a2a",
        fontFamily: "'DM Sans', system-ui, sans-serif",
        boxShadow: "0 20px 40px rgba(0,0,0,0.5)",
      }}>
        {/* Scene */}
        <div style={{ position: "relative", width: "100%", height: 260, background: "#0e0e0e", overflow: "hidden" }}>
          <SceneComponent key={cur} />
        </div>

        {/* Bottom panel */}
        <div style={{ padding: "20px 24px", borderTop: "1px solid #1f1f1f", background: "rgba(14,14,14,0.95)" }}>
          {/* Dots */}
          <div style={{ display: "flex", gap: 6, marginBottom: 14 }}>
            {steps.map((_, i) => (
              <div key={i} style={{
                width: 6, height: 6, borderRadius: "50%",
                background: i === cur ? "#f0c040" : i < cur ? "#555" : "#333",
                transform: i === cur ? "scale(1.3)" : "scale(1)",
                transition: "background 0.4s, transform 0.4s",
              }} />
            ))}
          </div>

          {/* Text */}
          <div style={{ minHeight: 56, marginBottom: 16 }}>
            <div style={{
              fontSize: 15, fontWeight: 600, color: "#f5f5f5", marginBottom: 4,
              opacity: visible ? 1 : 0,
              transform: visible ? "translateY(0)" : "translateY(8px)",
              transition: "opacity 0.4s, transform 0.4s",
            }}>
              {steps[cur].title}
            </div>
            <div style={{
              fontSize: 13, color: "#888", lineHeight: 1.6,
              opacity: visible ? 1 : 0,
              transform: visible ? "translateY(0)" : "translateY(8px)",
              transition: "opacity 0.4s 0.05s, transform 0.4s 0.05s",
            }}>
              {steps[cur].desc}
            </div>
          </div>

          {/* Footer */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            {cur < steps.length - 1 ? (
              <button onClick={onComplete} style={{
                background: "none", border: "none", color: "#555",
                fontSize: 12, cursor: "pointer", fontWeight: 500,
                fontFamily: "inherit", padding: 0,
              }}>
                Skip
              </button>
            ) : <span />}
            <button onClick={goNext} style={{
              background: "#f0c040", color: "#0e0e0e", border: "none",
              borderRadius: 12, fontSize: 13, fontWeight: 600,
              fontFamily: "inherit", padding: "10px 24px", cursor: "pointer",
              transition: "background 0.3s",
            }}>
              {cur === steps.length - 1 ? "Start mapping" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}