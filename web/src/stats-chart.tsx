import { defineChart, dot, rect, text } from "@tanstack/charts";
import { Chart } from "@tanstack/charts/react";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { useMemo } from "react";
import type { Model, Span } from "./stats-model";

const HEIGHT = 500;
const INK = "#47527a";
const MUTED = "#737373";

/** Vertical positions, on a scale of 0 (bottom) to 108 (top). */
const BASE = 5;
const BAR_MIN = 4;
const BAR_MAX = 56;
const COLUMN_MIN = 66;
const COLUMN_MAX = 97;
const DOTS_FROM = 66;
const DOTS_HEIGHT = 25;

const middle = (s: Span) => (s.start + s.end) / 2;
/** A stable pseudo-random number in [0, 1) for the i-th dot. */
const scatter = (i: number) => {
  // Integer finaliser of MurmurHash3: neighbouring indexes must not line up.
  let h = Math.imul((i + 1) ^ ((i + 1) >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
};

export function StatsChart({ model, label }: { model: Model; label: string }) {
  const definition = useMemo(() => {
    const maxColumn = Math.max(1, ...model.columns.map((c) => c.count));
    const maxBar = Math.max(1, ...model.bars.map((b) => b.count));
    const columnTop = (c: Span) => COLUMN_MIN + (COLUMN_MAX - COLUMN_MIN) * (c.count / maxColumn);
    const bars = model.bars.filter((b) => b.count > 0);
    const dots = model.reads.map((time, i) => ({ id: i, time, y: DOTS_FROM + DOTS_HEIGHT * scatter(i) }));

    return defineChart({
      focus: false,
      keyboard: false,
      pointer: false,
      chart: ({ width }) => {
        // Narrow cards have no room for a number on every bar.
        const roomy = width / model.bars.length >= 16;
        return {
          margin: 0,
          guides: false,
          scales: {
            x: { scale: scaleLinear().domain([model.start, model.end]) },
            y: { scale: scaleLinear().domain([0, 108]) },
          },
          marks: [
            rect(model.columns, {
              id: "columns",
              x1: "start",
              x2: "end",
              y1: () => BASE,
              y2: columnTop,
              fill: "#eef0fb",
              inset: 2,
              radius: 6,
            }),
            rect(bars, {
              id: "bars",
              x1: "start",
              x2: "end",
              y1: () => BASE,
              y2: (b: Span) => BASE + BAR_MIN + (BAR_MAX - BAR_MIN) * (b.count / maxBar),
              fill: "#a9b4da",
              inset: 1.5,
              radius: 5,
            }),
            dot(dots, {
              id: "reads",
              x: "time",
              y: "y",
              key: "id",
              r: width < 600 ? 2.5 : 4,
              fill: "#5069c8",
              fillOpacity: 0.42,
            }),
            text(model.columns, {
              id: "column-labels",
              x: "start",
              y: () => 104,
              text: "label",
              anchor: "start",
              dx: 8,
              fill: MUTED,
              fontSize: width < 600 ? 10 : 14,
            }),
            text(model.columns, {
              id: "column-counts",
              x: "start",
              y: columnTop,
              text: "count",
              anchor: "start",
              dx: 9,
              dy: 18,
              fill: INK,
              fontSize: width < 600 ? 12 : 18,
              fontWeight: 600,
            }),
            text(roomy ? bars : [], {
              id: "bar-counts",
              x: middle,
              y: () => BASE,
              text: "count",
              dy: -12,
              fill: "#171717",
              fontSize: 11,
              fontWeight: 600,
            }),
            text(roomy ? model.bars : [], {
              id: "bar-labels",
              x: middle,
              y: () => 1.5,
              text: "label",
              fill: MUTED,
              fontSize: 11,
            }),
          ],
        };
      },
    });
  }, [model]);

  return <Chart definition={definition} height={HEIGHT} initialWidth={1160} ariaLabel={label} />;
}
