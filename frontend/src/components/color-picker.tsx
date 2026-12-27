// The round colour buttons used when creating or editing a project.

const colors = [
  { value: "#1f6b47", name: "Forest" },
  { value: "#c4532f", name: "Clay" },
  { value: "#e9a23b", name: "Honey" },
  { value: "#2b7a78", name: "Teal" },
  { value: "#8aa66b", name: "Moss" },
  { value: "#8b5e3c", name: "Walnut" },
];

export function ColorPicker({ defaultValue }: { defaultValue?: string | null }) {
  const selected = colors.some((c) => c.value === defaultValue?.toLowerCase())
    ? defaultValue!.toLowerCase()
    : colors[0].value;

  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">Colour</legend>
      <div className="flex gap-3">
        {colors.map((color) => (
          <label key={color.value} title={color.name} className="cursor-pointer">
            <input type="radio" name="color" value={color.value} defaultChecked={color.value === selected} aria-label={color.name} className="peer sr-only" />
            <span
              className="block h-8 w-8 rounded-full ring-offset-2 ring-offset-card peer-checked:ring-2 peer-checked:ring-ink peer-focus-visible:ring-2 peer-focus-visible:ring-clay"
              style={{ backgroundColor: color.value }}
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}
