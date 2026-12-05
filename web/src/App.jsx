import React, { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import fs from "node:fs";
import * as api from "./api.js";
import WritesNotice from "./components/WritesNotice.jsx";
import ModeModal from "./mode-modal/ModeModal.jsx";
import { VerifyBadge } from "./components/VerifyMark.jsx";
import Audit from "./pages/Audit.jsx";
import Connections from "./pages/Connections.jsx";
import Diagram from "./pages/Diagram.jsx";
import Help from "./pages/Help.jsx";
import Explorer from "./pages/Explorer.jsx";
import { PresentBar, PresentProvider, usePresent } from "./present/Present.jsx";
import { applyFontSize } from "./top-menu/TopMenu.jsx";
import CompactTopMenu, { CompactNavigationContext, SheetDismissContext, useSheetPlacement } from "./components/CompactTopMenu.jsx";
import TalkTrackDialog from "./talk-track/TalkTrackDialog.jsx";
import talkMd from "../../docs/talk-track.md?raw";

const VERSION = (() => { try { return JSON.parse(fs.readFileSync(new URL("../../package.json", import.meta.url), "utf8")).version || null; } catch { return null; } })();

const MODE_LINES = {
  mock: "An in-process mock of the Privilege console API answers on this machine, and the sample tenant is illustrative, not a recording. Nothing leaves this machine, and write calls change only that in-memory sample.",
  real: "Owner-run: calls go to the console origin of the connection you use, with your saved API key and secret, and act on it. Writes stay off until you enable them per connection.",
};
const NAV = [["explorer", "Explorer"], ["connections", "Connections"], ["audit", "Audit"], ["diagram", "Diagram"]];
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* not remembered */ } },
};
const parseHash = () => { const [, page = "explorer", rest = ""] = window.location.hash.replace(/^#/, "").split("/"); return { page, rest: decodeURIComponent(rest) }; };
const labels = Object.fromEntries([...NAV, ["help", "Help"]]);
const POSTMAN = { repo: "curtismu7/privilege-api-explorer-LAB", slug: "privilege-api-explorer-lab" };

// The shared bar lacks a Postman sheet slot and its diagnostic is console-only. Keep this action out of Mock's zero-outbound tests by stubbing its browser request.
async function downloadPostman(say) {
  for (const suffix of ["postman_collection.json", "live.environment.example.json"]) {
    const file = `${POSTMAN.slug}.${suffix}`;
    const r = await fetch(`https://raw.githubusercontent.com/${POSTMAN.repo}/main/postman/${file}`);
    if (!r.ok) { say(`Postman download unavailable (HTTP ${r.status}).`); return; }
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement("a");
    a.href = url; a.download = file; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  }
  say("Postman collection and example variables downloaded.");
}

// Read once, then present the same shelf mark in the bar and the compact sheet.
function ModeControl({ mode, realAllowed, onChange, idPrefix = "", inSheet = false }) {
  return <div className={`seg mode-seg${inSheet ? " sheet-mode-switch" : ""}`} role="group" aria-label="Mode" aria-labelledby={!inSheet ? "mode-label" : undefined}>
    <button type="button" data-testid={`${idPrefix}mode-mock`} aria-pressed={mode === "mock"} title="Mock: the in-process sample console; zero outbound" onClick={() => onChange("mock")}>Mock</button>
    <button type="button" data-testid={`${idPrefix}mode-real`} aria-pressed={mode === "real"} aria-disabled={!realAllowed} aria-label={realAllowed ? "Real" : "Real (locked)"} title={realAllowed ? "Real: the owner-run console at the saved URL; writes are off until enabled" : "Real is refused: owner-run local opt-in only (PRIVILEGE_EXPLORER_MODE=real + loopback bind)"} onClick={() => onChange("real")}>Real{!realAllowed && " 🔒"}</button>
  </div>;
}

function HeaderExtras({ mode, realAllowed, onModeChange, say, verification }) {
  const { root, sheet } = useSheetPlacement();
  if (!sheet) return <span ref={root} className="shell-sheet-tools" />;
  return <span ref={root} className="shell-sheet-tools">
    <p className="shell-badge" data-mode={mode} data-testid="sheet-mode">Mode: {mode}</p>
    <ModeControl mode={mode} realAllowed={realAllowed} onChange={onModeChange} idPrefix="sheet-" inSheet />
    <button type="button" className="tbtn" aria-label="Postman" title="Download this lab's Postman collection and its variables file" data-testid="sheet-postman-download" onClick={() => downloadPostman(say)}>Postman</button>
    <span className="sheet-verify" data-testid="verify-mark"><VerifyBadge mark={verification} note={false} /></span>
  </span>;
}

function Navigation({ page, onSelect }) {
  const selected = NAV.some(([id]) => id === page) ? page : null;
  const current = selected ?? "explorer";
  const { root, sheet } = useSheetPlacement();
  const desktop = useContext(CompactNavigationContext);
  const dismiss = useContext(SheetDismissContext);
  const onKeyDown = (event, id) => {
    // Keep native Enter navigation in the browser, but make the sheet's dismissal and focus explicit.
    if (event.key === "Enter" && sheet) { event.preventDefault(); onSelect(id); dismiss?.(); return; }
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const i = NAV.findIndex(([key]) => key === id);
    const next = event.key === "Home" ? 0 : event.key === "End" ? NAV.length - 1 : (i + (event.key === "ArrowRight" ? 1 : -1) + NAV.length) % NAV.length;
    onSelect(NAV[next][0]);
    if (sheet) { dismiss?.(); return; }
    event.currentTarget.parentElement.querySelectorAll('[role="tab"]')[next]?.focus();
  };
  const idPrefix = sheet ? "sheet-" : "";
  return <nav ref={root} className={`shell-bar__nav${sheet ? " sheet-views" : ""}`} aria-label="Pages" aria-hidden={!sheet && !desktop ? true : undefined} inert={!sheet && !desktop ? "" : undefined}>
    <div role="tablist" aria-label="Pages">
      {NAV.map(([id, label]) => <a key={id} href={`#/${id}`} id={`${idPrefix}page-${id}`} data-testid={`${idPrefix}page-${id}`} role="tab" aria-selected={selected === id} aria-controls={selected === id ? `panel-${id}` : undefined} aria-current={current === id ? "page" : undefined} tabIndex={sheet ? 0 : desktop && current === id ? 0 : -1}
        onClick={(event) => { if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return; event.preventDefault(); onSelect(id); }} onKeyDown={(event) => onKeyDown(event, id)}>{label}</a>)}
    </div>
  </nav>;
}

export default function App() {
  return <PresentProvider><Shell /></PresentProvider>;
}

function Shell() {
  const { present, set: setPresent } = usePresent();
  const [talkOpen, setTalkOpen] = useState(false);
  const talkSteps = (() => {
    const steps = []; let n = 0;
    for (const line of talkMd.split("\n")) {
      const m = line.match(/^\d+\.\s+(?:"(.+?)"|\*\*(.+?)\.\*\*\s*(.*))$/);
      if (m) { n += 1; steps.push({ id: `s${n}`, title: (m[1] || m[2]).slice(0, 60), say: m[1] || m[3] }); }
    }
    return steps.length ? steps : [{ id: "s1", title: "Talk track", say: talkMd.slice(0, 600) }];
  })();
  const [fontStep, setFontStep] = useState(() => { const f = store.get("pae.font"); return ["S", "M", "L"].includes(f) ? f : "M"; });
  useEffect(() => { applyFontSize(fontStep); store.set("pae.font", fontStep); }, [fontStep]);
  const [route, setRoute] = useState(parseHash);
  const [conns, setConns] = useState([]);
  const [activeId, setActiveId] = useState(() => store.get("pae.active"));
  const [shelf, setShelf] = useState(null);
  const [tests, setTests] = useState({});
  const [testBusy, setTestBusy] = useState(null);
  const [msg, setMsg] = useState("");
  const [theme, setTheme] = useState(() => store.get("pae.theme") || "system");
  const [info, setInfo] = useState(null); // GET /api/info; null = not known yet
  const [mode, setModeState] = useState("mock");
  const [modeKnown, setModeKnown] = useState(false); // the server has answered /api/info (or a mode switch): until then the modal shows nothing
  const [refusal, setRefusal] = useState("");
  const [epoch, setEpoch] = useState(0); // bumped by Reset: remounts the page, so the form fields start over
  const say = useCallback((m) => setMsg(m), []);
  const realOk = Boolean(info?.real?.available);
  const verification = shelf?.demos?.find((demo) => demo.id === "privilege-api-explorer")?.verification;
  // The header toggle. Rule 19: the mode is server-side (POST /api/mode). Real is disabled with the server's reason
  // while the Real guards do not pass; a refused switch (409) is shown, and the page stays in Mock.
  const setMode = async (m) => {
    if (m === "real" && !realOk) {
      const why = info?.real?.needs?.length ? info.real.needs.join(" ") : "The server did not say Real is available.";
      setRefusal(`Real is refused${info?.real?.failed?.length ? ` (${info.real.failed.join(", ")})` : ""}. ${why} Nothing was sent; the page stays in Mock.`);
      return;
    }
    const r = await api.post("/api/mode", { source: m });
    if (!r.ok) { setRefusal(r.json?.message || "The mode switch was refused."); return; }
    setRefusal(""); setModeState(m); setModeKnown(true);
  };

  useEffect(() => {
    api.get("/api/info").then((r) => {
      const i = r.ok ? r.json : { real: { available: false, failed: ["unreachable"], needs: [] } };
      setInfo(i);
      if (r.ok && i.source === "real") setModeState("real"); // the server's mode wins on load
      if (r.ok) setModeKnown(true);
    });
  }, []);
  useEffect(() => { const f = () => setRoute(parseHash()); window.addEventListener("hashchange", f); return () => window.removeEventListener("hashchange", f); }, []);
  useEffect(() => { fetch("/api/shelf", { credentials: "same-origin", headers: { Accept: "application/json" } }).then((r) => (r.ok ? r.json() : null)).then(setShelf).catch(() => setShelf(null)); }, []);
  useEffect(() => { if (theme === "system") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = theme; store.set("pae.theme", theme); }, [theme]);

  const reload = useCallback(async () => { const r = await api.get("/api/connections"); if (r.ok) setConns(r.json.connections); return r.ok ? r.json.connections : []; }, []);
  const select = useCallback((id) => { setActiveId(id); store.set("pae.active", id); }, []);
  // The mode decides which saved connections the page works with: Mock uses the lab's own in-process mock console, Real
  // uses the real consoles (a loopback desktop console included). The server says which is which (`mock`, the same
  // criterion its mock_mode gate uses). Never the label: labels are free text.
  const modeConns = conns.filter((c) => (mode === "mock") === Boolean(c.mock));
  const active = modeConns.find((c) => c.id === activeId) || modeConns[0] || null;

  const runTest = useCallback(async (id) => {
    setTestBusy(id); say("Testing the credential…");
    const r = await api.post(`/api/connections/${id}/test`);
    const t = r.ok ? r.json : { ok: false, error: r.json?.error || "error", message: r.json?.message || "The test failed." };
    setTests((x) => ({ ...x, [id]: t }));
    setTestBusy(null);
    say(t.ok ? `Credential accepted (HTTP ${t.status}, ${t.ms} ms).` : `Connection check failed: ${t.message}`);
    reload();
  }, [reload, say]);

  useEffect(() => {
    (async () => {
      const list = await reload();
      if (!list.some((c) => c.id === store.get("pae.active"))) setActiveId(list[0]?.id ?? null);
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function reset() {
    const r = await api.post("/api/reset");
    setEpoch((n) => n + 1); setTests({});
    await reload();
    say(r.ok ? "Reset: audit history cleared, writes turned off, diagram restored. Saved connections kept." : "Reset failed: could not reach the server.");
  }

  const page = (() => {
    switch (route.page) {
      case "explorer": return <Explorer conn={active} />;
      case "connections": return <Connections mode={mode} conns={modeConns} activeId={active?.id ?? null} onSelect={select} reload={reload} tests={tests} testBusy={testBusy} runTest={runTest} say={say} />;
      case "audit": return <Audit />;
      case "diagram": return <Diagram theme={theme} />;
      case "help": return <Help />;
      default: return <Explorer conn={active} />;
    }
  })();

  return (
    <>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>Skip to content</a>
      <header className="shell-bar">
        <span className="shell-brand">
          <span className="shell-logo" aria-hidden="true">PA</span>
          <span className="shell-name">Privilege API Explorer LAB</span>
          <span className="shell-short-name">API Explorer</span>
          <span className={`shell-badge${mode === "real" ? " shell-badge--real" : ""}`} data-testid="mode" data-shell-mode={mode}>Mode: {mode}</span>
        </span>
        <CompactTopMenu
          extra={<VerifyBadge mark={verification} note={false} />}
          postman={{ repo: "curtismu7/privilege-api-explorer-LAB", slug: "privilege-api-explorer-lab" }}
          mode={{ value: mode, onChange: setMode, realAvailable: info ? realOk : null, realHint: info?.real?.needs?.length ? `Real is refused (${(info.real.failed ?? []).join(", ")}). ${info.real.needs.join(" ")}` : undefined }}
          theme={{ value: theme, onChange: setTheme }}
          fontSize={{ value: fontStep, onChange: setFontStep }}
          present={{ active: present, onToggle: () => setPresent(!present) }}
          talkTrack={{ active: talkOpen, onToggle: () => setTalkOpen((v) => !v) }}
          shelfUrl="https://local.ping-devops.com:8443/"
          help={{ href: "#/help", onClick: (e) => { e.preventDefault(); window.location.hash = "#/help"; } }}
          version={VERSION}
          onReset={reset}
        >
          <Navigation page={route.page} onSelect={(id) => { window.location.hash = `#/${id}`; }} />
          <span data-testid="shell-sheet-tools"><HeaderExtras mode={mode} realAllowed={realOk} onModeChange={setMode} say={say} verification={verification} /></span>
        </CompactTopMenu>
      </header>
      <PresentBar />
      <main id="main" tabIndex={-1} key={epoch} aria-label={labels[route.page] ?? "Privilege API Explorer"}>
        {refusal && <p className="notice" data-state="bad" role="alert" data-testid="refusal">{refusal}</p>}
        <div id={`panel-${route.page}`} role="tabpanel" aria-labelledby={`panel-${route.page}-label`}>
          {/* The name remains mounted after either optional navigation copy closes. */}
          <span id={`panel-${route.page}-label`} className="visually-hidden">{labels[route.page] ?? "Privilege API Explorer"}</span>
          <WritesNotice mode={mode} conn={active} />
          {page}
        </div>
        <TalkTrackDialog isOpen={talkOpen} onClose={() => setTalkOpen(false)} talk={talkSteps} />

      </main>
      <ModeModal mode={modeKnown ? mode : null} lines={MODE_LINES} storageKey="pae-mode" />
      <p className="visually-hidden" role="status" aria-live="polite" data-testid="live">{msg}</p>
      <footer className="foot">No accounts here: this app runs on your machine and holds your connections. The Privilege console's own refusals (401/403) are shown as-is; claims are marked UNVERIFIED where we have not verified them (docs/references.md).</footer>
    </>
  );
}
