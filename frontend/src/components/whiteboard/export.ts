import type { Box } from "./geometry";

// Saves the board as a picture (SVG or PNG).

const PADDING = 32;

const buildSvg = (content: SVGGElement, box: Box) => {
  const ns = "http://www.w3.org/2000/svg";
  const width = Math.ceil(box.w + PADDING * 2);
  const height = Math.ceil(box.h + PADDING * 2);
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("xmlns", ns);
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  svg.setAttribute("viewBox", `${box.x - PADDING} ${box.y - PADDING} ${width} ${height}`);

  const background = document.createElementNS(ns, "rect");
  background.setAttribute("x", String(box.x - PADDING));
  background.setAttribute("y", String(box.y - PADDING));
  background.setAttribute("width", String(width));
  background.setAttribute("height", String(height));
  background.setAttribute("fill", "#ffffff");

  const copy = content.cloneNode(true) as SVGGElement;
  copy.removeAttribute("transform"); // ignore how you have zoomed
  svg.append(background, copy);
  return { text: new XMLSerializer().serializeToString(svg), width, height };
};

const save = (blob: Blob, name: string) => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};

const safeName = (title: string) => title.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "board";

export const exportSvg = (content: SVGGElement, box: Box, title: string) =>
  save(new Blob([buildSvg(content, box).text], { type: "image/svg+xml" }), `${safeName(title)}.svg`);

export const exportPng = (content: SVGGElement, box: Box, title: string) =>
  new Promise<void>((resolve, reject) => {
    const { text, width, height } = buildSvg(content, box);
    // twice as sharp, but never bigger than browsers can handle
    const scale = Math.min(2, 8000 / Math.max(width, height));
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = width * scale;
      canvas.height = height * scale;
      canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (!blob) return reject(new Error("Could not make the picture"));
        save(blob, `${safeName(title)}.png`);
        resolve();
      });
    };
    image.onerror = () => reject(new Error("Could not make the picture"));
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
  });
