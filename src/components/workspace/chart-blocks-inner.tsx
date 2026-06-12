"use client";

import { useEffect, useRef, useState } from "react";
import {
  parseCsvToChartData,
  rowsToChartData,
} from "@/lib/utils/chart-data";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
} from "recharts";

interface DataPoint {
  label: string;
  value: number;
}

const DEFAULT_DATA: DataPoint[] = [
  { label: "Q1", value: 45 },
  { label: "Q2", value: 62 },
  { label: "Q3", value: 58 },
  { label: "Q4", value: 71 },
];

const PIE_COLORS = [
  "#6366f1",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#8b5cf6",
  "#06b6d4",
  "#ec4899",
  "#84cc16",
];

// Rich hover card. The default Recharts tooltip shows a bare value, which is
// meaningless on its own ("what is 71?"). This shows the category name, the
// value, and — when a total is supplied (pie/donut) — its share of the whole.
export function ChartTooltip({
  active,
  payload,
  label,
  total,
}: {
  active?: boolean;
  payload?: {
    name?: string;
    value?: number;
    payload?: { label?: string };
  }[];
  label?: string;
  total?: number;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0];
  // Every data point carries a `label`; prefer it so cartesian charts show the
  // category ("Q1") rather than the series key ("value"). Falls back to the
  // tooltip label / slice name.
  const name = point.payload?.label ?? label ?? point.name ?? "";
  const value = typeof point.value === "number" ? point.value : 0;
  const pct =
    total && total > 0 ? ((value / total) * 100).toFixed(1) : null;
  return (
    <div className="rounded-md border border-gray-200 bg-white px-2.5 py-1.5 text-xs shadow-sm dark:border-gray-700 dark:bg-gray-900">
      <div className="font-medium text-gray-900 dark:text-gray-50">{name}</div>
      <div className="text-gray-500 dark:text-gray-400">
        {value.toLocaleString()}
        {pct ? ` · ${pct}%` : ""}
      </div>
    </div>
  );
}

function parseData(json: string): DataPoint[] {
  try {
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) return DEFAULT_DATA;
    return parsed
      .filter(
        (d) =>
          d &&
          typeof d.label === "string" &&
          typeof d.value === "number" &&
          !Number.isNaN(d.value),
      )
      .slice(0, 50);
  } catch {
    return DEFAULT_DATA;
  }
}

const MIN_HEIGHT = 160;
const MAX_HEIGHT = 800;
const MIN_WIDTH = 25; // percent of the column
const MAX_WIDTH = 100;

type ChartAlign = "left" | "center" | "right" | "justify";

// Maps BlockNote's textAlignment to how the chart sits in the column.
const JUSTIFY: Record<ChartAlign, string> = {
  left: "flex-start",
  center: "center",
  right: "flex-end",
  justify: "flex-start",
};

interface ChartShellProps {
  title: string;
  dataJson: string;
  editable: boolean;
  onTitleChange: (next: string) => void;
  onDataChange: (next: string) => void;
  height?: number;
  onHeightChange?: (next: number) => void;
  width?: number;
  onWidthChange?: (next: number) => void;
  align?: ChartAlign;
  children: (data: DataPoint[]) => React.ReactNode;
}

function ChartShell({
  title,
  dataJson,
  editable,
  onTitleChange,
  onDataChange,
  height = 280,
  onHeightChange,
  width = 100,
  onWidthChange,
  align = "left",
  children,
}: ChartShellProps) {
  const [editingData, setEditingData] = useState(false);
  const [draft, setDraft] = useState(dataJson);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const data = parseData(dataJson);

  // Live size while dragging (refs avoid stale closures; the value is
  // persisted to block props on pointer-up so it survives reloads). Width is
  // a percentage of the column so it stays responsive; height is in pixels.
  const [liveHeight, setLiveHeight] = useState(height);
  const liveHeightRef = useRef(height);
  useEffect(() => {
    setLiveHeight(height);
    liveHeightRef.current = height;
  }, [height]);

  const [liveWidth, setLiveWidth] = useState(width);
  const liveWidthRef = useRef(width);
  useEffect(() => {
    setLiveWidth(width);
    liveWidthRef.current = width;
  }, [width]);

  const [resizing, setResizing] = useState(false);

  // One handler for all three handles: "x" (right edge → width), "y" (bottom
  // edge → height), "xy" (corner → both). Pointer capture keeps the drag
  // alive even if the cursor outruns the handle; window listeners are the
  // fallback. The window cursor is locked for the duration so it doesn't
  // flicker between the handle and whatever it passes over.
  const startResize = (e: React.PointerEvent, axis: "x" | "y" | "xy") => {
    e.preventDefault();
    e.stopPropagation();
    setResizing(true);
    const startX = e.clientX;
    const startY = e.clientY;
    const startW = liveWidthRef.current;
    const startH = liveHeightRef.current;
    const colPx = containerRef.current?.offsetWidth ?? 0;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor =
      axis === "xy" ? "nwse-resize" : axis === "x" ? "ew-resize" : "ns-resize";
    document.body.style.userSelect = "none";

    const onMove = (ev: PointerEvent) => {
      if (axis !== "y") {
        const deltaPct = colPx > 0 ? ((ev.clientX - startX) / colPx) * 100 : 0;
        const w = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, startW + deltaPct));
        liveWidthRef.current = w;
        setLiveWidth(w);
      }
      if (axis !== "x") {
        const h = Math.min(
          MAX_HEIGHT,
          Math.max(MIN_HEIGHT, startH + (ev.clientY - startY)),
        );
        liveHeightRef.current = h;
        setLiveHeight(h);
      }
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      setResizing(false);
      if (axis !== "y") onWidthChange?.(Math.round(liveWidthRef.current));
      if (axis !== "x") onHeightChange?.(Math.round(liveHeightRef.current));
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const onSaveDraft = () => {
    onDataChange(draft);
    setEditingData(false);
  };

  // Build chart points from an uploaded CSV/Excel file. CSV is parsed
  // inline (no dependency); .xlsx/.xls lazy-loads SheetJS only when a
  // spreadsheet is actually dropped, so it never weighs down the editor
  // bundle. The grid → {label,value} mapping is the shared pure helper.
  const handleFile = async (file: File) => {
    setUploadError(null);
    setUploading(true);
    try {
      const name = file.name.toLowerCase();
      let points;
      if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
        const XLSX = await import("xlsx");
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: "array" });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const grid = XLSX.utils.sheet_to_json(ws, {
          header: 1,
          blankrows: false,
        }) as unknown[][];
        points = rowsToChartData(grid);
      } else {
        points = parseCsvToChartData(await file.text());
      }
      if (points.length === 0) {
        setUploadError(
          "No chart data found — need a column of labels and a column of numbers.",
        );
        return;
      }
      onDataChange(JSON.stringify(points));
      setEditingData(false);
    } catch {
      setUploadError("Couldn't read that file. Try a .csv, .xlsx or .xls.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      ref={containerRef}
      data-testid="chart-block"
      data-align={align}
      className="my-1 flex"
      style={{ justifyContent: JUSTIFY[align] }}
    >
      <div
        contentEditable={false}
        data-testid="chart-card"
        className={`group/chart relative px-4 py-3 rounded-lg border bg-white dark:bg-gray-900 ${
          resizing
            ? "border-indigo-400 dark:border-indigo-500"
            : "border-gray-200 dark:border-gray-700"
        }`}
        style={{ width: `${liveWidth}%` }}
      >
      <div className="flex items-center justify-between mb-2 gap-3">
        <div
          className="text-sm font-semibold text-gray-900 dark:text-gray-50 min-w-0 truncate"
          contentEditable={editable}
          suppressContentEditableWarning
          onBlur={(e) =>
            onTitleChange(e.currentTarget.innerText.trim() || "Untitled chart")
          }
        >
          {title}
        </div>
        {editable && (
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 disabled:opacity-50"
            >
              {uploading ? "Reading…" : "Upload CSV/Excel"}
            </button>
            <button
              type="button"
              onClick={() => {
                setDraft(dataJson);
                setUploadError(null);
                setEditingData((v) => !v);
              }}
              className="text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
            >
              {editingData ? "Cancel" : "Edit data"}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                // Reset so picking the same file twice re-fires onChange.
                e.target.value = "";
                if (file) void handleFile(file);
              }}
            />
          </div>
        )}
      </div>

      {uploadError && (
        <div className="mb-2 text-xs text-red-500">{uploadError}</div>
      )}

      {editingData && editable ? (
        <div className="flex flex-col gap-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={Math.min(12, Math.max(4, draft.split("\n").length))}
            className="w-full p-2 text-xs font-mono rounded border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
            spellCheck={false}
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onSaveDraft}
              className="px-3 py-1 text-xs font-medium rounded bg-gray-900 text-white hover:bg-gray-800 dark:bg-gray-50 dark:text-gray-900"
            >
              Save
            </button>
            <span className="text-xs text-gray-400 self-center">
              JSON: {`[{"label":"X","value":12}, ...]`}
            </span>
          </div>
        </div>
      ) : (
        <div
          data-testid="chart-canvas"
          style={{ width: "100%", height: liveHeight }}
        >
          <ResponsiveContainer width="100%" height="100%">
            {children(data) as React.ReactElement}
          </ResponsiveContainer>
        </div>
      )}
      {editable && !editingData && (
        <>
          {/* Bottom edge → height. Full-width grab strip in the card padding,
              with a centred pill that fades in on hover (or stays while
              dragging). */}
          <div
            role="separator"
            aria-orientation="horizontal"
            title="Drag to resize height"
            onPointerDown={(e) => startResize(e, "y")}
            className={`absolute bottom-0.5 left-4 right-6 flex h-2.5 cursor-ns-resize items-end justify-center transition-opacity ${
              resizing ? "opacity-100" : "opacity-0 group-hover/chart:opacity-100"
            }`}
          >
            <span className="h-1 w-12 rounded-full bg-gray-300 dark:bg-gray-600" />
          </div>
          {/* Right edge → width. */}
          <div
            role="separator"
            aria-orientation="vertical"
            title="Drag to resize width"
            onPointerDown={(e) => startResize(e, "x")}
            className={`absolute right-0.5 top-4 bottom-6 flex w-2.5 cursor-ew-resize items-center justify-center transition-opacity ${
              resizing ? "opacity-100" : "opacity-0 group-hover/chart:opacity-100"
            }`}
          >
            <span className="h-12 w-1 rounded-full bg-gray-300 dark:bg-gray-600" />
          </div>
          {/* Bottom-right corner → both axes at once (the natural gesture). */}
          <div
            role="separator"
            title="Drag to resize"
            onPointerDown={(e) => startResize(e, "xy")}
            className={`absolute bottom-0 right-0 h-5 w-5 cursor-nwse-resize transition-opacity ${
              resizing ? "opacity-100" : "opacity-0 group-hover/chart:opacity-100"
            }`}
          >
            <span className="absolute bottom-1.5 right-1.5 h-2.5 w-2.5 rounded-br-sm border-b-2 border-r-2 border-gray-400 dark:border-gray-500" />
          </div>
        </>
      )}
      </div>
    </div>
  );
}

interface BodyProps {
  editor: any;
  block: any;
}

export function BarChartBody({ editor, block }: BodyProps) {
  const editable = editor.isEditable;
  const { title, data: dataJson, orientation, height, width, textAlignment } =
    block.props;
  const update = (
    patch: Partial<{
      title: string;
      data: string;
      orientation: string;
      height: number;
      width: number;
    }>,
  ) => editor.updateBlock(block, { props: patch } as any);

  return (
    <ChartShell
      title={title}
      dataJson={dataJson}
      editable={editable}
      height={height}
      onHeightChange={(h) => update({ height: h })}
      width={width}
      onWidthChange={(w) => update({ width: w })}
      align={textAlignment}
      onTitleChange={(t) => update({ title: t })}
      onDataChange={(d) => update({ data: d })}
    >
      {(data) => (
        <BarChart
          data={data}
          layout={orientation === "horizontal" ? "vertical" : "horizontal"}
        >
          {orientation === "horizontal" ? (
            <>
              <XAxis type="number" />
              <YAxis dataKey="label" type="category" width={80} />
            </>
          ) : (
            <>
              <XAxis dataKey="label" />
              <YAxis />
            </>
          )}
          <Tooltip
            cursor={{ fill: "rgba(99,102,241,0.08)" }}
            content={<ChartTooltip />}
          />
          <Bar dataKey="value" fill="#6366f1" radius={[4, 4, 0, 0]} />
        </BarChart>
      )}
    </ChartShell>
  );
}

export function LineChartBody({ editor, block }: BodyProps) {
  const editable = editor.isEditable;
  const { title, data: dataJson, height, width, textAlignment } = block.props;
  const update = (
    patch: Partial<{
      title: string;
      data: string;
      height: number;
      width: number;
    }>,
  ) => editor.updateBlock(block, { props: patch } as any);

  return (
    <ChartShell
      title={title}
      dataJson={dataJson}
      editable={editable}
      height={height}
      onHeightChange={(h) => update({ height: h })}
      width={width}
      onWidthChange={(w) => update({ width: w })}
      align={textAlignment}
      onTitleChange={(t) => update({ title: t })}
      onDataChange={(d) => update({ data: d })}
    >
      {(data) => (
        <LineChart data={data}>
          <XAxis dataKey="label" />
          <YAxis />
          <Tooltip content={<ChartTooltip />} />
          <Line
            type="monotone"
            dataKey="value"
            stroke="#6366f1"
            strokeWidth={2}
            dot={{ r: 4 }}
          />
        </LineChart>
      )}
    </ChartShell>
  );
}

export function DonutChartBody({ editor, block }: BodyProps) {
  const editable = editor.isEditable;
  const { title, data: dataJson, height, width, textAlignment } = block.props;
  const update = (
    patch: Partial<{
      title: string;
      data: string;
      height: number;
      width: number;
    }>,
  ) => editor.updateBlock(block, { props: patch } as any);

  return (
    <ChartShell
      title={title}
      dataJson={dataJson}
      editable={editable}
      height={height}
      onHeightChange={(h) => update({ height: h })}
      width={width}
      onWidthChange={(w) => update({ width: w })}
      align={textAlignment}
      onTitleChange={(t) => update({ title: t })}
      onDataChange={(d) => update({ data: d })}
    >
      {(data) => {
        const total = data.reduce((sum, d) => sum + d.value, 0);
        return (
        // Percentage radii so the donut grows with the container (resize /
        // auto-fit). Legend sits in a scrollable right column so a long
        // category list can never crush the pie into a sliver.
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="label"
            innerRadius="55%"
            outerRadius="80%"
            paddingAngle={2}
          >
            {data.map((_, idx) => (
              <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
            ))}
          </Pie>
          <Tooltip content={<ChartTooltip total={total} />} />
          <Legend
            layout="vertical"
            align="right"
            verticalAlign="middle"
            wrapperStyle={{
              maxHeight: "100%",
              overflowY: "auto",
              paddingLeft: 8,
              fontSize: 12,
            }}
          />
        </PieChart>
        );
      }}
    </ChartShell>
  );
}
