import { createFileRoute, useSearch, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import LZString from "lz-string";
import { SITE_URL } from "@/lib/site";
import { PRESETS } from "@/lib/presets";

import { Footer } from "@/components/watchlist/Footer";

import { TickerInput } from "@/components/watchlist/TickerInput";
import { FormatTabs } from "@/components/watchlist/FormatTabs";
import { ExchangePrefixSelector, type ExchangePrefix } from "@/components/watchlist/ExchangePrefix";
import {
  loadDefaultPrefix,
  saveDefaultPrefix,
  isExchangePrefix,
  DEFAULT_PREFIX,
} from "@/lib/prefs";

import { OutputBlock, type SortMode } from "@/components/watchlist/OutputBlock";
import { ActionButtons } from "@/components/watchlist/ActionButtons";
import { SaveDialog } from "@/components/watchlist/SaveDialog";
import { SavedWatchlists } from "@/components/watchlist/SavedWatchlists";
import { GuideContent } from "@/components/watchlist/GuideContent";
import { ShareCard } from "@/components/watchlist/ShareCard";
import { ShareImageDialog } from "@/components/watchlist/ShareImageDialog";
import { ShareLinkDialog } from "@/components/watchlist/ShareLinkDialog";

import { CommandPalette } from "@/components/watchlist/CommandPalette";
import { ThemeToggle } from "@/components/watchlist/ThemeToggle";

import { OnboardingTour, type TourStep } from "@/components/watchlist/OnboardingTour";
import { TelegramPopup } from "@/components/watchlist/TelegramPopup";
import { ShortcutOverlay } from "@/components/watchlist/ShortcutOverlay";
import { ScrollToInputFab } from "@/components/watchlist/ScrollToInputFab";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { HelpCircle, MessageCircleQuestion, Keyboard, BookOpen, Shield } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

function HelpMenu({
  onGuide,
  onFaq,
  onShortcuts,
  onPrivacy,
}: {
  onGuide: () => void;
  onFaq: () => void;
  onShortcuts: () => void;
  onPrivacy: () => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-9 w-9 rounded-full text-muted-foreground hover:text-primary"
          aria-label="Help"
        >
          <HelpCircle className="h-4 w-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="w-60 rounded-xl p-1.5">
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            onGuide();
          }}
          className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <BookOpen className="h-4 w-4 text-muted-foreground" />
          <span className="flex-1">Import to TradingView</span>
          <kbd className="font-mono text-[10px] text-muted-foreground">G</kbd>
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            onFaq();
          }}
          className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <MessageCircleQuestion className="h-4 w-4 text-muted-foreground" />
          <span className="flex-1">FAQ</span>
          <kbd className="font-mono text-[10px] text-muted-foreground">?</kbd>
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            onShortcuts();
          }}
          className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <Keyboard className="h-4 w-4 text-muted-foreground" />
          <span className="flex-1">Keyboard shortcuts</span>
          <kbd className="font-mono text-[10px] text-muted-foreground">⇧?</kbd>
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            onPrivacy();
          }}
          className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <Shield className="h-4 w-4 text-muted-foreground" />
          <span className="flex-1">Privacy</span>
          <kbd className="font-mono text-[10px] text-muted-foreground">P</kbd>
        </button>
      </PopoverContent>
    </Popover>
  );
}

import {
  analyzeInput,
  formatTickers,
  diffTickers,
  mergeTickers,
  type OutputFormat,
} from "@/lib/tickers";
import {
  loadWatchlists,
  saveWatchlists,
  exportAllTXT,
  importAllTXTWithLimit,
  MAX_WATCHLISTS,
  type SavedWatchlist,
} from "@/lib/storage";

import { readSharePayload, sharePayloadKey } from "@/lib/share-link";

const searchSchema = z.object({
  t: z.string().optional(),
  c: z.string().optional(), // lz-string compressed ticker list (for long share URLs)
  f: z.enum(["tradingview", "plain", "newline"]).optional(),
  s: z.enum(["none", "asc", "desc"]).optional(),
  p: z.enum(["", "IDX:", "BINANCE:"]).optional(),
});

type SearchParams = z.infer<typeof searchSchema>;

// Fallback for browsers without crypto.randomUUID (older iOS Safari, non-HTTPS embeds).
function newId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch {
    // ignore
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const MAX_IMPORT_BYTES = 1_000_000; // 1MB - matches TickerInput drop cap.

export const Route = createFileRoute("/")({
  validateSearch: searchSchema,
  component: Index,
  head: () => ({
    links: [{ rel: "canonical", href: `${SITE_URL}/` }],
  }),
});

type DiffData = {
  a: SavedWatchlist;
  b: SavedWatchlist;
  added: string[];
  removed: string[];
  unchanged: string[];
};

function Index() {
  const search = useSearch({ from: "/" });
  const navigate = useNavigate({ from: "/" });

  const [input, setInput] = useState("");
  const [format, setFormat] = useState<OutputFormat>("tradingview");
  const [prefix, setPrefix] = useState<ExchangePrefix>(DEFAULT_PREFIX);
  const [defaultPrefix, setDefaultPrefix] = useState<ExchangePrefix>(DEFAULT_PREFIX);
  const [saved, setSaved] = useState<SavedWatchlist[]>([]);
  const [saveOpen, setSaveOpen] = useState(false);
  const [loadedName, setLoadedName] = useState<string | null>(null);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [loadedOriginal, setLoadedOriginal] = useState<string[]>([]);
  const [diff, setDiff] = useState<DiffData | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shareImageOpen, setShareImageOpen] = useState(false);
  const [shareImageData, setShareImageData] = useState<string | null>(null);
  const [shareLinkOpen, setShareLinkOpen] = useState(false);
  const [shareLinkUrl, setShareLinkUrl] = useState("");
  const [guideOpen, setGuideOpen] = useState(false);
  const [liveStatus, setLiveStatus] = useState("");
  const [shortcutOpen, setShortcutOpen] = useState(false);

  const [onboardingActive, setOnboardingActive] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>("asc");

  useEffect(() => {
    if (typeof window === "undefined") return;
    // Delay onboarding until the first paint settles so the spotlight
    // doesn't overlap the header mid-animation on mobile.
    const schedule =
      (window as unknown as { requestIdleCallback?: (cb: () => void) => number })
        .requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 300));
    const id = schedule(() => {
      try {
        const done = localStorage.getItem("wlkit-onboarded");
        if (!done) setOnboardingActive(true);
      } catch {
        // Storage blocked - skip onboarding gate; don't crash.
      }
    });
    return () => {
      const cancel = (window as unknown as { cancelIdleCallback?: (id: number) => void })
        .cancelIdleCallback;
      if (cancel) cancel(id as number);
      else window.clearTimeout(id as number);
    };
  }, []);

  const dismissOnboarding = () => {
    try {
      localStorage.setItem("wlkit-onboarded", "1");
    } catch {
      // ignore
    }
    setOnboardingActive(false);
  };
  const reopenOnboarding = () => {
    try {
      localStorage.removeItem("wlkit-onboarded");
    } catch {
      // ignore
    }
    setOnboardingActive(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const shareCardRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const inputStepRef = useRef<HTMLDivElement>(null);
  const formatStepRef = useRef<HTMLDivElement>(null);
  const actionStepRef = useRef<HTMLDivElement>(null);
  const savedStepRef = useRef<HTMLDivElement>(null);
  const helpStepRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSaved(loadWatchlists());
  }, []);

  // Surface storage write failures (quota / blocked) to the user.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onError = (e: Event) => {
      const detail = (e as CustomEvent<{ reason?: string }>).detail;
      if (detail?.reason === "quota") {
        toast.error("Storage full. Your changes weren't saved. Try deleting old watchlists.");
      } else {
        toast.error("Couldn't save to browser storage.");
      }
    };
    window.addEventListener("wlkit:storage-error", onError);
    return () => window.removeEventListener("wlkit:storage-error", onError);
  }, []);

  // Multi-tab sync: when another tab updates saved watchlists, reflect it here.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (e: StorageEvent) => {
      if (e.key === "watchlistkit.saved") {
        setSaved(loadWatchlists());
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Restore last session (input/format/sort) from localStorage on mount.
  // URL params (?t=…) take precedence and are handled in the effect below.
  useEffect(() => {
    if (typeof window === "undefined") return;
    // Saved default prefix applies on every open unless a URL param overrides it.
    const storedDefault = loadDefaultPrefix();
    setDefaultPrefix(storedDefault);
    if (!isExchangePrefix(search.p)) setPrefix(storedDefault);
    // Tautan rusak tidak boleh mengosongkan draf yang tersimpan.
    if (readSharePayload(search, null).input !== undefined) return;
    try {
      const raw = localStorage.getItem("wlkit.session");
      if (!raw) return;
      const parsed = JSON.parse(raw);
      // Support legacy (bare object) and versioned ({version, data}) shapes.
      const data =
        parsed && typeof parsed === "object" && "data" in parsed
          ? (parsed as { version?: number; data: unknown }).data
          : parsed;
      const v =
        parsed && typeof parsed === "object" && "version" in parsed
          ? (parsed as { version?: number }).version
          : 0;
      if (typeof v === "number" && v > 1) return; // future schema - skip
      const d = data as { input?: unknown; format?: unknown; sortMode?: unknown; prefix?: unknown };
      if (typeof d?.input === "string") setInput(d.input);
      if (typeof d?.format === "string" && ["tradingview", "plain", "newline"].includes(d.format))
        setFormat(d.format as OutputFormat);
      if (typeof d?.sortMode === "string" && ["none", "asc", "desc"].includes(d.sortMode))
        setSortMode(d.sortMode as SortMode);
      // Session prefix only wins over the saved default when no URL param is set.
      if (!isExchangePrefix(search.p) && isExchangePrefix(d?.prefix)) setPrefix(d.prefix);
    } catch {
      // ignore
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist session to localStorage (debounced to avoid jank on every keystroke).
  useEffect(() => {
    if (typeof window === "undefined") return;
    const id = window.setTimeout(() => {
      try {
        localStorage.setItem(
          "wlkit.session",
          JSON.stringify({ version: 1, data: { input, format, sortMode, prefix } }),
        );
      } catch {
        // ignore quota errors
      }
    }, 300);
    return () => window.clearTimeout(id);
  }, [input, format, sortMode, prefix]);

  const appliedSharePayload = useRef<string | null>(null);
  useEffect(() => {
    const link = { t: search.t, c: search.c };
    const result = readSharePayload(link, appliedSharePayload.current);
    appliedSharePayload.current = result.payload;
    if (result.input === undefined) return;
    setInput(result.input);
    setLoadedName(null);
    setLoadedId(null);
    setLoadedOriginal([]);
    void navigate({
      replace: true,
      search: (prev) => {
        // Do not consume a newer link if another navigation arrived meanwhile.
        if (sharePayloadKey(prev) !== result.payload) return prev;
        const { t: _t, c: _c, ...remaining } = prev;
        return remaining;
      },
    });
  }, [search.t, search.c, navigate]);

  useEffect(() => {
    if (search.f && ["tradingview", "plain", "newline"].includes(search.f)) {
      setFormat(search.f);
    }
    if (search.s && ["none", "asc", "desc"].includes(search.s)) {
      setSortMode(search.s);
    }
    // ?p= wins over stored prefs and becomes the default for future sessions.
    if (isExchangePrefix(search.p)) {
      setPrefix(search.p);
      setDefaultPrefix(search.p);
      saveDefaultPrefix(search.p);
    }
  }, [search.f, search.s, search.p]);

  useEffect(() => {
    if (!search.t && !search.c) {
      setTimeout(() => textareaRef.current?.focus(), 50);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const analysis = useMemo(() => analyzeInput(input), [input]);
  const tickers = useMemo(() => {
    const base = analysis.valid;
    if (sortMode === "asc") return [...base].sort();
    if (sortMode === "desc") return [...base].sort().reverse();
    return base;
  }, [analysis.valid, sortMode]);
  const output = useMemo(() => formatTickers(tickers, format, prefix), [tickers, format, prefix]);

  // Auto-scroll to the output block on mobile the first time tickers appear,
  // so users don't paste-and-think-nothing-happened below the fold.
  const prevTickerCountRef = useRef(0);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const prev = prevTickerCountRef.current;
    prevTickerCountRef.current = tickers.length;
    if (prev === 0 && tickers.length > 0 && window.innerWidth < 640) {
      // Wait a frame so layout settles before scrolling.
      requestAnimationFrame(() => {
        formatStepRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }, [tickers.length]);

  // Undo helper
  const updateSaved = (next: SavedWatchlist[], undoSnapshot: SavedWatchlist[], message: string) => {
    setSaved(next);
    saveWatchlists(next);
    setLiveStatus(message);
    toast(message, {
      action: {
        label: "Undo",
        onClick: () => {
          setSaved(undoSnapshot);
          saveWatchlists(undoSnapshot);
        },
      },
      duration: 5000,
    });
  };

  const handleCopy = async (silent = false) => {
    if (!output) return;
    try {
      await navigator.clipboard.writeText(output);
      if (!silent) {
        toast.success("Copied!");
        setLiveStatus("Copied to clipboard");
      }
    } catch {
      toast.error("Failed to copy");
      setLiveStatus("Failed to copy");
    }
  };

  const handleFormatChange = (f: OutputFormat) => {
    if (f === format) return;
    setFormat(f);
    navigate({ search: (prev: SearchParams) => ({ ...prev, f }) });
  };

  const handleDefaultPrefixChange = (p: ExchangePrefix) => {
    setDefaultPrefix(p);
    saveDefaultPrefix(p);
    setPrefix(p);
    navigate({ search: (prev: SearchParams) => ({ ...prev, p }) });
    toast.success(`Default prefix: ${p ? p.replace(":", "") : "None"}`);
  };

  const handlePrefixChange = (p: ExchangePrefix) => {
    if (p === prefix) return;
    setPrefix(p);
    navigate({ search: (prev: SearchParams) => ({ ...prev, p }) });
  };

  const handleSortChange = (s: SortMode) => {
    if (s === sortMode) return;
    setSortMode(s);
    navigate({ search: (prev: SearchParams) => ({ ...prev, s }) });
  };

  const handleSave = (name: string) => {
    if (saved.length >= MAX_WATCHLISTS) {
      toast.error(`Limit reached (${MAX_WATCHLISTS} watchlists max)`);
      setLiveStatus(`Limit reached: ${MAX_WATCHLISTS} watchlists maximum`);
      return;
    }
    const trimmed = name.trim();
    const dup = saved.some((w) => w.name.trim().toLowerCase() === trimmed.toLowerCase());
    if (dup) {
      toast.error(`A watchlist named "${trimmed}" already exists`);
      setLiveStatus(`Save failed: "${trimmed}" already exists`);
      return;
    }
    const entry: SavedWatchlist = {
      id: newId(),
      name: trimmed,
      tickers,
      savedAt: Date.now(),
      pinned: false,
      lastUsedAt: Date.now(),
      format,
      prefix,
    };
    const next = [entry, ...saved];
    setSaved(next);
    saveWatchlists(next);
    setSaveOpen(false);
    setLoadedName(trimmed);
    setLoadedId(entry.id);
    setLoadedOriginal(tickers);
    setLiveStatus(`Watchlist "${trimmed}" saved`);
    toast.success("Watchlist saved");
  };

  // Update the currently loaded watchlist in place (Update {name}).
  const handleUpdateLoaded = () => {
    if (!loadedId) return;
    const item = saved.find((w) => w.id === loadedId);
    if (!item) return;
    const snapshot = saved;
    const next = saved.map((w) =>
      w.id === loadedId
        ? { ...w, tickers, savedAt: Date.now(), lastUsedAt: Date.now(), format, prefix }
        : w,
    );
    setLoadedOriginal(tickers);
    updateSaved(next, snapshot, `Updated "${item.name}"`);
  };

  const handleOpenSave = () => {
    if (tickers.length === 0) return;
    if (saved.length >= MAX_WATCHLISTS) {
      toast.error(`Limit reached (${MAX_WATCHLISTS} watchlists max)`);
      return;
    }
    setSaveOpen(true);
  };

  const handleDelete = (id: string) => {
    const snapshot = saved;
    const next = saved.filter((w) => w.id !== id);
    updateSaved(next, snapshot, "Deleted");
  };

  const handleRename = (id: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error("Name cannot be empty");
      return;
    }
    const dup = saved.some(
      (w) => w.id !== id && w.name.trim().toLowerCase() === trimmed.toLowerCase(),
    );
    if (dup) {
      toast.error(`A watchlist named "${trimmed}" already exists`);
      setLiveStatus(`Rename failed: "${trimmed}" already exists`);
      return;
    }
    const next = saved.map((w) => (w.id === id ? { ...w, name: trimmed, savedAt: Date.now() } : w));
    setSaved(next);
    saveWatchlists(next);
    setLiveStatus(`Renamed to "${trimmed}"`);
    toast.success("Renamed");
  };

  const handleTogglePin = (id: string) => {
    const item = saved.find((w) => w.id === id);
    const next = saved.map((w) => (w.id === id ? { ...w, pinned: !w.pinned } : w));
    setSaved(next);
    saveWatchlists(next);
    if (item) {
      setLiveStatus(`${item.pinned ? "Unpinned" : "Pinned"} "${item.name}"`);
    }
  };

  const handleExport = () => {
    const txt = exportAllTXT(saved);
    const blob = new Blob([txt], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `watchlistkit-backup-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    const msg = `Exported ${saved.length} watchlist${saved.length === 1 ? "" : "s"}`;
    setLiveStatus(msg);
    toast.success(msg);
  };

  const handleImport = async (file: File) => {
    if (file.size > MAX_IMPORT_BYTES) {
      const msg = "File too large (max 1MB)";
      setLiveStatus(msg);
      toast.error(msg);
      return;
    }
    try {
      const text = await file.text();
      const snapshot = saved;
      const { merged, added, skipped, limitSkipped } = importAllTXTWithLimit(saved, text);
      setSaved(merged);
      saveWatchlists(merged);
      const parts = [`Imported ${added}`];
      if (skipped) parts.push(`skipped ${skipped}`);
      if (limitSkipped) parts.push(`${limitSkipped} not imported (20-list limit reached)`);
      const msg = parts.join(", ");
      setLiveStatus(msg);
      toast(msg, {
        action: {
          label: "Undo",
          onClick: () => {
            setSaved(snapshot);
            saveWatchlists(snapshot);
          },
        },
        duration: 5000,
      });
    } catch {
      setLiveStatus("Invalid file");
      toast.error("Invalid file");
    }
  };

  const handleMerge = (ids: string[]) => {
    const sources = ids
      .map((id) => saved.find((w) => w.id === id))
      .filter((x): x is SavedWatchlist => !!x);
    const lists = sources.map((w) => w.tickers);
    const merged = mergeTickers(lists);
    const mergedName = sources.map((w) => w.name).join(" + ") || `Merged (${ids.length})`;
    const entry: SavedWatchlist = {
      id: newId(),
      name: mergedName,
      tickers: merged,
      savedAt: Date.now(),
      pinned: false,
      lastUsedAt: Date.now(),
      format,
      prefix,
    };
    const next = [entry, ...saved];
    setSaved(next);
    saveWatchlists(next);
    const msg = `Merged ${merged.length} unique tickers`;
    setLiveStatus(msg);
    toast.success(msg);
  };

  const handleCompare = (idA: string, idB: string) => {
    const a = saved.find((w) => w.id === idA);
    const b = saved.find((w) => w.id === idB);
    if (!a || !b) return;
    const d = diffTickers(a.tickers, b.tickers);
    setDiff({ a, b, ...d });
  };

  const handleLoad = (item: SavedWatchlist) => {
    setInput(item.tickers.join("\n"));
    setLoadedName(item.name);
    setLoadedId(item.id);
    setLoadedOriginal(item.tickers);
    // Restore the format + prefix the list was saved with; fall back to the
    // user's default prefix for older entries that predate this field.
    const nextFormat =
      typeof item.format === "string" && ["tradingview", "plain", "newline"].includes(item.format)
        ? (item.format as OutputFormat)
        : format;
    const nextPrefix = isExchangePrefix(item.prefix) ? item.prefix : defaultPrefix;
    setFormat(nextFormat);
    setPrefix(nextPrefix);
    navigate({
      search: (prev: SearchParams) => {
        const { t: _t, c: _c, ...remaining } = prev;
        return { ...remaining, f: nextFormat, p: nextPrefix };
      },
    });
    const next = saved.map((w) => (w.id === item.id ? { ...w, lastUsedAt: Date.now() } : w));
    setSaved(next);
    saveWatchlists(next);
    setLiveStatus(`Loaded "${item.name}"`);
    toast.success(`Loaded "${item.name}"`);
  };

  const handleSample = (sample: string[]) => {
    setInput(sample.join("\n"));
    setLoadedName(null);
    setLoadedId(null);
    setLoadedOriginal([]);
    textareaRef.current?.focus();
  };

  const handleClearInput = () => {
    if (!input) return;
    const snapshot = input;
    setInput("");
    toast("Cleared", {
      action: { label: "Undo", onClick: () => setInput(snapshot) },
      duration: 5000,
    });
  };

  const handleDownload = () => {
    if (!output) return;
    const blob = new Blob([output], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(loadedName || "watchlistkit").replace(/[^a-z0-9-_]+/gi, "-")}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Downloaded .txt");
  };

  const buildShareUrl = () => {
    const params = new URLSearchParams();
    const joined = tickers.join(",");
    // Long lists blow past mail client / social bio URL caps; compress > 40 tickers.
    if (tickers.length > 40) {
      const compressed = LZString.compressToEncodedURIComponent(joined);
      // Only use if it actually shrinks the payload (it always does at this size).
      if (compressed.length < joined.length) {
        params.set("c", compressed);
      } else {
        params.set("t", joined);
      }
    } else {
      params.set("t", joined);
    }
    if (format !== "tradingview") params.set("f", format);
    if (sortMode !== "none") params.set("s", sortMode);
    // Always pin the prefix so the recipient sees the same output, even "None".
    params.set("p", prefix);
    return `${window.location.origin}/?${params.toString()}`;
  };

  const handleShare = async () => {
    if (tickers.length === 0) {
      toast.error("Nothing to share. Add tickers first.");
      return;
    }
    const url = buildShareUrl();
    setShareLinkUrl(url);
    setShareLinkOpen(true);
  };

  const handleImage = async () => {
    if (!shareCardRef.current || tickers.length === 0) return;
    setShareImageData(null);
    setShareImageOpen(true);
    try {
      // Lazy-load html-to-image (~80KB) only when user actually exports.
      const { toPng } = await import("html-to-image");
      const dataUrl = await toPng(shareCardRef.current, {
        pixelRatio: 2,
        cacheBust: true,
      });
      setShareImageData(dataUrl);
      toast.success("Image ready");
    } catch {
      setShareImageOpen(false);
      toast.error("Failed to generate image");
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const target = e.target as HTMLElement | null;
      const inField =
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);

      if (mod && e.key === "Enter") {
        e.preventDefault();
        handleCopy();
        return;
      }
      if (mod && e.shiftKey && e.key.toLowerCase() === "c") {
        e.preventDefault();
        handleCopy();
        return;
      }
      if (mod && e.shiftKey && e.key.toLowerCase() === "a") {
        e.preventDefault();
        handleSortChange("asc");
        setLiveStatus("Sorted A → Z");
        toast.success("Sorted A → Z");
        return;
      }
      if (mod && e.shiftKey && e.key.toLowerCase() === "z") {
        e.preventDefault();
        handleSortChange("desc");
        setLiveStatus("Sorted Z → A");
        toast.success("Sorted Z → A");
        return;
      }
      if (mod && e.shiftKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        handleSortChange("none");
        setLiveStatus("Original order");
        toast.success("Original order");
        return;
      }
      if (mod && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
        return;
      }
      if (mod && e.key === "/") {
        e.preventDefault();
        textareaRef.current?.focus();
        textareaRef.current?.select();
        return;
      }
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleOpenSave();
        return;
      }
      // Only hijack Cmd/Ctrl+D when there's actually something to download and
      // the user isn't typing - otherwise let the browser bookmark the tab.
      if (mod && !inField && tickers.length > 0 && e.key.toLowerCase() === "d") {
        e.preventDefault();
        handleDownload();
        return;
      }

      if (mod && !inField && e.key.toLowerCase() === "v") {
        textareaRef.current?.focus();
      }
      if (mod && (e.key === "1" || e.key === "2" || e.key === "3")) {
        e.preventDefault();
        const map: Record<string, OutputFormat> = {
          "1": "tradingview",
          "2": "plain",
          "3": "newline",
        };
        handleFormatChange(map[e.key]);
        return;
      }
      if (e.key === "Escape" && inField && target?.tagName === "TEXTAREA") {
        e.preventDefault();
        setInput("");
      }
      if (e.key === "?" && !inField && !mod) {
        e.preventDefault();
        setShortcutOpen((o) => !o);
      }
      if (e.key.toLowerCase() === "g" && !inField && !mod && !e.shiftKey) {
        e.preventDefault();
        setGuideOpen(true);
      }
      if (e.key.toLowerCase() === "p" && !inField && !mod && !e.shiftKey) {
        e.preventDefault();
        navigate({ to: "/privacy" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [output, tickers.length, saved.length, input]);

  // Dirty = loaded watchlist exists and current tickers differ from original.
  const isDirty = useMemo(() => {
    if (!loadedId) return false;
    if (tickers.length !== loadedOriginal.length) return true;
    for (let i = 0; i < tickers.length; i++) {
      if (tickers[i] !== loadedOriginal[i]) return true;
    }
    return false;
  }, [loadedId, tickers, loadedOriginal]);

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:shadow-lg"
      >
        Skip to content
      </a>
      {/* Unified app header: brand + theme + help menu. Non-sticky on mobile to keep it out of the way. */}
      <header className="border-b border-border/60 bg-background/80 backdrop-blur sm:sticky sm:top-0 sm:z-30">
        <div className="mx-auto flex w-full max-w-2xl items-center justify-between px-4 py-2.5 sm:px-6">
          <span className="font-display text-base font-semibold tracking-tight text-foreground">
            Watchlist<span className="text-primary">Kit</span>
          </span>
          <div ref={helpStepRef} className="flex items-center gap-1.5">
            <ThemeToggle />

            <HelpMenu
              onGuide={() => setGuideOpen(true)}
              onFaq={() => navigate({ to: "/faq" })}
              onShortcuts={() => setShortcutOpen(true)}
              onPrivacy={() => navigate({ to: "/privacy" })}
            />
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1">
        <div className="mx-auto w-full max-w-2xl px-4 pb-10 pt-6 sm:px-6 sm:pt-10">
          <div className="mb-4 text-center sm:mb-6">
            <h1 className="font-display text-2xl leading-tight tracking-tight sm:text-3xl">
              Build weighted watchlist, <em className="italic text-primary">Instantly.</em>
            </h1>
          </div>

          <div className="flex flex-col gap-4 sm:gap-5">
            <section
              ref={inputStepRef}
              className="flex flex-col gap-2"
              aria-labelledby="section-input"
            >
              <h2 id="section-input" className="sr-only">
                Paste your tickers
              </h2>
              <TickerInput ref={textareaRef} value={input} onChange={setInput} />
              {input.trim().length === 0 && (
                <div
                  className="flex flex-wrap items-center gap-1.5"
                  aria-label="Quick-start presets"
                >
                  <span className="text-xs text-muted-foreground">Try:</span>
                  {PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleSample(p.tickers)}
                      className="rounded-md border border-border/70 bg-card px-2 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      {p.label}
                      <span className="ml-1 font-mono text-[10px] text-muted-foreground">
                        {p.tickers.length}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section
              ref={formatStepRef}
              className="flex flex-col gap-4 sm:gap-5"
              aria-labelledby="section-format"
            >
              <h2 id="section-format" className="sr-only">
                Format and sort
              </h2>
              <FormatTabs
                value={format}
                onChange={handleFormatChange}
                onSelect={(f) => {
                  if (f === "tradingview" && f === format && tickers.length > 0) {
                    navigator.clipboard.writeText(formatTickers(tickers, f, prefix)).then(
                      () => {
                        toast.success("Copied as TradingView");
                        setLiveStatus("Copied as TradingView");
                      },
                      () => {},
                    );
                  }
                }}
              />
              <ExchangePrefixSelector
                value={prefix}
                onChange={handlePrefixChange}
                defaultPrefix={defaultPrefix}
                onDefaultPrefixChange={handleDefaultPrefixChange}
              />
              <OutputBlock
                output={output}
                count={tickers.length}
                format={format}
                onSample={handleSample}
                onCopy={() => handleCopy()}
                sortMode={sortMode}
                onSortChange={handleSortChange}
                duplicates={analysis.duplicates}
              />
            </section>
            {loadedName && isDirty && tickers.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2 text-xs">
                <span className="text-muted-foreground">
                  Editing <span className="font-medium text-foreground">{loadedName}</span>
                </span>
                <div className="ml-auto flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      if (loadedOriginal.length > 0) setInput(loadedOriginal.join("\n"));
                    }}
                    className="h-7 rounded-md px-2 text-xs text-muted-foreground hover:text-foreground"
                  >
                    Revert
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleUpdateLoaded}
                    className="h-7 rounded-md px-3 text-xs"
                  >
                    Update {loadedName}
                  </Button>
                </div>
              </div>
            )}
            <div ref={actionStepRef}>
              <ActionButtons
                disabled={tickers.length === 0}
                onCopy={() => handleCopy()}
                onSave={handleOpenSave}
                onDownload={handleDownload}
                onImage={handleImage}
                onShare={handleShare}
              />
            </div>
          </div>

          <section ref={savedStepRef} className="mt-10" aria-labelledby="section-saved">
            <h2 id="section-saved" className="sr-only">
              Saved watchlists
            </h2>
            <SavedWatchlists
              items={saved}
              onLoad={handleLoad}
              onDelete={handleDelete}
              onRename={handleRename}
              onMerge={handleMerge}
              onCompare={handleCompare}
              onTogglePin={handleTogglePin}
              onExport={handleExport}
              onImport={handleImport}
            />
          </section>
        </div>
      </main>

      <Footer />

      <TelegramPopup />

      <SaveDialog
        open={saveOpen}
        onOpenChange={setSaveOpen}
        onSave={handleSave}
        existingNames={saved.map((w) => w.name)}
      />

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        saved={saved}
        onCopy={() => handleCopy()}
        onDownload={handleDownload}
        onSave={handleOpenSave}
        onShare={handleShare}
        onClear={handleClearInput}
        onSetFormat={handleFormatChange}
        onLoad={handleLoad}
      />

      <Dialog open={!!diff} onOpenChange={(o) => !o && setDiff(null)}>
        <DialogContent className="rounded-2xl sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Compare watchlists</DialogTitle>
            <DialogDescription>
              <span className="font-medium">{diff?.a.name}</span> →{" "}
              <span className="font-medium">{diff?.b.name}</span>
            </DialogDescription>
          </DialogHeader>
          {diff && (
            <div className="space-y-4 text-sm">
              <DiffSection label="Added" tone="added" items={diff.added} />
              <DiffSection label="Removed" tone="removed" items={diff.removed} />
              <DiffSection label="Unchanged" tone="muted" items={diff.unchanged} />
            </div>
          )}
        </DialogContent>
      </Dialog>

      <div style={{ position: "fixed", top: -10000, left: -10000, pointerEvents: "none" }}>
        <ShareCard
          ref={shareCardRef}
          name={loadedName || "My Watchlist"}
          output={output}
          count={tickers.length}
        />
      </div>

      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {liveStatus}
      </div>

      <ShareImageDialog
        open={shareImageOpen}
        onOpenChange={setShareImageOpen}
        dataUrl={shareImageData}
        name={loadedName || "My Watchlist"}
        shareText={`${tickers.length} tickers · made with WatchlistKit`}
        shareUrl={
          tickers.length
            ? `${typeof window !== "undefined" ? window.location.origin : ""}/?t=${tickers.join(",")}`
            : typeof window !== "undefined"
              ? window.location.origin
              : ""
        }
      />

      <ShareLinkDialog
        open={shareLinkOpen}
        onOpenChange={setShareLinkOpen}
        url={shareLinkUrl}
        tickerCount={tickers.length}
      />

      <Dialog open={guideOpen} onOpenChange={setGuideOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto rounded-2xl sm:max-w-3xl">
          <DialogHeader className="sr-only">
            <DialogTitle>Import to TradingView</DialogTitle>
            <DialogDescription>
              Step-by-step guide for importing your watchlist into TradingView.
            </DialogDescription>
          </DialogHeader>
          <GuideContent inModal onClose={() => setGuideOpen(false)} />
        </DialogContent>
      </Dialog>

      <ScrollToInputFab targetRef={textareaRef} />

      <ShortcutOverlay
        open={shortcutOpen}
        onOpenChange={setShortcutOpen}
        onShowOnboarding={reopenOnboarding}
      />
      <OnboardingTour
        open={onboardingActive}
        onClose={dismissOnboarding}
        steps={[
          {
            ref: inputStepRef,
            title: "Paste your tickers here",
            body: "Any format works: comma, space, newline, or drop a .txt / .csv file.",
          },
          {
            ref: formatStepRef,
            title: "Pick a format & preview the output",
            body: "Switch between TradingView, Plain, or Newline. Tap the active tab to copy instantly.",
          },
          {
            ref: actionStepRef,
            title: "Copy, save, or share",
            body: "Use the action bar to copy, save the watchlist, download .txt, or share a link/image.",
            placement: "top",
          },
          {
            ref: savedStepRef,
            title: "Your saved watchlists live here",
            body: "Tap to load. Use the row menu to rename, pin, or delete. Save up to 20.",
            placement: "top",
          },
          {
            ref: helpStepRef,
            title: "Need a hand? Open shortcuts anytime",
            body: "Press ? or tap this button to see every keyboard shortcut and replay this tour.",
          },
        ]}
      />
    </div>
  );
}

function DiffSection({
  label,
  tone,
  items,
}: {
  label: string;
  tone: "added" | "removed" | "muted";
  items: string[];
}) {
  const toneClass =
    tone === "added"
      ? "border-green-500/40 bg-green-500/10 text-green-700 dark:text-green-300"
      : tone === "removed"
        ? "border-destructive/40 bg-destructive/10 text-destructive"
        : "border-border bg-muted text-muted-foreground";
  return (
    <div>
      <div className="mb-1 flex items-center gap-2">
        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {label}
        </span>
        <Badge variant="secondary" className="rounded-full text-[10px]">
          {items.length}
        </Badge>
      </div>
      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground">None</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {items.map((t) => (
            <span
              key={t}
              className={`rounded-md border px-2 py-0.5 font-mono text-xs ${toneClass}`}
            >
              {t}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
