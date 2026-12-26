"use client";

import {
  ArrowRight, Box, ChevronDown, Download, Image, Info, Layers2, LoaderCircle,
  MessageCircle, RotateCcw, Sofa, Sparkles, X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { categories, demoImage, demos, type Category } from "@/lib/demo";
import { isImageType, placementLimit } from "@/lib/image-limits";
import { Comparison } from "./comparison";
import { Upload, type Photo } from "./upload";

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
type Result = { url: string; before: string; filename: string; file: File };
const firstSplit = 46;
const demoReadyAt = 5600;
const demoStages = [
  { at: 0, percent: 0, text: "Analysing room dimensions..." },
  { at: 1350, percent: 24, text: "Identifying furniture design..." },
  { at: 2750, percent: 49, text: "Adjusting perspective and lighting..." },
  { at: 4200, percent: 75, text: "Rendering visualization..." },
  { at: demoReadyAt, percent: 100, text: "Preview ready!" },
];

export function Studio() {
  const [mode, setMode] = useState<"demo" | "live">("demo");
  const [demo, setDemo] = useState(demos[0]);
  const [demoStep, setDemoStep] = useState<number | "idle" | "ready">("idle");
  const [category, setCategory] = useState<Category>("Sofa");
  const [placement, setPlacement] = useState("");
  const [room, setRoom] = useState<Photo>();
  const [product, setProduct] = useState<Photo>();
  const [result, setResult] = useState<Result>();
  const [split, setSplit] = useState(firstSplit);
  const [checking, setChecking] = useState(false);
  const [roomPreparing, setRoomPreparing] = useState(false);
  const [productPreparing, setProductPreparing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [modeMessage, setModeMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt>();
  const activeRequest = useRef(false);
  const statusRequest = useRef(false);
  const stage = useRef<HTMLElement>(null);
  const setup = useRef<HTMLElement>(null);
  const shareDialog = useRef<HTMLDialogElement>(null);
  const sharing = useRef(false);

  const isDemo = mode === "demo";
  const demoStatus = isDemo && typeof demoStep === "number" ? demoStages[demoStep] : undefined;
  const demoRunning = Boolean(demoStatus);
  const previewAvailable = isDemo ? demoStep === "ready" : Boolean(result);
  const busy = generating || demoRunning;
  const demoRoom = demoImage(demo.id, "before");
  const preparing = roomPreparing || productPreparing;
  const download = isDemo
    ? previewAvailable ? { url: demoImage(demo.id, "after"), filename: `roomvision-${demo.id}-demo.webp` } : undefined
    : result;
  const ready = Boolean(room && product && !preparing && !generating);

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("demo");
    const found = demos.find((entry) => entry.id === requested);
    if (found) setDemo(found);
    const onInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPrompt);
    };
    window.addEventListener("beforeinstallprompt", onInstall);
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    return () => window.removeEventListener("beforeinstallprompt", onInstall);
  }, []);

  useEffect(() => () => { if (room) URL.revokeObjectURL(room.url); }, [room]);
  useEffect(() => () => { if (product) URL.revokeObjectURL(product.url); }, [product]);
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url); }, [result]);

  useEffect(() => {
    if (!demoRunning) return;
    const timers = demoStages.slice(1).map(({ at }, index) =>
      window.setTimeout(() => setDemoStep(index + 1), at));
    timers.push(window.setTimeout(() => setDemoStep("ready"), demoReadyAt + 600));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [demoRunning, demo.id]);

  function showPanel(panel: HTMLElement | null) {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    panel?.scrollIntoView({ behavior: reduceMotion ? "instant" : "smooth", block: "nearest" });
  }

  function selectDemo(entry: (typeof demos)[number], scroll: boolean) {
    setMode("demo");
    setModeMessage("");
    setNotice("");
    setDemo(entry);
    setDemoStep("idle");
    setSplit(firstSplit);
    const link = new URL(window.location.href);
    link.searchParams.set("demo", entry.id);
    window.history.replaceState(null, "", link);
    if (scroll) showPanel(setup.current);
  }

  async function enableLive() {
    if (!isDemo || statusRequest.current) return;
    statusRequest.current = true;
    setChecking(true);
    setModeMessage("");
    try {
      const response = await fetch("/api/live-status", { cache: "no-store" });
      const status = await response.json();
      if (!response.ok || !status.enabled) {
        setModeMessage("Live AI needs a valid Gemini API key and image model configured on the server.");
        return;
      }
      setNotice("");
      setSplit(firstSplit);
      setMode("live");
    } catch {
      setModeMessage("Live AI needs an internet connection. You can still explore the demo gallery.");
    } finally {
      statusRequest.current = false;
      setChecking(false);
    }
  }

  async function visualize() {
    if (isDemo) {
      if (demoRunning || checking) return;
      const preview = new window.Image();
      preview.src = demoImage(demo.id, "after");
      setSplit(firstSplit);
      setDemoStep(0);
      showPanel(stage.current);
      return;
    }
    if (!room || !product || preparing || activeRequest.current) return;
    activeRequest.current = true;
    setGenerating(true);
    setNotice("");
    showPanel(stage.current);

    try {
      const body = new FormData();
      body.set("room", room.file, "room.jpg");
      body.set("product", product.file, "product.jpg");
      body.set("category", category);
      body.set("placement", placement.trim());
      body.set("requestId", crypto.randomUUID());
      const response = await fetch("/api/visualize", { method: "POST", body });
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        throw new Error(error?.error || "The visualization could not be completed. Please try again.");
      }
      const image = await response.blob();
      if (!isImageType(image.type)) throw new Error("The server did not return a valid image.");
      const extension = image.type === "image/jpeg" ? "jpg" : image.type.split("/")[1];
      const filename = `roomvision-visualization.${extension}`;
      setResult({ url: URL.createObjectURL(image), before: room.url, filename, file: new File([image], filename, { type: image.type }) });
      setSplit(firstSplit);
    } catch (error) {
      setNotice(error instanceof TypeError ? "The connection was interrupted. Try again when you’re online." :
        error instanceof Error ? error.message : "Live AI could not finish the visualization.");
    } finally {
      activeRequest.current = false;
      setGenerating(false);
    }
  }

  function updatePhoto(which: "room" | "product", photo?: Photo) {
    if (which === "room") setRoom(photo);
    else setProduct(photo);
    setResult(undefined);
    setNotice("");
  }

  function share() {
    if (!download || sharing.current) return;
    if (isDemo) {
      const url = new URL("/", window.location.origin);
      url.searchParams.set("demo", demo.id);
      window.open(`https://wa.me/?text=${encodeURIComponent(`${demo.room} · RoomVision AI demo preview\n${url.href}`)}`, "_blank", "noopener,noreferrer");
      return;
    }
    // Open the dialog first so sharing the prepared file can use a fresh user gesture.
    shareDialog.current?.showModal();
  }

  async function shareImage() {
    if (!result || sharing.current) return;
    sharing.current = true;
    try {
      if (navigator.canShare?.({ files: [result.file] })) {
        await navigator.share({ files: [result.file], title: "RoomVision AI visualization" });
        shareDialog.current?.close();
        return;
      }
      setNotice("Download the image and attach it in WhatsApp.");
      shareDialog.current?.close();
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setNotice("Download the image and attach it in WhatsApp.");
        shareDialog.current?.close();
      }
    } finally {
      sharing.current = false;
    }
  }

  const heroHeading = <>See It in <em>Your Space</em> Before You Buy.</>;

  return (
    <>
      <header className="site-header">
        <div className="shell header-inner">
          <a className="brand" href="/" aria-label="RoomVision AI home">
            <span className="brand-icon"><Box size={22} strokeWidth={1.6} /></span>
            <span>RoomVision <b>AI</b></span>
          </a>
          <div className="mode-switch" role="group" aria-label="Visualization mode">
            <button type="button" className={isDemo ? "active" : ""} aria-pressed={isDemo}
              disabled={generating || preparing || checking} onClick={() => { if (!isDemo) selectDemo(demo, false); }}>
              <Layers2 size={15} /> Demo Mode
            </button>
            <button type="button" className={!isDemo ? "active" : ""} aria-pressed={!isDemo}
              disabled={checking || demoRunning} onClick={() => void enableLive()}>
              {checking ? <LoaderCircle size={15} className="animate-spin" /> : <Sparkles size={15} />} Live AI Mode
            </button>
          </div>
        </div>
      </header>

      <main className="shell">
        {modeMessage && <div className="mode-notice" role="alert">
          <Info size={17} /><span>{modeMessage}</span>
          <button className="icon-button" type="button" aria-label="Dismiss message" onClick={() => setModeMessage("")}><X size={17} /></button>
        </div>}
        <section className="intro" aria-labelledby="page-title">
          <p className="eyebrow"><span /> FURNITURE VISUALIZATION</p>
          <h1 id="page-title">{heroHeading}</h1>
          <p className="intro-copy">Preview furniture in a real room and compare how it changes the space.</p>
        </section>

        <div className={`workspace ${isDemo ? "demo-workspace" : ""}`}>
          <section className="panel setup" ref={setup} aria-labelledby="setup-title">
            <div className="setup-title">
              <span className="section-icon"><Sofa size={20} strokeWidth={1.7} /></span>
              <div><h2 id="setup-title">Set the scene</h2>
                <p>{isDemo ? "Choose a category to load two sample photos." : "Use your own room and furniture photos."}</p>
              </div>
            </div>
            <form className="setup-form" onSubmit={(event) => { event.preventDefault(); void visualize(); }}>
              <label className="field">
                <span className="field-title">Furniture category</span>
                <span className="select-wrap">
                  <select value={isDemo ? demo.category : category} disabled={generating}
                    onChange={(event) => {
                      const next = event.target.value as Category;
                      if (!isDemo) { setCategory(next); return; }
                      const entry = demos.find((item) => item.category === next);
                      if (entry) selectDemo(entry, false);
                    }}>
                    {(isDemo ? demos.map((entry) => entry.category) : categories).map((entry) => <option key={entry}>{entry}</option>)}
                  </select>
                  <ChevronDown size={15} />
                </span>
              </label>
              <Upload id="room" label="Room photo" disabled={isDemo || generating} photo={isDemo ? undefined : room}
                sample={isDemo ? { url: demoRoom, name: demo.room } : undefined}
                onPhoto={(photo) => updatePhoto("room", photo)} onPreparing={setRoomPreparing} />
              <Upload id="furniture" label="Furniture photo" disabled={isDemo || generating} photo={isDemo ? undefined : product}
                sample={isDemo ? { url: demoImage(demo.id, "product"), name: demo.product } : undefined}
                onPhoto={(photo) => updatePhoto("product", photo)} onPreparing={setProductPreparing} />
              <label className="field">
                <span className="field-title">Placement instructions <span className="optional">Optional</span></span>
                <textarea placeholder="E.g. Place the sofa against the left wall" rows={2} maxLength={placementLimit}
                  disabled={isDemo || generating} value={isDemo ? demo.placement : placement}
                  onChange={(event) => setPlacement(event.target.value)} />
              </label>
              <button type="submit" className="primary-button" disabled={isDemo ? demoRunning || checking : !ready}>
                {busy ? <LoaderCircle size={17} className="animate-spin demo-spinner" /> : <Sparkles size={17} />}
                {busy ? "Visualizing your room…" : "Visualize in My Room"}
                {!busy && <ArrowRight size={16} className="primary-arrow" />}
              </button>
            </form>
          </section>

          <span className="sr-only" role="status">{demoStatus?.text}</span>
          <section className="panel result-panel" ref={stage} aria-labelledby="result-title" aria-busy={busy}>
            <div className="preview-header">
              <div>
                <h2 id="result-title">Visualization preview</h2>
                <p>{isDemo ? `${demo.room} · ${demo.product}` : result ? "Your room · AI visualization" : "Compare your room before and after placement."}</p>
              </div>
              <span className="result-badge"><span /> {isDemo ? "Demo Preview" : "Live AI"}</span>
            </div>
            <div className="stage">
              {previewAvailable ? <div className={isDemo ? "demo-reveal" : undefined}>
                <Comparison
                  before={isDemo ? demoRoom : result!.before}
                  after={isDemo ? demoImage(demo.id, "after") : result!.url}
                  subject={isDemo ? demo.room : "Your room"}
                  split={split} onSplit={setSplit}
                />
              </div> : isDemo ? <div className={`comparison demo-original${demoRunning ? " is-processing" : ""}`}>
                <img src={demoRoom} alt={`${demo.room} before furniture placement`} />
                {!demoRunning && <span className="image-tag before-tag">Original room</span>}
              </div> : <div className="empty-preview">
                {room ? <img src={room.url} alt="Uploaded room" /> : <><Image size={36} strokeWidth={1.25} /><p>Your preview will appear here</p></>}
              </div>}
              {demoStatus && <div className="demo-generation">
                <div className="demo-skeleton" aria-hidden="true" />
                <div className="demo-progress-card">
                  {demoStatus.percent === 100 ? <Sparkles size={22} aria-hidden="true" /> :
                    <LoaderCircle size={22} className="animate-spin demo-spinner" aria-hidden="true" />}
                  <strong>{demoStatus.text}</strong>
                  <div className="demo-progress-track" role="progressbar" aria-label="Demo visualization"
                    aria-valuemin={0} aria-valuemax={100} aria-valuenow={demoStatus.percent}>
                    <span style={{ animationDuration: `${demoReadyAt}ms`, transform: `scaleX(${demoStatus.percent / 100})` }} />
                  </div>
                </div>
              </div>}
              {generating && <div className="generation-overlay" role="status">
                <LoaderCircle size={28} className="animate-spin" />
                <strong>Visualizing your room</strong><span>This may take a minute.</span>
              </div>}
            </div>
            <div className="preview-footer">
              <p className="drag-hint">{previewAvailable ? <><Layers2 size={15} /> Drag the handle to compare</> :
                isDemo && !demoRunning ? "Select Visualize in My Room to run the demo." : null}</p>
              <div className="preview-actions">
                {download ? <a className="secondary-button" href={download.url} download={download.filename} aria-label="Download result"><Download size={16} /> <span>Download</span></a> :
                  <button className="secondary-button" type="button" disabled><Download size={16} /> <span>Download</span></button>}
                <button className="secondary-button" type="button" disabled={!download || generating} onClick={share} aria-label="Share on WhatsApp">
                  <MessageCircle size={16} /> <span>WhatsApp</span>
                </button>
                <button className="secondary-button" type="button" disabled={isDemo ? !previewAvailable : !ready || !result}
                  onClick={() => isDemo ? setSplit(firstSplit) : void visualize()} aria-label={isDemo ? "Reset comparison" : "Regenerate result"}>
                  <RotateCcw size={15} /> <span>{isDemo ? "Reset" : "Regenerate"}</span>
                </button>
              </div>
            </div>
            {notice && <p className="result-notice" role="alert"><Info size={16} />{notice}</p>}
          </section>
        </div>

        <section className="gallery" aria-labelledby="gallery-title">
          <div className="gallery-header">
            <div><h2 id="gallery-title">Explore demo rooms</h2><p>Select a room to preview a furniture placement.</p></div>
          </div>
          <div className="gallery-grid">
            {demos.map((entry) => {
              const selected = isDemo && entry.id === demo.id;
              return <button type="button" key={entry.id} className={`gallery-card${selected ? " selected" : ""}`}
                aria-pressed={selected} disabled={generating || preparing || checking} onClick={() => selectDemo(entry, true)}>
                <img src={demoImage(entry.id, "product")} alt="" />
                <span className="gallery-caption"><span><strong>{entry.room}</strong><small>{entry.product}</small></span><ArrowRight size={15} /></span>
              </button>;
            })}
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="shell footer-inner">
          <span className="footer-brand"><Box size={16} /> RoomVision AI</span>
          <p>Visualizations are illustrative. Measure your room and furniture before buying.</p>
          {installPrompt && <button className="secondary-button" type="button" onClick={async () => {
            await installPrompt.prompt();
            await installPrompt.userChoice;
            setInstallPrompt(undefined);
          }}>Install app</button>}
        </div>
      </footer>

      <dialog className="share-dialog" ref={shareDialog} aria-labelledby="share-title">
        <div className="dialog-heading">
          <h2 id="share-title">Share your visualization</h2>
          <form method="dialog"><button className="icon-button" aria-label="Close sharing options"><X size={19} /></button></form>
        </div>
        <p>Choose WhatsApp from your device’s share menu, or download the image and attach it in WhatsApp.</p>
        <div className="dialog-actions">
          <button type="button" className="secondary-button" onClick={() => void shareImage()}><MessageCircle size={16} /> Share image</button>
          {result && <a className="secondary-button" href={result.url} download={result.filename}><Download size={16} /> Download</a>}
          <a className="secondary-button" href="https://wa.me/" target="_blank" rel="noopener noreferrer">Open WhatsApp <ArrowRight size={15} /></a>
        </div>
      </dialog>
    </>
  );
}
