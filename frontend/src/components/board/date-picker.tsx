"use client";

import { useState } from "react";

// Our own small calendar. It opens inside the form, so it looks the same
// in every browser and never covers the other boxes.

// dates are kept as text like "2026-12-31", which is what the backend wants
const toText = (date: Date) => date.toLocaleDateString("en-CA");
const toDate = (text: string) => new Date(`${text}T00:00:00`); // local time

const daysFromNow = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return toText(date);
};

const shortcuts = [
  { label: "Today", days: 0 },
  { label: "Tomorrow", days: 1 },
  { label: "Next week", days: 7 },
];

const chip = "cursor-pointer rounded-lg border border-line px-3 py-1.5 text-xs font-semibold hover:border-forest";

export function DatePicker({ name, defaultValue = "" }: { name: string; defaultValue?: string }) {
  const [value, setValue] = useState(defaultValue);
  const [isOpen, setIsOpen] = useState(false);
  // first day of the month we are looking at
  const [month, setMonth] = useState(() => {
    const start = defaultValue ? toDate(defaultValue) : new Date();
    return new Date(start.getFullYear(), start.getMonth(), 1);
  });

  const pick = (text: string) => {
    setValue(text);
    setIsOpen(false);
  };

  const changeMonth = (step: number) =>
    setMonth(new Date(month.getFullYear(), month.getMonth() + step, 1));

  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  // empty boxes before day 1, because our week starts on Monday
  const blanks = (month.getDay() + 6) % 7;

  return (
    <div>
      <p className="mb-1.5 text-sm font-medium">Due date</p>
      {/* the form reads the chosen date from here */}
      <input type="hidden" name={name} value={value} />

      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        className="w-full cursor-pointer rounded-xl border border-line bg-white px-3.5 py-2.5 text-left text-sm hover:border-forest"
      >
        {value ? (
          toDate(value).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "long", year: "numeric" })
        ) : (
          <span className="text-muted">Choose a date</span>
        )}
      </button>

      {isOpen && (
        // scroll it into view if the popup is taller than the screen
        <div ref={(el) => el?.scrollIntoView({ block: "nearest" })} className="mt-2 rounded-xl border border-line bg-white p-3">
          <div className="flex flex-wrap gap-2">
            {shortcuts.map((s) => (
              <button key={s.label} type="button" onClick={() => pick(daysFromNow(s.days))} className={chip}>
                {s.label}
              </button>
            ))}
            {value && (
              <button type="button" onClick={() => pick("")} className={`${chip} ml-auto text-clay`}>
                Clear
              </button>
            )}
          </div>

          <div className="mt-3 flex items-center justify-between">
            <button type="button" onClick={() => changeMonth(-1)} aria-label="Previous month" className={chip}>
              &larr;
            </button>
            <p className="text-sm font-semibold">
              {month.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
            </p>
            <button type="button" onClick={() => changeMonth(1)} aria-label="Next month" className={chip}>
              &rarr;
            </button>
          </div>

          <div className="mt-2 grid grid-cols-7 gap-1 text-center text-sm">
            {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((day) => (
              <span key={day} className="text-xs font-semibold text-muted">{day}</span>
            ))}
            {Array.from({ length: blanks }, (_, i) => (
              <span key={`blank-${i}`} />
            ))}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const date = new Date(month.getFullYear(), month.getMonth(), i + 1);
              const text = toText(date);
              return (
                <button
                  key={text}
                  type="button"
                  onClick={() => pick(text)}
                  aria-label={date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}
                  aria-pressed={text === value}
                  className={`cursor-pointer rounded-lg py-1.5 aria-pressed:bg-forest aria-pressed:font-bold aria-pressed:text-white ${text === daysFromNow(0) ? "ring-1 ring-clay" : ""} hover:bg-moss/25`}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
