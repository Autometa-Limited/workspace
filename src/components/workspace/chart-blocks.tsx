"use client";

import { createReactBlockSpec } from "@blocknote/react";
import dynamic from "next/dynamic";

const DEFAULT_DATA_JSON = JSON.stringify([
  { label: "Q1", value: 45 },
  { label: "Q2", value: 62 },
  { label: "Q3", value: 58 },
  { label: "Q4", value: 71 },
]);

function ChartSkeleton() {
  return (
    <div
      contentEditable={false}
      className="my-1 px-4 py-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
    >
      <div className="h-[280px] animate-pulse bg-gray-50 dark:bg-gray-800 rounded" />
    </div>
  );
}

const BarChartBody = dynamic(
  () => import("./chart-blocks-inner").then((m) => m.BarChartBody),
  { ssr: false, loading: () => <ChartSkeleton /> },
);

const LineChartBody = dynamic(
  () => import("./chart-blocks-inner").then((m) => m.LineChartBody),
  { ssr: false, loading: () => <ChartSkeleton /> },
);

const DonutChartBody = dynamic(
  () => import("./chart-blocks-inner").then((m) => m.DonutChartBody),
  { ssr: false, loading: () => <ChartSkeleton /> },
);

export const BarChartBlock = createReactBlockSpec(
  {
    type: "barChart" as const,
    propSchema: {
      title: { default: "Bar chart" },
      data: { default: DEFAULT_DATA_JSON },
      height: { default: 280 },
      width: { default: 100 },
      // Use BlockNote's canonical textAlignment spec so the formatting
      // toolbar's built-in left/center/right buttons recognise the chart and
      // drive it — same toolbar as Comment, no in-chart toolbar needed.
      textAlignment: {
        default: "left" as const,
        values: ["left", "center", "right", "justify"] as const,
      },
      orientation: {
        default: "vertical" as const,
        values: ["vertical", "horizontal"] as const,
      },
    },
    content: "none",
  },
  {
    render: (props) => (
      <BarChartBody editor={props.editor} block={props.block} />
    ),
  },
);

export const LineChartBlock = createReactBlockSpec(
  {
    type: "lineChart" as const,
    propSchema: {
      title: { default: "Line chart" },
      data: { default: DEFAULT_DATA_JSON },
      height: { default: 280 },
      width: { default: 100 },
      // Use BlockNote's canonical textAlignment spec so the formatting
      // toolbar's built-in left/center/right buttons recognise the chart and
      // drive it — same toolbar as Comment, no in-chart toolbar needed.
      textAlignment: {
        default: "left" as const,
        values: ["left", "center", "right", "justify"] as const,
      },
    },
    content: "none",
  },
  {
    render: (props) => (
      <LineChartBody editor={props.editor} block={props.block} />
    ),
  },
);

export const DonutChartBlock = createReactBlockSpec(
  {
    type: "donutChart" as const,
    propSchema: {
      title: { default: "Donut chart" },
      data: { default: DEFAULT_DATA_JSON },
      height: { default: 280 },
      width: { default: 100 },
      // Use BlockNote's canonical textAlignment spec so the formatting
      // toolbar's built-in left/center/right buttons recognise the chart and
      // drive it — same toolbar as Comment, no in-chart toolbar needed.
      textAlignment: {
        default: "left" as const,
        values: ["left", "center", "right", "justify"] as const,
      },
    },
    content: "none",
  },
  {
    render: (props) => (
      <DonutChartBody editor={props.editor} block={props.block} />
    ),
  },
);
