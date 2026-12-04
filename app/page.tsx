"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDownToLine, ArrowLeft, ArrowRight, Camera, Check, CircleHelp, Cloud, Expand, Leaf, LoaderCircle, MapPin, Orbit, Pause, Play, RotateCcw, Sparkles, Wind, X } from "lucide-react";
import type { WalkDirection } from "@/lib/point-cloud-walk";
import MemoryViewer, { type MemoryViewerHandle, type ModelData, type ViewMode } from "@/components/memory-viewer";
import { selectScents, type Dimension, type Overrides } from "@/lib/scent-selection";
import { useScentHardware } from "@/hooks/use-scent-hardware";

const seasons = [
  { name: "Spring", note: "new rain · green stems", glyph: "✦" },
  { name: "Summer", note: "warm stone · long light", glyph: "☼" },
  { name: "Autumn", note: "fallen leaves · amber air", glyph: "◒" },
  { name: "Winter", note: "cold glass · pale silence", glyph: "❄" },
];
const pages = ["Begin", "Season", "Place", "Scent", "Compose", "World"];
const walkPad: { direction: WalkDirection; label: string; arrow: string }[] = [
  { direction: "forward", label: "Move forward", arrow: "↑" },
  { direction: "left", label: "Move left", arrow: "←" },
  { direction: "backward", label: "Move backward", arrow: "↓" },
  { direction: "right", label: "Move right", arrow: "→" },
];
declare const __NOSTALGIA_PAGES_API_ENDPOINT__: string | null;
const generationEndpoint =
  typeof __NOSTALGIA_PAGES_API_ENDPOINT__ === "undefined" ? "/api/meshy" : __NOSTALGIA_PAGES_API_ENDPOINT__;
type Memory = { season: string; place: string; scent: string; details: string };
type Job = { id: string; memory: Memory };

const initialMemory: Memory = {
  season: "Autumn",
  place: "my grandparents’ garden beneath the old pear tree",
  scent: "wet soil, cedarwood and bruised pear leaves",
  details: "A narrow stone path, a weathered bench, low evening light and leaves gathering at the edge of the garden.",
};

const wait = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal.aborted) { reject(new DOMException("Aborted", "AbortError")); return; }
  const abort = () => { clearTimeout(timer); reject(new DOMException("Aborted", "AbortError")); };
  const timer = setTimeout(() => { signal.removeEventListener("abort", abort); resolve(); }, ms);
  signal.addEventListener("abort", abort, { once: true });
});

export default function Home() {
  const [page, setPage] = useState(0);
  const [memory, setMemory] = useState<Memory>(initialMemory);
  const [scentOverrides, setScentOverrides] = useState<Overrides>({});
  const [activeMemory, setActiveMemory] = useState<Memory>(initialMemory);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [status, setStatus] = useState("");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [job, setJob] = useState<Job | null>(null);
  const currentJob = useRef<Job | null>(null);
  const [model, setModel] = useState<ModelData | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [points, setPoints] = useState(0);
  const [rotate, setRotate] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>("orbit");
  const [reset, setReset] = useState(0);
  const [help, setHelp] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const viewerRef = useRef<HTMLDivElement>(null);
  const viewerApi = useRef<MemoryViewerHandle>(null);
  const hardware = useScentHardware();

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("nostalgia-meshy-job-v2");
      if (saved) {
        const restored = JSON.parse(saved) as Job;
        if (restored.id && restored.memory) { currentJob.current = restored; setJob(restored); }
      }
    } catch { sessionStorage.removeItem("nostalgia-meshy-job-v2"); }
    return () => abortRef.current?.abort();
  }, []);

  function go(next: number) {
    if (page === 5 && next !== 5) hardware.stop();
    setError("");
    setPage(Math.max(0, Math.min(pages.length - 1, next)));
  }

  function restart() {
    hardware.stop();
    abortRef.current?.abort();
    abortRef.current = null;
    running.current = false;
    setBusy(false);
    setModel(null);
    setLoaded(false);
    setPoints(0);
    setProgress(0);
    setStatus("");
    setError("");
    setScentOverrides({});
    setPage(1);
  }

  function updateMemoryField(field: "place" | "scent" | "details", value: string) {
    setMemory(previous => ({ ...previous, [field]: value }));
    const dimension: Dimension = field === "details" ? "time" : field;
    setScentOverrides(previous => {
      const next = { ...previous };
      delete next[dimension];
      return next;
    });
  }

  async function api(action: string, data: Record<string, unknown> = {}, signal?: AbortSignal) {
    const retryable = ["status", "model"].includes(action);
    let lastMessage = "The generation service could not be reached.";
    for (let attempt = 0; attempt < (retryable ? 3 : 1); attempt++) {
      try {
        const response = await fetch(generationEndpoint ?? "/api/meshy", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, ...data }),
          signal,
        });
        if (response.ok) return response;
        const body = await response.json().catch(() => ({})) as { error?: string };
        lastMessage = body.error || "Something interrupted the memory. Please try again.";
        if (!retryable || ![429, 502, 503, 504].includes(response.status) || attempt === 2) throw new Error(lastMessage);
      } catch (caught) {
        if (caught instanceof Error && caught.name === "AbortError") throw caught;
        lastMessage = caught instanceof Error ? caught.message : lastMessage;
        if (!retryable || attempt === 2) throw new Error(lastMessage);
      }
      await wait(900 * (attempt + 1), signal ?? new AbortController().signal);
    }
    throw new Error(lastMessage);
  }

  function rememberJob(value: Job | null) {
    currentJob.current = value;
    setJob(value);
    if (value) sessionStorage.setItem("nostalgia-meshy-job-v2", JSON.stringify(value));
    else sessionStorage.removeItem("nostalgia-meshy-job-v2");
  }

  async function generate(resume = false) {
    if (running.current) return;
    if (!memory.place.trim()) { setError("Write down the place you remember."); setPage(2); return; }
    if (!memory.scent.trim()) { setError("Describe what the air seemed to carry."); setPage(3); return; }
    const selected = scentPlan.channels.filter((channel): channel is number => channel !== null);
    if (!resume && hardware.connection === "ready" && selected.length !== 4) {
      setError("Choose one scent from each group before forming a memory with the ESP32.");
      return;
    }
    if (!generationEndpoint) {
      openStudy();
      if (hardware.connection === "ready") hardware.mix(selected);
      return;
    }
    running.current = true;
    setBusy(true);
    setLoaded(false);
    setModel(null);
    setError("");
    setPage(5);
    const abort = new AbortController();
    abortRef.current = abort;
    const started = Date.now();
    try {
      let active: Job;
      if (resume && currentJob.current) {
        active = currentJob.current;
        setActiveMemory(active.memory);
      } else {
        rememberJob(null);
        setProgress(3);
        setStatus("Connecting to the generation service…");
        if (hardware.connection === "ready") hardware.mix(selected);
        const created = await (await api("create", { ...memory, place: memory.place.trim(), scent: memory.scent.trim() }, abort.signal)).json() as { id: string };
        active = { id: created.id, memory: { ...memory } };
        if (abortRef.current !== abort) return;
        rememberJob(active);
        setActiveMemory(active.memory);
      }
      while (true) {
        if (Date.now() - started > 20 * 60 * 1000) throw new Error("This memory is taking longer than expected. Return later and resume the saved task.");
        const remote = await (await api("status", { taskId: active.id }, abort.signal)).json() as { status: string; progress: number };
        setStatus("Shaping the scene into a field of particles…");
        setProgress(Math.min(92, 8 + remote.progress * .84));
        if (["FAILED", "CANCELED", "EXPIRED"].includes(remote.status)) { rememberJob(null); throw new Error("The memory could not be formed. Try adjusting the description."); }
        if (remote.status === "SUCCEEDED") break;
        if (!["PENDING", "IN_PROGRESS"].includes(remote.status)) throw new Error("The generation service returned an unfamiliar task state.");
        await wait(4000, abort.signal);
      }
      setStatus("Gathering the finished model into particles…");
      setProgress(95);
      const result = await api("model", { taskId: active.id }, abort.signal);
      const blob = await result.blob();
      if (blob.size > 100 * 1024 * 1024) throw new Error("This model is too large to open in the browser.");
      const buffer = await blob.arrayBuffer();
      if (abort.signal.aborted) throw new DOMException("Aborted", "AbortError");
      setModel({ buffer, id: active.id });
    } catch (caught) {
      if (abortRef.current !== abort) return;
      hardware.stop();
      setError(caught instanceof Error && caught.name === "AbortError" ? "Waiting paused. Your Meshy task is saved here and can be resumed." : caught instanceof Error ? caught.message : "The memory could not be generated.");
      running.current = false;
      setBusy(false);
      setStatus("");
    }
  }

  function openStudy() {
    setModel(null); setLoaded(false); setActiveMemory(memory); setPoints(0); setError(""); setStatus("The point-cloud study is open."); setProgress(0); setReset(value => value + 1); setPage(5);
  }

  function showDemo() {
    if (busy) return;
    hardware.stop();
    openStudy();
  }

  function takePhoto() {
    const image = viewerApi.current?.capture();
    if (!image) { setError("The point-cloud image could not be captured in this browser."); return; }
    const link = document.createElement("a");
    link.href = image; link.download = `nostalgia-${activeMemory.season.toLowerCase()}-point-cloud.png`; link.click();
    setStatus("A still image of the point cloud has been saved.");
  }

  async function downloadPointCloud() {
    if (downloading) return;
    setDownloading(true);
    const blob = await viewerApi.current?.exportPointCloud();
    if (!blob) { setError("The point-cloud GLB could not be prepared in this browser."); setDownloading(false); return; }
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = `nostalgia-${activeMemory.season.toLowerCase()}-point-cloud.glb`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus("The coloured point-cloud GLB has been saved."); setDownloading(false);
  }

  const modelReady = (count: number) => {
    setPoints(count); setLoaded(true); setProgress(100); setStatus("The memory is open. Drag gently to look around."); setBusy(false); running.current = false; rememberJob(null);
  };
  const modelError = (message: string) => { hardware.stop(); setError(message); setBusy(false); running.current = false; };
  const quote = <>I remember <em>{memory.place || "somewhere I once knew"}</em> in <em>{memory.season}</em>. The air seemed to carry <em>{memory.scent || "a familiar scent"}</em>…</>;
  const scentPlan = selectScents(memory, scentOverrides);
  const scentOptions: { dimension: Dimension; label: string; first: string; second: string }[] = [
    { dimension: "place", label: "Place", first: "Indoor · 05", second: "Outdoor · 06" },
    { dimension: "scent", label: "Elements", first: "Natural · 07", second: "Artificial · 08" },
    { dimension: "time", label: "Time", first: "Day · 09", second: "Night · 10" },
  ];

  return <div className="nostalgia-shell">
    <div className="ambient-orb ambient-orb-one" aria-hidden="true" /><div className="ambient-orb ambient-orb-two" aria-hidden="true" /><div className="particle-field" aria-hidden="true" />
    <main className="experience-frame">
      <header className="experience-header">
        <button className="wordmark" type="button" onClick={() => go(0)} aria-label="Nostalgia Experience home"><span className="wordmark-icon"><Wind size={20} strokeWidth={1.35} /></span><span>NOSTALGIA <small>EXPERIENCE</small></span></button>
        <nav className="page-map" aria-label="Experience pages">{pages.map((name, index) => <button key={name} type="button" className={page === index ? "active" : page > index ? "visited" : ""} onClick={() => go(index)} aria-current={page === index ? "page" : undefined}><i>{String(index + 1).padStart(2, "0")}</i><span>{name}</span></button>)}</nav>
        <button className="guide-button" type="button" onClick={() => setHelp(true)}><CircleHelp size={16} /><span>Guide</span></button>
      </header>

      <section className={`page-stage page-${page}`}>
        {page === 0 && <div className="intro-layout page-enter">
          <div className="intro-copy"><p className="eyebrow">MEMORY / SCENT / POINT CLOUD</p><h1>Nostalgia<br />Experience</h1><p className="intro-deck">Translate a remembered place and its scent into an explorable field of coloured particles.</p><button className="primary-action wide" type="button" onClick={() => go(1)}>Begin the memory <ArrowRight size={18} /></button></div>
          <div className="intro-art" aria-hidden="true"><MemoryViewer ref={viewerApi} model={null} season={memory.season} rotate={true} reset={reset} onReady={() => {}} onError={() => {}} /><div className="intro-art-label"><span>LIVE POINT STUDY</span><strong>Fragments gather<br />before language.</strong></div></div>
        </div>}

        {page === 1 && <div className="choice-layout page-enter">
          <div className="page-intro"><span className="large-index">01</span><p className="step-label">Season</p><h2>When did this memory live?</h2><p>Begin with the quality of the air and light. Choose the season that feels closest.</p></div>
          <div className="season-cards">{seasons.map(item => <button key={item.name} type="button" className={memory.season === item.name ? "selected" : ""} onClick={() => setMemory({ ...memory, season: item.name })}><span className="season-glyph">{item.glyph}</span><span><strong>{item.name}</strong><small>{item.note}</small></span><i>{memory.season === item.name ? <Check size={16} /> : <ArrowRight size={16} />}</i></button>)}</div>
        </div>}

        {page === 2 && <div className="editorial-layout page-enter">
          <div className="page-intro"><span className="large-index">02</span><p className="step-label">Place</p><h2>Where does it return?</h2><p>Name one location. A room, a path, a shoreline, or somewhere that no longer exists.</p></div>
          <div className="writing-card"><MapPin size={28} strokeWidth={1.2} /><label htmlFor="place">The place I remember is…</label><textarea id="place" rows={3} maxLength={120} value={memory.place} placeholder="my grandmother’s kitchen during a summer rainstorm" onChange={event => updateMemoryField("place", event.target.value)} autoFocus /><div className="input-meta"><span>Keep it specific and visual.</span><span>{memory.place.length} / 120</span></div></div>
        </div>}

        {page === 3 && <div className="editorial-layout scent-page page-enter">
          <div className="page-intro"><span className="large-index">03</span><p className="step-label">Scent</p><h2>What does the air carry?</h2><p>Write what you actually smell in your own words. There are no preset answers.</p></div>
          <div className="writing-card scent-card"><Wind size={30} strokeWidth={1.15} /><label htmlFor="scent">The air seems to carry…</label><textarea id="scent" rows={3} maxLength={160} value={memory.scent} placeholder="orange peel, warm bread and rain on the window" onChange={event => updateMemoryField("scent", event.target.value)} autoFocus /><div className="input-meta"><span>Texture, temperature and distance can all be part of a scent.</span><span>{memory.scent.length} / 160</span></div></div>
        </div>}

        {page === 4 && <div className="compose-layout page-enter">
          <div className="compose-copy"><span className="large-index">04</span><p className="step-label">Compose</p><h2>Give the memory one last detail.</h2><label htmlFor="details">Light, objects, sound or atmosphere <span>optional</span></label><textarea id="details" rows={4} maxLength={500} value={memory.details} placeholder="A room, an object, a sound, the quality of the light…" onChange={event => updateMemoryField("details", event.target.value)} /><span className="character-count">{memory.details.length} / 500</span></div>
          <div className="memory-review">
            <p className="step-label">YOUR MEMORY FORMULA</p>
            <blockquote><span>“</span><p>{quote}</p></blockquote>
            <p className="step-label">SCENT MIX</p>
            <p className="scent-note">{memory.season} · channel {scentPlan.channels[0] ?? "?"}</p>
            <div className="scent-options">
              {scentOptions.map(item => <fieldset key={item.dimension}>
                <legend>{item.label} {scentOverrides[item.dimension] ? "· selected" : scentPlan.selections[item.dimension] ? "· detected" : "· choose one"}</legend>
                {(["first", "second"] as const).map(choice => <button type="button" key={choice}
                  aria-pressed={scentPlan.selections[item.dimension] === choice}
                  onClick={() => setScentOverrides(previous => ({ ...previous, [item.dimension]: choice }))}>
                  {item[choice]}
                </button>)}
              </fieldset>)}
            </div>
            <div className="scent-hardware">
              <button type="button" disabled={busy || hardware.connection === "opening"}
                onClick={() => hardware.connection === "ready" ? hardware.disconnect() : hardware.connect()}>
                {hardware.connection === "ready" ? "Disconnect ESP32" : hardware.connection === "opening" ? "Working…" : "Connect ESP32 via USB"}
              </button>
              <p aria-live="polite">{hardware.message || "Optional · plug in the scent controller to release the mix."}</p>
            </div>
            {error && <p className="error-message"><CircleHelp size={15} />{error}</p>}
            {!generationEndpoint && <p className="scent-note">This edition uses the example point cloud. Live generation requires a Meshy server.</p>}
            <button className="primary-action" disabled={busy || hardware.connection === "opening"} onClick={() => generate()}>
              <Sparkles size={18} />{generationEndpoint ? "Form the memory" : "Open point-cloud study"}<ArrowRight size={17} />
            </button>
          </div>
        </div>}

        {page === 5 && <div className="world-layout page-enter" ref={viewerRef}>
          <div className="world-copy">
            <p className="step-label">05 / POINT-CLOUD WORLD</p>
            <h2>{loaded ? "Your memory, held in particles." : "A garden held in quiet light."}</h2>
            <p>{loaded ? activeMemory.place : "A live study while your own memory waits to form."}</p>
            <div className="world-status" aria-live="polite">
              {error ? <p className="error-message"><CircleHelp size={15} />{error}</p> : <p><Cloud size={15} />{status || "Each region carries a muted colour of its own."}</p>}
              {hardware.message && <p><Wind size={15} />{hardware.message}</p>}
            </div>
            <div className="world-side-actions">
              <button type="button" onClick={restart}><RotateCcw size={15} />Start over</button>
              {generationEndpoint && job && !busy && <button type="button" onClick={() => generate(true)}><RotateCcw size={15} />Resume saved task</button>}
              <button type="button" onClick={() => go(4)}><ArrowLeft size={15} />Edit memory</button>
              <button type="button" onClick={showDemo}><Leaf size={15} />Open study</button>
            </div>
          </div>
          <div className={`viewer-stage viewer-${viewMode}`}>
            <div className="viewer-toolbar">
              <span><Orbit size={14} /><span>{loaded ? `${points.toLocaleString()} luminous points` : "Live point-cloud study"}</span></span>
              <div className="viewer-tools">
                <div className="view-switch" role="group" aria-label="Camera view">
                  <button type="button" aria-pressed={viewMode === "orbit"} onClick={() => setViewMode("orbit")}>Overview</button>
                  <button type="button" aria-pressed={viewMode === "walk"} onClick={() => setViewMode("walk")}>Walk inside</button>
                </div>
                {viewMode === "orbit" && <button type="button" aria-label={rotate ? "Pause rotation" : "Play rotation"} onClick={() => setRotate(!rotate)}>{rotate ? <Pause size={15} /> : <Play size={15} />}</button>}
                <button type="button" aria-label={viewMode === "walk" ? "Return to entrance" : "Reset view"} onClick={() => {
                  setReset(value => value + 1);
                  if (viewMode === "walk") viewerRef.current?.querySelector<HTMLElement>(".three-mount")?.focus({ preventScroll: true });
                }}><RotateCcw size={15} /></button>
                <button type="button" aria-label="Enter fullscreen" onClick={() => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else viewerRef.current?.requestFullscreen().catch(() => setError("Fullscreen is not available in this browser.")); }}><Expand size={16} /></button>
              </div>
            </div>
            <MemoryViewer ref={viewerApi} model={model} season={activeMemory.season} rotate={rotate} reset={reset} mode={viewMode} onReady={modelReady} onError={modelError} />
            {viewMode === "walk" && !busy && <div className="walk-controls">
              <p>WASD / arrows to move <span>·</span> Drag to look</p>
              <div className="walk-pad" role="group" aria-label="Movement">
                {walkPad.map(({ direction, label, arrow }) => <button key={direction} type="button" data-direction={direction} aria-label={label}
                  onPointerDown={event => {
                    event.preventDefault();
                    event.currentTarget.setPointerCapture(event.pointerId);
                    viewerApi.current?.setMovement(direction, true);
                  }}
                  onLostPointerCapture={() => viewerApi.current?.setMovement(direction, false)}
                  onKeyDown={event => {
                    if (event.code === "Space" || event.code === "Enter") {
                      event.preventDefault();
                      viewerApi.current?.setMovement(direction, true);
                    }
                  }}
                  onKeyUp={event => {
                    if (event.code === "Space" || event.code === "Enter") viewerApi.current?.setMovement(direction, false);
                  }}
                  onBlur={() => viewerApi.current?.setMovement(direction, false)}
                >{arrow}</button>)}
              </div>
            </div>}
            <div className="viewer-caption"><span className="caption-icon"><Leaf size={17} /></span><div><h3>{loaded ? activeMemory.place : `${activeMemory.season} · Memory study`}</h3><p>{loaded ? activeMemory.scent : "Wet leaves, cedarwood and the quiet after rain."}</p></div></div>
            {busy && <div className="generation-overlay"><div className="orbital-loader"><span /><span /><Leaf size={26} /></div><p className="step-label">THE MEMORY IS FORMING</p><h3>{status}</h3><div className="progress-track"><span style={{ width: `${Math.max(progress, 3)}%` }} /></div><div className="progress-meta"><span>{progress < 92 ? "Meshy / Structure" : "Browser / Point cloud"}</span><strong>{Math.round(progress)}%</strong></div><button type="button" onClick={() => abortRef.current?.abort()}>Pause and return later</button></div>}
            <div className="viewer-file-actions"><button type="button" onClick={takePhoto}><Camera size={16} />Photograph</button><button type="button" disabled={downloading || busy} onClick={downloadPointCloud}>{downloading ? <LoaderCircle size={16} className="spin" /> : <ArrowDownToLine size={16} />}Download GLB</button></div>
          </div>
        </div>}
      </section>

      {page > 0 && page < 5 && <footer className="page-controls"><button type="button" onClick={() => go(page - 1)}><ArrowLeft size={16} />Back</button><span>{String(page).padStart(2, "0")} <i /> 05</span><button className="next" type="button" onClick={() => { if (page === 2 && !memory.place.trim()) { setError("Write down the place you remember."); return; } if (page === 3 && !memory.scent.trim()) { setError("Describe what the air seemed to carry."); return; } go(page + 1); }}>Continue<ArrowRight size={16} /></button></footer>}
      {error && page > 0 && page < 4 && <p className="floating-error"><CircleHelp size={14} />{error}</p>}
    </main>

    {help && <div className="modal-backdrop" onClick={() => setHelp(false)}><section className="help-dialog" role="dialog" aria-modal="true" aria-labelledby="help-title" onClick={event => event.stopPropagation()}><button className="close-dialog" aria-label="Close guide" onClick={() => setHelp(false)}><X size={19} /></button><p className="step-label">A SMALL GUIDE</p><h2 id="help-title">Six clear pages, one remembered place.</h2><ol><li><strong>Choose the season.</strong><p>Begin with light and temperature.</p></li><li><strong>Name the place.</strong><p>Give the memory somewhere to gather.</p></li><li><strong>Write the scent.</strong><p>This is always your own free description.</p></li><li><strong>Form and keep it.</strong><p>Generate, explore, photograph, or download the coloured point cloud.</p></li></ol></section></div>}
  </div>;
}
