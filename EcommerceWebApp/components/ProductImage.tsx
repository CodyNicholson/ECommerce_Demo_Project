// Product "photography" for the demo: a gradient in the product's color with a category glyph.
// Swap this for <Image src={product.imageUrl} /> once real images are uploaded.

const COLORS: Record<string, string> = {
  "arctic white": "#eef2f5", black: "#2b2b2b", blue: "#3b6fb6", brass: "#b5913f", brown: "#7a5236", "brushed steel": "#a9adb1",
  "cast iron": "#3d3b3a", charcoal: "#45484c", copper: "#b8693f", coral: "#f08070", "desert tan": "#c9ab7f", "dusty rose": "#d8a1a4",
  forest: "#2f5d3a", "forest green": "#2f5d3a", "glacier blue": "#8fb8d8", graphite: "#55585c", gunmetal: "#53575c", "heather gray": "#a3a6aa",
  ivory: "#f3ecdc", lavender: "#b9a7d6", "matte black": "#252525", "matte white": "#f1f1ef", "midnight blue": "#1f2c4c", moss: "#6b7a3c",
  natural: "#d9c7a7", navy: "#22314f", oak: "#c59b62", oat: "#dccdb2", ocean: "#2f7f9f", olive: "#6b6b3a", orange: "#e8772e",
  "red clay": "#a4533b", rust: "#a44e2a", sand: "#d8c49c", silver: "#c4c7ca", slate: "#5d6872", "slate blue": "#5f7896",
  "space gray": "#6d7075", stainless: "#b8bcc0", stone: "#b3aa9c", teal: "#2b8a87", terracotta: "#c46a48", walnut: "#6b4a32",
  white: "#f4f4f2", sage: "#9cae8f", "sage green": "#9cae8f", burgundy: "#6e2433", sky: "#8cc3e8",
};

const GLYPHS: Record<string, string> = {
  "headphones-and-audio": "🎧", "smart-home": "🏠", "computer-accessories": "⌨️", "cameras-and-drones": "📷",
  cookware: "🍳", "coffee-and-tea": "☕", "bedding-and-bath": "🛏️", "home-decor": "🪴",
  "tents-and-shelter": "⛺", backpacks: "🎒", "camp-kitchen": "🔥", "lighting-and-navigation": "🔦",
  "men-s-clothing": "👕", "women-s-clothing": "👗", outerwear: "🧥", footwear: "👟",
  "yoga-and-recovery": "🧘", "strength-training": "🏋️", "cardio-and-wearables": "⌚",
  "notebooks-and-journals": "📓", "pens-and-writing": "🖋️", "desk-and-organization": "🗂️",
};

export function categoryGlyph(slug: string | null | undefined) {
  return (slug && GLYPHS[slug]) || "🛍️";
}

export default function ProductImage({
  categorySlug,
  color,
  name,
  size = "md",
}: {
  categorySlug: string | null | undefined;
  color: string | null | undefined;
  name: string;
  size?: "sm" | "md" | "lg";
}) {
  const base = (color && COLORS[color.toLowerCase()]) || "#9aa5a0";
  const glyphSize = size === "lg" ? "text-8xl" : size === "sm" ? "text-3xl" : "text-6xl";
  return (
    <div
      role="img"
      aria-label={name}
      className="relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-xl"
      style={{ background: `radial-gradient(circle at 30% 25%, #ffffffcc 0%, ${base}55 45%, ${base} 100%)` }}
    >
      <span className={`${glyphSize} drop-shadow-sm select-none`} aria-hidden>
        {categoryGlyph(categorySlug)}
      </span>
    </div>
  );
}
