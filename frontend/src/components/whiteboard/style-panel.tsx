import type { Style } from "./types";

// Colours and line settings, for the selection or for the next thing you draw.

const strokes = ["#1d2721", "#c4532f", "#1f6b47", "#2b7a78", "#b7791f", "#8b5e3c", "#ffffff"];
const fills = ["transparent", "#fde68a", "#bbf7d0", "#fecaca", "#fed7aa", "#e7e0d2", "#ffffff"];

const swatch = "h-6 w-6 cursor-pointer rounded-md border border-line aria-pressed:ring-2 aria-pressed:ring-forest aria-pressed:ring-offset-1";
const chip = "cursor-pointer rounded-md border border-line px-2 py-1 text-xs font-semibold aria-pressed:border-forest aria-pressed:bg-forest aria-pressed:text-white";

// a red line shows "no fill"
const paint = (color: string) =>
  color === "transparent"
    ? { background: "linear-gradient(135deg, #fff 45%, #c4532f 47%, #c4532f 53%, #fff 55%)" }
    : { backgroundColor: color };

function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-xs font-semibold text-muted">{title}</legend>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </fieldset>
  );
}

export function StylePanel({ style, onChange }: { style: Style; onChange: (changes: Partial<Style>) => void }) {
  return (
    <div className="space-y-3">
      <Row title="Line and text">
        {strokes.map((c) => (
          <button key={c} onClick={() => onChange({ stroke: c })} aria-pressed={style.stroke === c} aria-label={`Line colour ${c}`} className={swatch} style={paint(c)} />
        ))}
      </Row>
      <Row title="Fill">
        {fills.map((c) => (
          <button key={c} onClick={() => onChange({ fill: c })} aria-pressed={style.fill === c} aria-label={c === "transparent" ? "No fill" : `Fill colour ${c}`} className={swatch} style={paint(c)} />
        ))}
      </Row>
      <Row title="Thickness">
        {[
          [1, "Thin"],
          [2, "Medium"],
          [5, "Bold"],
        ].map(([width, name]) => (
          <button key={width} onClick={() => onChange({ strokeWidth: width as number })} aria-pressed={style.strokeWidth === width} className={chip}>
            {name}
          </button>
        ))}
        <button onClick={() => onChange({ dashed: !style.dashed })} aria-pressed={style.dashed} className={chip}>
          Dashed
        </button>
      </Row>
      <Row title="Text size">
        {[
          [12, "S"],
          [16, "M"],
          [24, "L"],
          [40, "XL"],
        ].map(([size, name]) => (
          <button key={size} onClick={() => onChange({ fontSize: size as number })} aria-pressed={style.fontSize === size} className={chip}>
            {name}
          </button>
        ))}
      </Row>
      <Row title="See-through">
        {[1, 0.6, 0.3].map((opacity) => (
          <button key={opacity} onClick={() => onChange({ opacity })} aria-pressed={style.opacity === opacity} className={chip}>
            {opacity * 100}%
          </button>
        ))}
      </Row>
    </div>
  );
}
