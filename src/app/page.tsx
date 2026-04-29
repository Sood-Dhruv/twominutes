"use client";

import { useEffect, useRef, useState } from "react";
import { loadCV } from "@/lib/cv";
import { startCamera, getCameras } from "@/lib/cam";
import { startVision, resetVisionState, getEdgeWarning } from "@/lib/vision";
import { addAnchor, getAnchors, setAnchors, setAnchorLabel, clearAnchors } from "@/lib/anchors";
import {
  startWire, extendWire, endWire, clearWires, undoLastWire,
  getWires, getWireWorldPoints, setWireLabel, setWireColor,
  exportSession, parseImportedSession, restoreSession,
} from "@/lib/wires";
import WallMapperOnboarding from "@/components/onboarding";

type Mode = "anchor" | "wire";
type UIState = "normal" | "labelWire" | "labelAnchor" | "exportChooseAnchor" | "importTap" | "exportNaming";

const WIRE_COLORS = ["#FF3B30", "#FF9500", "#34C759", "#007AFF", "#AF52DE"];

function formatCameraLabel(label: string, index: number): string {
  if (!label) return `Camera ${index + 1}`;
  const l = label.toLowerCase();
  if (l.includes("front") || l.includes("facetime")) return "Front";
  if (l.includes("ultra wide") || l.includes("ultrawide")) return "Ultra Wide";
  if (l.includes("telephoto")) return "Telephoto";
  if (l.includes("wide") || l.includes("back") || l.includes("rear") || l.includes("environment")) return "Main";
  if (l.includes("facing back")) return "Main";
  if (l.includes("facing front")) return "Front";
  return label.length > 20 ? `Camera ${index + 1}` : label;
}

export default function Page() {
  const videoRef   = useRef<HTMLVideoElement>(null);
  const canvasRef  = useRef<HTMLCanvasElement>(null);
  const glowRef    = useRef<HTMLDivElement>(null);   // edge glow overlay

  // ── Onboarding ─────────────────────────────────────────────────────────────
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [onboardingChecked, setOnboardingChecked] = useState(false);

  useEffect(() => {
    const alreadyOnboarded = localStorage.getItem("wm_onboarded") === "1";
    setShowOnboarding(!alreadyOnboarded);
    setOnboardingChecked(true);
  }, []);

  const handleOnboardingComplete = () => {
    localStorage.setItem("wm_onboarded", "1");
    setShowOnboarding(false);
  };

  // ── AR state ───────────────────────────────────────────────────────────────
  const [status, setStatus]         = useState("Initializing...");
  const [cams, setCams]             = useState<MediaDeviceInfo[]>([]);
  const [camId, setCamId]           = useState<string | null>(null);
  const [mode, setMode]             = useState<Mode>("wire");
  const [wireCount, setWireCount]   = useState(0);
  const [anchorCount, setAnchorCount] = useState(0);
  const [noAnchorHint, setNoAnchorHint] = useState(false);

  const [uiState, setUiState]               = useState<UIState>("normal");
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null);
  const [selectedAnchorIdx, setSelectedAnchorIdx] = useState<number | null>(null);
  const [labelInput, setLabelInput]         = useState("");
  const [sessionLabel, setSessionLabel]     = useState("");
  const [pendingSession, setPendingSession] = useState<any>(null);
  const [exportAnchorIdx, setExportAnchorIdx] = useState<number | null>(null);

  const startedRef  = useRef(false);
  const drawingRef  = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── Boot ───────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!onboardingChecked || showOnboarding) return;

    const boot = async () => {
      if (startedRef.current) return;
      startedRef.current = true;
      try {
        setStatus("Loading OpenCV...");
        await loadCV();

        const video = videoRef.current!;
        setStatus("Starting camera...");
        const { deviceId: startedDeviceId } = await startCamera(video);

        setStatus("Fetching cameras...");
        const devices = await getCameras();
        setCams(devices);

        const matched = devices.find(d => d.deviceId === startedDeviceId);
        setCamId(matched?.deviceId ?? devices[0]?.deviceId ?? null);

        setStatus("Starting AR...");
        startVision(video, canvasRef.current!);
        setStatus("Ready");
      } catch (err) {
        console.error(err);
        setStatus("Camera error — reload page");
      }
    };
    boot();
  }, [onboardingChecked, showOnboarding]);

  // ── Edge glow loop ─────────────────────────────────────────────────────────
  // Runs independently of React render cycle — direct DOM mutation for perf.
  useEffect(() => {
    if (!onboardingChecked || showOnboarding) return;
    let rafId: number;

    const RED   = "rgba(255, 40, 40, 0.72)";
    const NONE  = "transparent";
    const SIZE  = "60px";

    function glowLoop() {
      const el = glowRef.current;
      if (el) {
        const w = getEdgeWarning();
        // Build box-shadow on each active edge only
        const shadows: string[] = [];
        if (w.top)    shadows.push(`inset 0 ${SIZE} ${SIZE} -20px ${RED}`);
        if (w.bottom) shadows.push(`inset 0 -${SIZE} ${SIZE} -20px ${RED}`);
        if (w.left)   shadows.push(`inset ${SIZE} 0 ${SIZE} -20px ${RED}`);
        if (w.right)  shadows.push(`inset -${SIZE} 0 ${SIZE} -20px ${RED}`);
        el.style.boxShadow = shadows.length ? shadows.join(", ") : "none";

        // Warning text — show if any edge is active
        const any = w.top || w.bottom || w.left || w.right;
        el.dataset.warn = any ? "1" : "0";
      }
      rafId = requestAnimationFrame(glowLoop);
    }

    rafId = requestAnimationFrame(glowLoop);
    return () => cancelAnimationFrame(rafId);
  }, [onboardingChecked, showOnboarding]);

  if (!onboardingChecked) return null;
  if (showOnboarding) {
    return (
      <main style={{
        position: "fixed", inset: 0, background: "#181818",
        display: "flex", alignItems: "center", justifyContent: "center",
        padding: "1.5rem",
      }}>
        <WallMapperOnboarding onComplete={handleOnboardingComplete} />
      </main>
    );
  }

  // ── Handlers ───────────────────────────────────────────────────────────────
  const handleSwitchCamera = async (id: string) => {
    if (id === camId) return;
    const prevId = camId;
    setCamId(id);
    setStatus("Switching camera...");
    try {
      resetVisionState();
      const video = videoRef.current!;
      await startCamera(video, id);
      startVision(video, canvasRef.current!);
      setStatus("Ready");
    } catch (err) {
      setStatus("Camera switch failed");
      setCamId(prevId);
    }
  };

  const handleClearAll = () => {
    clearWires();
    clearAnchors();
    setWireCount(0);
    setAnchorCount(0);
  };

  const toCanvasCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left) * (canvas.width / rect.width),
      y: (clientY - rect.top)  * (canvas.height / rect.height),
    };
  };

  const hitTestAnchor = (clientX: number, clientY: number, threshold = 44) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const anchors = getAnchors();
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      const ax = a.wx / scaleX + rect.left;
      const ay = a.wy / scaleY + rect.top;
      if (Math.hypot(clientX - ax, clientY - ay) < threshold) return i;
    }
    return null;
  };

  const hitTestWire = (clientX: number, clientY: number, threshold = 24) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    for (const wire of getWires()) {
      const pts = getWireWorldPoints(wire);
      const mid = pts[Math.floor(pts.length / 2)];
      if (!mid) continue;
      const wx = mid.wx / scaleX + rect.left;
      const wy = mid.wy / scaleY + rect.top;
      if (Math.hypot(clientX - wx, clientY - wy) < threshold) return wire.id;
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);

    if (uiState === "importTap") {
      const { x, y } = toCanvasCoords(e.clientX, e.clientY);
      const result = restoreSession(pendingSession, x, y);
      setAnchors(result.anchors);
      setWireCount(getWires().length);
      setAnchorCount(result.anchors.length);
      setPendingSession(null);
      setUiState("normal");
      setStatus("Session restored!");
      setTimeout(() => setStatus("Ready"), 2000);
      return;
    }

    if (uiState === "exportChooseAnchor") {
      const anchorIdx = hitTestAnchor(e.clientX, e.clientY);
      if (anchorIdx !== null) {
        setExportAnchorIdx(anchorIdx);
        setUiState("exportNaming");
      }
      return;
    }

    if (uiState !== "normal") return;

    if (mode === "anchor") {
      const anchorIdx = hitTestAnchor(e.clientX, e.clientY);
      if (anchorIdx !== null) {
        setSelectedAnchorIdx(anchorIdx);
        setLabelInput(getAnchors()[anchorIdx].label);
        setUiState("labelAnchor");
        return;
      }
      const { x, y } = toCanvasCoords(e.clientX, e.clientY);
      addAnchor(x, y);
      setAnchorCount(c => c + 1);
      return;
    }

    const wireId = hitTestWire(e.clientX, e.clientY);
    if (wireId) {
      const wire = getWires().find(w => w.id === wireId);
      setSelectedWireId(wireId);
      setLabelInput(wire?.label ?? "");
      setUiState("labelWire");
      return;
    }

    const { x, y } = toCanvasCoords(e.clientX, e.clientY);
    const started = startWire(x, y);
    if (!started) {
      setNoAnchorHint(true);
      setTimeout(() => setNoAnchorHint(false), 2500);
      return;
    }
    drawingRef.current = true;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode !== "wire" || !drawingRef.current) return;
    const { x, y } = toCanvasCoords(e.clientX, e.clientY);
    extendWire(x, y);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode === "wire" && drawingRef.current) {
      const { x, y } = toCanvasCoords(e.clientX, e.clientY);
      extendWire(x, y);
      endWire();
      drawingRef.current = false;
      setWireCount(c => c + 1);
    }
  };

  const handlePointerCancel = () => {
    if (drawingRef.current) { endWire(); drawingRef.current = false; }
  };

  const handleExportStart = () => {
    if (getAnchors().length === 0) {
      alert("Place at least one labeled anchor on a fixed landmark before exporting.");
      return;
    }
    if (getWires().length === 0) {
      alert("Draw at least one wire before exporting.");
      return;
    }
    setUiState("exportChooseAnchor");
  };

  const handleExportFinalize = () => {
    if (exportAnchorIdx === null) return;
    try {
      const anchors = getAnchors();
      const json = exportSession(anchors, exportAnchorIdx, sessionLabel || "My Session");
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `wallmapper-${(sessionLabel || "session").replace(/\s+/g, "-")}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setUiState("normal");
      setExportAnchorIdx(null);
      setSessionLabel("");
    } catch (e) {
      alert("Export failed: " + e);
    }
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const json = ev.target?.result as string;
      const session = parseImportedSession(json);
      if (!session) { alert("Invalid session file."); return; }
      setPendingSession(session);
      setUiState("importTap");
      setStatus("Tap the reference point on your wall");
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const hintText = noAnchorHint
    ? "📍 Place an anchor first before drawing wires"
    : mode === "wire"
      ? "Drag to draw • Tap wire midpoint to label"
      : "Tap to place • Tap anchor to label it";

  return (
    <main style={styles.root}>
      <div style={styles.status}>{status}</div>

      <video ref={videoRef} autoPlay playsInline muted style={styles.video} />

      <canvas
        ref={canvasRef}
        style={{
          ...styles.canvas,
          cursor: uiState === "importTap" || uiState === "exportChooseAnchor"
            ? "crosshair" : "default",
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
      />

      {/* Edge glow + warning overlay — mutated directly by rAF loop */}
      <div ref={glowRef} style={styles.glowOverlay}>
        <div style={styles.glowWarningText} aria-hidden="true" />
      </div>

      {cams.length > 1 && uiState === "normal" && (
        <select
          style={styles.camSelect}
          value={camId ?? ""}
          onChange={e => handleSwitchCamera(e.target.value)}
        >
          {cams.map((c, i) => (
            <option key={c.deviceId} value={c.deviceId}>
              {formatCameraLabel(c.label, i)}
            </option>
          ))}
        </select>
      )}

      {uiState === "normal" && (
        <div style={styles.toolbarWrapper}>
          <div style={styles.hint}>{hintText}</div>
          <div style={styles.toolbar}>
            <div style={styles.modeGroup}>
              <button
                style={{ ...styles.modeBtn, ...(mode === "wire" ? styles.modeBtnActive : {}) }}
                onClick={() => setMode("wire")}>✏️ Wire</button>
              <button
                style={{ ...styles.modeBtn, ...(mode === "anchor" ? styles.modeBtnActive : {}) }}
                onClick={() => setMode("anchor")}>📍 Anchor</button>
            </div>
            <div style={styles.actionGroup}>
              <button style={styles.actionBtn}
                onClick={() => { undoLastWire(); setWireCount(c => Math.max(0, c - 1)); }}
                disabled={wireCount === 0}>↩</button>
              <button
                style={styles.actionBtn}
                onClick={handleClearAll}
                disabled={wireCount === 0 && anchorCount === 0}>🗑</button>
              <button style={styles.actionBtn} onClick={handleExportStart}
                disabled={wireCount === 0}>⬆️</button>
              <button style={styles.actionBtn}
                onClick={() => fileInputRef.current?.click()}>⬇️</button>
            </div>
          </div>
        </div>
      )}

      {uiState === "labelWire" && selectedWireId && (
        <div style={styles.modal}>
          <div style={styles.modalBox}>
            <div style={styles.modalTitle}>Label this wire</div>
            <input style={styles.modalInput} value={labelInput}
              onChange={e => setLabelInput(e.target.value)}
              placeholder='e.g. "220V", "Cat6 Ethernet"' autoFocus />
            <div style={styles.modalTitle}>Color</div>
            <div style={styles.colorRow}>
              {WIRE_COLORS.map(c => (
                <div key={c} style={{
                  ...styles.colorSwatch, background: c,
                  border: getWires().find(w => w.id === selectedWireId)?.color === c
                    ? "3px solid white" : "3px solid transparent"
                }} onClick={() => setWireColor(selectedWireId, c)} />
              ))}
            </div>
            <div style={styles.modalBtns}>
              <button style={styles.modalBtn} onClick={() => {
                setWireLabel(selectedWireId, labelInput);
                setUiState("normal");
              }}>Save</button>
              <button style={{ ...styles.modalBtn, ...styles.modalBtnSecondary }}
                onClick={() => setUiState("normal")}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {uiState === "labelAnchor" && selectedAnchorIdx !== null && (
        <div style={styles.modal}>
          <div style={styles.modalBox}>
            <div style={styles.modalTitle}>Label this anchor</div>
            <div style={styles.modalSub}>
              Use a recognizable name — you'll tap this exact spot when reimporting
            </div>
            <input style={styles.modalInput} value={labelInput}
              onChange={e => setLabelInput(e.target.value)}
              placeholder='e.g. "AC Plug", "Light Switch"' autoFocus />
            <div style={styles.modalBtns}>
              <button style={styles.modalBtn} onClick={() => {
                setAnchorLabel(selectedAnchorIdx, labelInput);
                setUiState("normal");
              }}>Save</button>
              <button style={{ ...styles.modalBtn, ...styles.modalBtnSecondary }}
                onClick={() => setUiState("normal")}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {uiState === "exportChooseAnchor" && (
        <div style={styles.topBanner}>
          <span>📍 Tap the anchor to use as your reference point</span>
          <button style={styles.bannerBtn} onClick={() => setUiState("normal")}>Cancel</button>
        </div>
      )}

      {uiState === "exportNaming" && (
        <div style={styles.modal}>
          <div style={styles.modalBox}>
            <div style={styles.modalTitle}>Name this session</div>
            <div style={styles.modalSub}>
              Reference: <b style={{ color: "white" }}>
                {getAnchors()[exportAnchorIdx!]?.label || `Anchor ${exportAnchorIdx}`}
              </b>
            </div>
            <input style={styles.modalInput} value={sessionLabel}
              onChange={e => setSessionLabel(e.target.value)}
              placeholder='e.g. "Living Room AC Wall"' autoFocus />
            <div style={styles.modalBtns}>
              <button style={styles.modalBtn} onClick={handleExportFinalize}>⬆️ Download</button>
              <button style={{ ...styles.modalBtn, ...styles.modalBtnSecondary }}
                onClick={() => setUiState("normal")}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {uiState === "importTap" && (
        <div style={styles.topBanner}>
          <span>
            👆 Tap exactly on: <b>
              {pendingSession?.anchors[pendingSession?.referenceAnchorIndex]?.label || "reference point"}
            </b>
          </span>
          <button style={styles.bannerBtn} onClick={() => {
            setUiState("normal");
            setPendingSession(null);
            setStatus("Ready");
          }}>Cancel</button>
        </div>
      )}

      <input ref={fileInputRef} type="file" accept=".json"
        style={{ display: "none" }} onChange={handleImport} />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  root: {
    position: "fixed", inset: 0, background: "black",
    userSelect: "none", WebkitUserSelect: "none",
  },
  video: {
    position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover",
  },
  canvas: {
    position: "absolute", inset: 0, width: "100%", height: "100%",
    background: "transparent", touchAction: "none",
  },
  glowOverlay: {
    position: "absolute", inset: 0, zIndex: 15,
    pointerEvents: "none",
    borderRadius: 0,
    transition: "box-shadow 0.15s ease",
  },
  glowWarningText: {
    // Handled via dataset.warn in the rAF loop — CSS content trick
    display: "none",
  },
  status: {
    position: "absolute", top: 12, left: 12, color: "lime",
    fontFamily: "monospace", fontSize: 12, zIndex: 20,
    background: "rgba(0,0,0,0.4)", padding: "2px 8px", borderRadius: 4,
  },
  camSelect: {
    position: "absolute", top: 12, right: 12, zIndex: 20,
    background: "rgba(0,0,0,0.6)", color: "white",
    border: "1px solid rgba(255,255,255,0.3)", borderRadius: 6,
    padding: "4px 8px", fontSize: 13,
  },
  toolbarWrapper: {
    position: "absolute", bottom: 24, left: "50%",
    transform: "translateX(-50%)", zIndex: 20,
    display: "flex", flexDirection: "column", alignItems: "center",
    gap: 6, maxWidth: "95vw", width: "max-content",
  },
  hint: {
    color: "rgba(255,255,255,0.55)", fontSize: 12,
    fontFamily: "system-ui, sans-serif", pointerEvents: "none",
    whiteSpace: "nowrap", textAlign: "center",
    background: "rgba(0,0,0,0.35)", padding: "3px 10px", borderRadius: 6,
  },
  toolbar: {
    display: "flex", gap: 10, alignItems: "center",
    background: "rgba(0,0,0,0.55)", backdropFilter: "blur(8px)",
    borderRadius: 16, padding: "10px 16px",
    border: "1px solid rgba(255,255,255,0.15)",
    flexWrap: "wrap", justifyContent: "center",
  },
  modeGroup: { display: "flex", gap: 6 },
  modeBtn: {
    background: "rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.7)",
    border: "1px solid rgba(255,255,255,0.2)", borderRadius: 10,
    padding: "10px 16px", fontSize: 15, cursor: "pointer",
    fontFamily: "system-ui, sans-serif",
  },
  modeBtnActive: {
    background: "rgba(0,150,255,0.4)", color: "white",
    border: "1px solid rgba(0,150,255,0.7)",
  },
  actionGroup: {
    display: "flex", gap: 6,
    borderLeft: "1px solid rgba(255,255,255,0.15)", paddingLeft: 10,
  },
  actionBtn: {
    background: "rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.7)",
    border: "1px solid rgba(255,255,255,0.15)", borderRadius: 10,
    padding: "10px 14px", fontSize: 15, cursor: "pointer",
    fontFamily: "system-ui, sans-serif",
  },
  modal: {
    position: "absolute", inset: 0, zIndex: 50,
    display: "flex", alignItems: "center", justifyContent: "center",
    background: "rgba(0,0,0,0.65)", backdropFilter: "blur(6px)",
  },
  modalBox: {
    background: "#1c1c1e", border: "1px solid rgba(255,255,255,0.15)",
    borderRadius: 18, padding: 24, width: 320, maxWidth: "92vw",
    display: "flex", flexDirection: "column", gap: 14,
  },
  modalTitle: { color: "white", fontFamily: "system-ui, sans-serif", fontSize: 17, fontWeight: 600 },
  modalSub: { color: "rgba(255,255,255,0.45)", fontFamily: "system-ui, sans-serif", fontSize: 13 },
  modalInput: {
    background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.2)",
    borderRadius: 10, padding: "12px 14px", color: "white",
    fontFamily: "system-ui, sans-serif", fontSize: 15, outline: "none",
  },
  modalBtns: { display: "flex", gap: 10 },
  modalBtn: {
    flex: 1, background: "rgba(0,150,255,0.4)", color: "white",
    border: "1px solid rgba(0,150,255,0.6)", borderRadius: 12,
    padding: "12px", fontSize: 15, cursor: "pointer",
    fontFamily: "system-ui, sans-serif",
  },
  modalBtnSecondary: {
    background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.15)",
    color: "rgba(255,255,255,0.7)",
  },
  colorRow: { display: "flex", gap: 12, flexWrap: "wrap" },
  colorSwatch: { width: 34, height: 34, borderRadius: "50%", cursor: "pointer" },
  topBanner: {
    position: "absolute", top: 0, left: 0, right: 0, zIndex: 30,
    background: "rgba(0,0,0,0.8)", backdropFilter: "blur(8px)",
    padding: "16px", display: "flex", alignItems: "center",
    justifyContent: "space-between", gap: 12,
    color: "rgba(255,255,255,0.85)", fontFamily: "system-ui, sans-serif",
    fontSize: 14, borderBottom: "1px solid rgba(255,255,255,0.12)",
  },
  bannerBtn: {
    background: "rgba(255,255,255,0.1)", color: "white",
    border: "1px solid rgba(255,255,255,0.2)", borderRadius: 8,
    padding: "8px 16px", fontSize: 14, cursor: "pointer",
    fontFamily: "system-ui, sans-serif", whiteSpace: "nowrap",
  },
};