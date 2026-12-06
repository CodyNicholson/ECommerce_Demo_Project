#!/usr/bin/env node
// ---------------------------------------------------------------------------
// Deterministic seed-data generator for the Harbor & Pine Co. demo database.
// Usage:  node generate-seed.mjs   ->  writes ../02_seed.sql
// Uses a seeded PRNG, so the output is identical on every run.
// ---------------------------------------------------------------------------
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', '02_seed.sql');
const REFERENCE_NOW = new Date('2026-12-05T22:00:00Z'); // "today" for the seeded history
const HISTORY_START = new Date('2024-12-01T00:00:00Z');
const ORDER_COUNT = 6500;
const CUSTOMER_COUNT = 450;

// ---------------------------------------------------------------- PRNG helpers
let seed = 20241201;
function rand() { // mulberry32
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (min, max) => Math.floor(rand() * (max - min + 1)) + min;
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const chance = (p) => rand() < p;
const round2 = (n) => Math.round(n * 100) / 100;
function weighted(pairs) { // [[value, weight], ...]
  const total = pairs.reduce((s, [, w]) => s + w, 0);
  let r = rand() * total;
  for (const [v, w] of pairs) { if ((r -= w) < 0) return v; }
  return pairs[pairs.length - 1][0];
}
function sample(arr, n) {
  const copy = [...arr]; const out = [];
  while (out.length < n && copy.length) out.push(copy.splice(Math.floor(rand() * copy.length), 1)[0]);
  return out;
}
const pad = (n, w) => String(n).padStart(w, '0');
const slugify = (s) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
const addDays = (d, days) => new Date(d.getTime() + days * 86400000);
const addHours = (d, h) => new Date(d.getTime() + h * 3600000);
const iso = (d) => d.toISOString();
const dateOnly = (d) => d.toISOString().slice(0, 10);
function priceEnding(n) { // realistic retail price points, e.g. 49.99, 129.00
  if (n < 20) return round2(Math.floor(n) + 0.99);
  if (n < 200) return round2(Math.floor(n / 5) * 5 + 4.99);
  return round2(Math.floor(n / 10) * 10 + 9.99);
}
function upcWithCheck(base11) {
  const d = base11.split('').map(Number);
  const sum = d.reduce((s, x, i) => s + x * (i % 2 === 0 ? 3 : 1), 0);
  return base11 + ((10 - (sum % 10)) % 10);
}

// ---------------------------------------------------------------- SQL helpers
function lit(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NULL';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (v instanceof Date) return `'${iso(v)}'`;
  if (typeof v === 'object') return `'${JSON.stringify(v).replace(/'/g, "''")}'::jsonb`;
  return `'${String(v).replace(/'/g, "''")}'`;
}
const out = [];
function insert(table, columns, rows, chunk = 500) {
  if (!rows.length) return;
  out.push(`-- ${table}: ${rows.length} rows`);
  for (let i = 0; i < rows.length; i += chunk) {
    const values = rows.slice(i, i + chunk).map((r) => `(${columns.map((c) => lit(r[c])).join(', ')})`);
    out.push(`INSERT INTO ${table} (${columns.join(', ')}) VALUES\n${values.join(',\n')};`);
  }
  out.push('');
}

// =============================================================================
// Reference data
// =============================================================================
const brands = [
  ['Aurora Audio', 'USA'], ['Lumen & Co.', 'USA'], ['Northbeam', 'Canada'], ['Kestrel Labs', 'USA'],
  ['Copperleaf Kitchen', 'USA'], ['Hearthstone Home', 'USA'], ['Bramble & Bean', 'Italy'], ['Linen Lane', 'Portugal'],
  ['Ridgeline Gear', 'USA'], ['Trailcraft', 'USA'], ['Basalt Outdoor', 'Norway'], ['Driftwood Apparel', 'USA'],
  ['Meridian Threads', 'USA'], ['Fjord Outerwear', 'Sweden'], ['Stride Lab', 'USA'], ['Flowstate Fitness', 'USA'],
  ['IronOak Athletics', 'USA'], ['Inkwell Paper Co.', 'Japan'], ['Atlas Desk Works', 'Germany'], ['Pixelpine', 'USA'],
].map(([name, country], i) => ({ brand_id: i + 1, name, country, website: `https://www.${slugify(name).replace(/-/g, '')}.example.com` }));
const brandByName = Object.fromEntries(brands.map((b) => [b.name, b]));

const suppliers = [
  ['Pacific Rim Distribution', 10], ['Great Lakes Wholesale', 6], ['Evergreen Sourcing Ltd.', 21],
  ['Summit Supply Partners', 8], ['Atlantic Trade Group', 14], ['Mesa Logistics & Supply', 9],
].map(([name, lead], i) => ({
  supplier_id: i + 1, name, contact_email: `orders@${slugify(name).split('-')[0]}.example.com`,
  phone: `(555) 1${pad(i + 10, 2)}-${pad(int(1000, 9999), 4)}`, lead_time_days: lead,
}));

// Category tree: [top name, description, emoji-free, [ [sub name, brandNames[], colors[], items[] ] ] ]
// item: [base name, min price, max price, weight kg, short description, features[]]
const catalog = [
  ['Electronics', 'Headphones, smart home devices and the accessories that keep you connected.', [
    ['Headphones & Audio', ['Aurora Audio', 'Northbeam'], ['Matte Black', 'Arctic White', 'Midnight Blue', 'Sage Green'], [
      ['Wireless Noise-Cancelling Headphones', 179, 349, 0.31, 'Over-ear headphones with adaptive noise cancellation and 40-hour battery life.', ['Adaptive ANC', '40-hour battery', 'USB-C fast charge', 'Multipoint Bluetooth 5.3']],
      ['True Wireless Earbuds', 79, 199, 0.06, 'Compact earbuds with a pocketable charging case and IPX4 sweat resistance.', ['IPX4 rated', '8h + 24h battery', 'Wireless charging case', 'Transparency mode']],
      ['Portable Bluetooth Speaker', 49, 149, 0.62, 'Rugged, waterproof speaker with 360-degree sound for the trail or the patio.', ['IP67 waterproof', '20-hour playtime', 'Stereo pairing', 'Built-in mic']],
      ['Bookshelf Speaker Pair', 199, 399, 6.1, 'Powered bookshelf speakers with Wi-Fi streaming and a built-in phono preamp.', ['Wi-Fi + Bluetooth', 'Phono input', 'HDMI ARC', 'Room calibration']],
      ['Studio Monitor Headphones', 99, 189, 0.28, 'Closed-back reference headphones with a flat response for mixing and podcasting.', ['50mm drivers', 'Detachable cable', 'Fold-flat design', 'Velour pads']],
    ]],
    ['Smart Home', ['Kestrel Labs', 'Lumen & Co.'], ['White', 'Charcoal'], [
      ['Smart Video Doorbell', 99, 199, 0.4, '1080p HDR doorbell with package detection and two-way talk.', ['1080p HDR', 'Package detection', 'Night vision', 'Works with voice assistants']],
      ['Smart Thermostat', 129, 249, 0.35, 'Learning thermostat that adapts to your schedule and cuts energy costs.', ['Learns your schedule', 'Energy reports', 'Remote sensors', 'Matter certified']],
      ['Wi-Fi Smart Plug (4-Pack)', 24, 49, 0.3, 'Turn any outlet into a smart outlet with schedules and energy monitoring.', ['Energy monitoring', 'No hub required', 'Scheduling', 'Away mode']],
      ['Indoor Security Camera', 39, 99, 0.2, '2K indoor camera with privacy shutter and person detection.', ['2K resolution', 'Privacy shutter', 'Person detection', 'Local storage']],
      ['Smart LED Bulb Starter Kit', 49, 99, 0.5, 'Color-changing bulbs with a bridge for whole-home lighting scenes.', ['16M colors', 'Scenes & schedules', 'Voice control', 'Includes bridge']],
    ]],
    ['Computer Accessories', ['Pixelpine', 'Kestrel Labs'], ['Space Gray', 'Silver', 'Graphite'], [
      ['Mechanical Keyboard', 89, 179, 1.0, 'Hot-swappable mechanical keyboard with PBT keycaps and per-key backlighting.', ['Hot-swap switches', 'PBT keycaps', 'Tri-mode connection', 'Aluminum frame']],
      ['Ergonomic Wireless Mouse', 39, 99, 0.14, 'Sculpted wireless mouse with a silent scroll wheel and 70-day battery.', ['Silent clicks', 'Multi-device', '70-day battery', '4000 DPI sensor']],
      ['USB-C Docking Station', 129, 249, 0.45, 'Single-cable dock with dual 4K outputs, Ethernet and 100W pass-through charging.', ['Dual 4K', '100W PD', 'Gigabit Ethernet', 'SD card reader']],
      ['27" 4K Monitor', 299, 549, 6.2, 'Color-accurate 4K IPS monitor with USB-C power delivery.', ['4K IPS', '99% sRGB', 'USB-C 65W', 'Height adjustable stand']],
      ['1080p Webcam', 49, 129, 0.16, 'Full HD webcam with auto light correction and dual noise-reducing mics.', ['1080p 60fps', 'Auto light correction', 'Dual mics', 'Privacy cover']],
    ]],
    ['Cameras & Drones', ['Northbeam', 'Pixelpine'], ['Black', 'Slate'], [
      ['Action Camera 5K', 249, 399, 0.15, 'Waterproof 5K action camera with horizon-lock stabilization.', ['5.3K video', 'Waterproof to 10m', 'Horizon lock', 'Front display']],
      ['Mini Folding Drone', 349, 599, 0.25, 'Sub-250g folding drone with a 4K gimbal camera and 34-minute flights.', ['Under 250g', '4K gimbal', '34-min flight', 'Obstacle sensing']],
      ['Instant Film Camera', 69, 129, 0.45, 'Retro instant camera with automatic exposure and selfie mirror.', ['Auto exposure', 'Selfie mirror', 'Built-in flash', 'Uses mini film']],
      ['Camera Sling Bag', 59, 119, 0.7, 'Weather-resistant sling with customizable padded dividers.', ['Weatherproof shell', 'Quick side access', 'Tablet sleeve', 'Padded dividers']],
    ]],
  ]],
  ['Home & Kitchen', 'Cookware, coffee gear, bedding and decor for a well-lived home.', [
    ['Cookware', ['Copperleaf Kitchen', 'Hearthstone Home'], ['Stainless', 'Matte Black', 'Copper', 'Cast Iron'], [
      ['10-Piece Tri-Ply Cookware Set', 299, 599, 11.0, 'Tri-ply stainless set that heats evenly and goes from stovetop to oven.', ['Tri-ply construction', 'Oven safe to 500F', 'Induction ready', 'Dishwasher safe']],
      ['12" Cast Iron Skillet', 34, 69, 3.6, 'Pre-seasoned cast iron skillet built to last for generations.', ['Pre-seasoned', 'Oven & campfire safe', 'Helper handle', 'Lifetime warranty']],
      ['Enameled Dutch Oven 5.5 qt', 89, 249, 5.4, 'Enameled cast iron Dutch oven for braises, bread and soups.', ['5.5 quart', 'Enameled interior', 'Oven safe to 500F', 'Tight-fitting lid']],
      ['Nonstick Fry Pan Duo', 49, 99, 1.8, 'Ceramic nonstick 8" and 10" pans, free of PFAS.', ['PFAS-free ceramic', 'Stay-cool handles', 'Induction ready', 'Dishwasher safe']],
      ['Chef Knife 8"', 59, 149, 0.25, 'German steel chef knife with a full tang and ergonomic handle.', ['German steel', 'Full tang', 'Hand sharpened', 'Includes sheath']],
    ]],
    ['Coffee & Tea', ['Bramble & Bean', 'Copperleaf Kitchen'], ['Brushed Steel', 'Matte White', 'Black'], [
      ['Burr Coffee Grinder', 99, 199, 2.3, 'Conical burr grinder with 40 grind settings from espresso to cold brew.', ['40 settings', 'Conical burrs', 'Low retention', 'Timer dosing']],
      ['Pour-Over Coffee Kit', 39, 79, 1.0, 'Everything you need for a perfect pour-over: dripper, carafe and filters.', ['Glass carafe', 'Ceramic dripper', '100 filters', 'Gooseneck pour']],
      ['Electric Gooseneck Kettle', 59, 129, 1.1, 'Variable-temperature gooseneck kettle with a 60-minute hold.', ['Variable temp', '60-min hold', 'Precision spout', '0.9 L capacity']],
      ['Espresso Machine', 349, 699, 9.5, 'Semi-automatic espresso machine with a built-in steam wand.', ['15-bar pump', 'PID temperature control', 'Steam wand', '58mm portafilter']],
      ['Loose Leaf Tea Sampler', 19, 39, 0.4, 'Twelve single-origin loose leaf teas in resealable tins.', ['12 varieties', 'Single origin', 'Resealable tins', 'Brewing guide']],
    ]],
    ['Bedding & Bath', ['Linen Lane', 'Hearthstone Home'], ['Oat', 'Slate Blue', 'Sage', 'Ivory'], [
      ['Stonewashed Linen Sheet Set', 149, 299, 2.4, 'Breathable French linen sheets that get softer with every wash.', ['100% French flax', 'Stonewashed', 'Deep pockets', 'OEKO-TEX certified']],
      ['Down Alternative Comforter', 99, 199, 2.8, 'All-season comforter with hypoallergenic fill and corner loops.', ['Hypoallergenic', 'All-season weight', 'Corner loops', 'Machine washable']],
      ['Turkish Cotton Towel Set', 49, 99, 2.0, 'Plush 6-piece towel set woven from long-staple Turkish cotton.', ['6-piece set', 'Turkish cotton', '650 GSM', 'Quick dry']],
      ['Waffle Knit Bathrobe', 59, 99, 1.1, 'Lightweight waffle robe for spa days at home.', ['Waffle knit', 'Two pockets', 'Shawl collar', 'Unisex fit']],
    ]],
    ['Home Decor', ['Hearthstone Home', 'Lumen & Co.'], ['Natural', 'Terracotta', 'Black', 'Brass'], [
      ['Ceramic Table Lamp', 79, 159, 3.0, 'Hand-glazed ceramic lamp with a linen drum shade.', ['Hand glazed', 'Linen shade', '3-way switch', 'LED bulb included']],
      ['Wool Throw Blanket', 69, 139, 1.2, 'Soft merino-blend throw with fringed edges.', ['Merino blend', 'Fringed edges', '50" x 70"', 'Dry clean']],
      ['Soy Wax Candle Trio', 29, 59, 1.0, 'Three hand-poured soy candles with cotton wicks.', ['Soy wax', '45-hour burn', 'Cotton wicks', 'Reusable jars']],
      ['Woven Storage Basket Set', 39, 79, 1.5, 'Set of three seagrass baskets for tidy shelves.', ['Seagrass', 'Set of 3', 'Handles', 'Foldable']],
      ['Framed Botanical Prints', 59, 129, 2.2, 'Set of two archival botanical prints in oak frames.', ['Archival inks', 'Oak frames', '16" x 20"', 'Ready to hang']],
    ]],
  ]],
  ['Outdoor & Camping', 'Tents, packs and camp kitchen essentials for weekend trips and long hauls.', [
    ['Tents & Shelter', ['Ridgeline Gear', 'Basalt Outdoor'], ['Forest Green', 'Desert Tan', 'Glacier Blue'], [
      ['2-Person Backpacking Tent', 199, 399, 1.6, 'Freestanding ultralight tent with two doors and two vestibules.', ['1.6 kg trail weight', 'Two doors', 'Freestanding', 'Color-coded clips']],
      ['4-Person Family Camping Tent', 179, 349, 6.5, 'Spacious cabin tent with near-vertical walls and a rainfly.', ['Near-vertical walls', 'Full rainfly', 'Room divider', 'Gear loft']],
      ['Ultralight Hammock', 49, 99, 0.5, 'Packable hammock with tree straps and a built-in stuff sack.', ['Includes straps', '180 kg capacity', 'Ripstop nylon', 'Stuff sack']],
      ['Camping Tarp Shelter', 59, 119, 0.7, 'Versatile silnylon tarp for rain cover or minimalist shelter.', ['Silnylon', '10 tie-outs', 'Stakes included', '3 x 3 m']],
    ]],
    ['Backpacks', ['Trailcraft', 'Ridgeline Gear'], ['Charcoal', 'Rust', 'Olive', 'Navy'], [
      ['45L Trekking Backpack', 159, 279, 1.5, 'Adjustable-torso trekking pack with a ventilated back panel.', ['Adjustable torso', 'Rain cover', 'Hipbelt pockets', 'Hydration ready']],
      ['22L Daypack', 69, 129, 0.7, 'Lightweight daypack for hikes and commutes with a laptop sleeve.', ['Laptop sleeve', 'Water bottle pockets', 'Sternum strap', 'Recycled fabric']],
      ['Hydration Running Vest', 89, 149, 0.3, 'Bounce-free running vest with two soft flasks.', ['Two 500ml flasks', '8L capacity', 'Phone pocket', 'Reflective trim']],
      ['Weekender Duffel 40L', 89, 159, 1.1, 'Water-resistant duffel that converts into a backpack.', ['Backpack straps', 'Shoe compartment', 'Water resistant', 'Carry-on size']],
    ]],
    ['Camp Kitchen', ['Basalt Outdoor', 'Trailcraft'], ['Graphite', 'Orange'], [
      ['Backpacking Stove', 49, 99, 0.1, 'Ultralight canister stove that boils a liter in under 4 minutes.', ['83 g', 'Piezo ignition', 'Wind resistant', 'Folding arms']],
      ['Insulated Water Bottle 32oz', 29, 49, 0.45, 'Double-wall vacuum bottle that keeps drinks cold for 24 hours.', ['24h cold / 12h hot', 'Leakproof lid', 'Dishwasher safe', 'BPA free']],
      ['Titanium Cook Pot Set', 59, 109, 0.3, 'Nesting titanium pots with a folding handle.', ['Titanium', 'Nesting design', 'Folding handle', 'Mesh bag']],
      ['Rolling Cooler 50qt', 199, 329, 12.0, 'Rotomolded cooler with all-terrain wheels and 7-day ice retention.', ['7-day ice', 'All-terrain wheels', 'Bear resistant', 'Drain plug']],
      ['Camp Chair', 49, 119, 1.3, 'Packable camp chair with a cup holder and side pocket.', ['Packable', '136 kg capacity', 'Cup holder', 'Carry bag']],
    ]],
    ['Lighting & Navigation', ['Northbeam', 'Ridgeline Gear'], ['Black', 'Orange', 'Blue'], [
      ['Rechargeable Headlamp', 29, 69, 0.08, '400-lumen headlamp with red night mode and USB-C charging.', ['400 lumens', 'Red light mode', 'USB-C', 'IPX6']],
      ['LED Camp Lantern', 29, 59, 0.4, 'Dimmable lantern that doubles as a phone power bank.', ['Power bank', 'Dimmable', '100-hour runtime', 'Hanging hook']],
      ['GPS Handheld Navigator', 199, 349, 0.23, 'Rugged GPS with topo maps and satellite messaging.', ['Topo maps', 'Satellite messaging', '16-day battery', 'Waterproof']],
      ['Solar Power Bank 20000mAh', 39, 79, 0.45, 'Solar-assisted power bank with dual USB outputs.', ['20000 mAh', 'Solar panel', 'Dual USB', 'Built-in flashlight']],
    ]],
  ]],
  ['Apparel', 'Everyday wear, technical outerwear and footwear for men and women.', [
    ["Men's Clothing", ['Driftwood Apparel', 'Meridian Threads'], ['Heather Gray', 'Navy', 'Olive', 'Black'], [
      ['Organic Cotton Crew Tee', 24, 39, 0.2, 'Midweight organic cotton tee with a relaxed fit.', ['Organic cotton', 'Pre-shrunk', 'Relaxed fit', 'Tagless']],
      ['Stretch Chino Pant', 59, 98, 0.5, 'Tailored chinos with four-way stretch for all-day comfort.', ['4-way stretch', 'Slim taper', 'Hidden zip pocket', 'Wrinkle resistant']],
      ['Flannel Button-Down Shirt', 49, 89, 0.4, 'Brushed flannel shirt with a soft, lived-in feel.', ['Brushed flannel', 'Chest pocket', 'Regular fit', 'Corozo buttons']],
      ['Merino Quarter-Zip', 89, 139, 0.35, 'Lightweight merino pullover that regulates temperature.', ['Merino wool', 'Odor resistant', 'Thumb loops', 'Machine washable']],
    ]],
    ["Women's Clothing", ['Meridian Threads', 'Driftwood Apparel'], ['Oat', 'Black', 'Dusty Rose', 'Navy'], [
      ['Everyday Leggings', 49, 89, 0.25, 'High-rise leggings with a side pocket and buttery-soft fabric.', ['High rise', 'Side pocket', 'Squat proof', '4-way stretch']],
      ['Linen Wrap Dress', 79, 139, 0.4, 'Breezy linen wrap dress with adjustable tie waist.', ['European linen', 'Adjustable tie', 'Midi length', 'Pockets']],
      ['Cashmere Crewneck Sweater', 129, 199, 0.35, 'Grade-A cashmere sweater with a relaxed silhouette.', ['Grade-A cashmere', 'Relaxed fit', 'Ribbed trims', 'Hand wash']],
      ['Relaxed Denim Jean', 79, 128, 0.6, 'Mid-rise relaxed jean in rigid organic denim.', ['Organic denim', 'Mid rise', 'Relaxed leg', '5-pocket']],
    ]],
    ['Outerwear', ['Fjord Outerwear', 'Ridgeline Gear'], ['Black', 'Moss', 'Navy', 'Red Clay'], [
      ['Waterproof Rain Shell', 129, 249, 0.4, '3-layer waterproof breathable shell with pit zips.', ['3-layer membrane', 'Pit zips', 'Helmet-compatible hood', 'Packable']],
      ['800-Fill Down Jacket', 199, 349, 0.45, 'Ethically sourced 800-fill down jacket that packs into its pocket.', ['800-fill RDS down', 'Packs into pocket', 'DWR finish', 'Zip hand pockets']],
      ['Fleece Zip Jacket', 69, 129, 0.5, 'Recycled grid fleece for layering or wearing solo.', ['Recycled fleece', 'Grid back', 'Zip pockets', 'Athletic fit']],
      ['Insulated Parka', 249, 449, 1.4, 'Long, warm parka rated for sub-zero city winters.', ['Synthetic insulation', 'Faux fur hood', 'Two-way zip', 'Rated to -25C']],
    ]],
    ['Footwear', ['Stride Lab', 'Trailcraft'], ['Black', 'Stone', 'Navy', 'Brown'], [
      ['Trail Running Shoe', 119, 169, 0.6, 'Grippy trail runner with a rock plate and responsive foam.', ['Rock plate', 'Lugged outsole', 'Responsive foam', 'Gusseted tongue']],
      ['Waterproof Hiking Boot', 149, 229, 1.1, 'Mid-height waterproof boot that needs no break-in.', ['Waterproof membrane', 'Vibram outsole', 'No break-in', 'Ankle support']],
      ['Everyday Knit Sneaker', 89, 129, 0.5, 'Breathable knit sneaker made from recycled bottles.', ['Recycled knit', 'Washable', 'Cushioned insole', 'Slip-on heel']],
      ['Sherpa-Lined Slipper', 49, 79, 0.5, 'Cozy indoor/outdoor slipper with a sherpa lining.', ['Sherpa lining', 'Rubber sole', 'Suede upper', 'Memory foam']],
    ]],
  ]],
  ['Fitness', 'Yoga, strength and cardio gear for home gyms and studios.', [
    ['Yoga & Recovery', ['Flowstate Fitness', 'IronOak Athletics'], ['Ocean', 'Lavender', 'Charcoal', 'Sand'], [
      ['Premium Yoga Mat 6mm', 59, 119, 2.5, 'Non-slip natural rubber mat with alignment lines.', ['Natural rubber', 'Alignment lines', '6mm cushion', 'Carry strap']],
      ['Cork Yoga Block (2-Pack)', 19, 34, 1.4, 'Sustainable cork blocks for support and alignment.', ['Natural cork', 'Set of 2', 'Rounded edges', 'Sweat resistant']],
      ['Foam Roller', 24, 49, 0.6, 'High-density textured foam roller for muscle recovery.', ['High density', 'Textured grid', '33 cm', 'Hollow core']],
      ['Percussion Massage Gun', 99, 249, 1.0, 'Quiet percussion massager with 5 heads and 6 speeds.', ['6 speeds', '5 attachments', '4-hour battery', 'Quiet motor']],
    ]],
    ['Strength Training', ['IronOak Athletics', 'Flowstate Fitness'], ['Black', 'Gunmetal'], [
      ['Adjustable Dumbbell Pair', 249, 449, 40.0, 'Dial-adjustable dumbbells from 5 to 52.5 lb each.', ['5-52.5 lb', 'Quick dial', 'Replaces 15 pairs', 'Storage tray']],
      ['Kettlebell 35 lb', 49, 89, 15.9, 'Single-piece cast iron kettlebell with a powder-coat finish.', ['Cast iron', 'Powder coat', 'Flat base', 'Wide handle']],
      ['Resistance Band Set', 24, 49, 0.6, 'Five stackable bands with handles, anchor and ankle straps.', ['5 resistance levels', 'Door anchor', 'Ankle straps', 'Carry bag']],
      ['Doorway Pull-Up Bar', 29, 59, 2.0, 'No-screw doorway pull-up bar with padded grips.', ['No screws', 'Padded grips', '136 kg capacity', 'Multi-grip']],
    ]],
    ['Cardio & Wearables', ['Kestrel Labs', 'Stride Lab'], ['Black', 'Silver', 'Coral'], [
      ['GPS Fitness Watch', 199, 449, 0.05, 'Multisport GPS watch with heart-rate and sleep tracking.', ['Multi-band GPS', '14-day battery', 'Sleep tracking', 'Contactless pay']],
      ['Fitness Tracker Band', 59, 129, 0.03, 'Slim tracker with heart rate, SpO2 and 7-day battery.', ['Heart rate', 'SpO2', '7-day battery', 'Water resistant']],
      ['Speed Jump Rope', 19, 39, 0.2, 'Ball-bearing speed rope with adjustable cable.', ['Ball bearings', 'Adjustable cable', 'Foam grips', 'Spare cable']],
      ['Under-Desk Walking Pad', 299, 499, 22.0, 'Slim folding treadmill for walking while you work.', ['0.5-6 km/h', 'Remote control', 'Folding', 'Quiet motor']],
    ]],
  ]],
  ['Office & Stationery', 'Notebooks, pens and desk upgrades for focused work.', [
    ['Notebooks & Journals', ['Inkwell Paper Co.'], ['Black', 'Forest', 'Burgundy', 'Sky'], [
      ['A5 Dotted Notebook', 18, 29, 0.35, 'Lay-flat dotted notebook with fountain-pen-friendly paper.', ['100 gsm paper', 'Lay flat', 'Numbered pages', 'Ribbon markers']],
      ['Leather Travel Journal', 39, 69, 0.4, 'Refillable leather journal with three paper inserts.', ['Full-grain leather', 'Refillable', '3 inserts', 'Elastic closure']],
      ['Weekly Planner 2027', 24, 39, 0.5, 'Undated-friendly weekly planner with goal-setting pages.', ['Weekly spreads', 'Goal pages', 'Pocket folder', 'Hardcover']],
    ]],
    ['Pens & Writing', ['Inkwell Paper Co.', 'Atlas Desk Works'], ['Black', 'Brass', 'Teal'], [
      ['Fountain Pen Starter Set', 29, 79, 0.15, 'Steel-nib fountain pen with converter and ink cartridges.', ['Steel nib', 'Converter included', '6 cartridges', 'Gift box']],
      ['Gel Pen 12-Pack', 12, 19, 0.2, 'Smooth quick-dry gel pens in a 0.5 mm fine point.', ['0.5 mm', 'Quick dry', 'Retractable', '12 pack']],
      ['Brass Mechanical Pencil', 24, 45, 0.04, 'Machined brass 0.5 mm pencil that develops a patina.', ['Solid brass', '0.5 mm', 'Knurled grip', 'Eraser cap']],
    ]],
    ['Desk & Organization', ['Atlas Desk Works', 'Pixelpine'], ['Walnut', 'Oak', 'Black'], [
      ['Electric Standing Desk', 399, 799, 32.0, 'Dual-motor sit-stand desk with four memory presets.', ['Dual motor', '4 presets', 'Anti-collision', '120 kg capacity']],
      ['Monitor Riser with Drawer', 49, 99, 2.5, 'Solid wood monitor stand with a hidden storage drawer.', ['Solid wood', 'Storage drawer', 'Cable cutout', 'Holds 20 kg']],
      ['Desk Organizer Tray Set', 29, 59, 0.8, 'Modular trays to tame cables, pens and sticky notes.', ['Modular', 'Felt lined', 'Set of 4', 'Stackable']],
      ['LED Desk Lamp', 49, 119, 1.2, 'Eye-care desk lamp with wireless charging base.', ['Adjustable color temp', 'Wireless charger', 'Touch dimmer', 'Auto-off timer']],
      ['Ergonomic Office Chair', 299, 599, 18.0, 'Breathable mesh chair with adjustable lumbar and 4D arms.', ['Mesh back', 'Adjustable lumbar', '4D armrests', '12-year warranty']],
    ]],
  ]],
];

// ---------------------------------------------------------------- Categories
const categories = [];
const subcategories = [];
catalog.forEach(([top, desc, subs], ti) => {
  const topId = categories.length + 1;
  categories.push({ category_id: topId, parent_id: null, name: top, slug: slugify(top), description: desc, display_order: ti + 1 });
  subs.forEach(([sub], si) => {
    const id = categories.length + 1;
    const row = { category_id: id, parent_id: topId, name: sub, slug: slugify(sub), description: `${sub} from Harbor & Pine Co.`, display_order: si + 1 };
    categories.push(row);
    subcategories.push({ ...row, def: subs[si], topName: top });
  });
});

// ---------------------------------------------------------------- Products
const products = [];
const usedSlugs = new Set();
const maxUpc = { n: 81234500000 };
for (const sub of subcategories) {
  const [, brandNames, colors, items] = sub.def;
  for (const [base, min, max, weight, shortDesc, features] of items) {
    const variantCount = weighted([[1, 2], [2, 4], [3, 2]]);
    const chosenColors = sample(colors, Math.min(variantCount, colors.length));
    const brand = brandByName[pick(brandNames)];
    const basePrice = priceEnding(min + rand() * (max - min));
    for (const color of chosenColors) {
      const id = products.length + 1;
      const name = `${brand.name} ${base} - ${color}`;
      let slug = slugify(`${brand.name} ${base} ${color}`);
      if (usedSlugs.has(slug)) slug = `${slug}-${id}`;
      usedSlugs.add(slug);
      const listPrice = basePrice;
      const onSale = chance(0.18);
      const salePrice = onSale ? round2(listPrice * (1 - pick([0.1, 0.15, 0.2, 0.25, 0.3]))) : null;
      const cost = round2(listPrice * (0.38 + rand() * 0.17));
      const isApparel = sub.topName === 'Apparel';
      const attributes = { features, ...(isApparel ? { sizes: sub.name === 'Footwear' ? ['7', '8', '9', '10', '11', '12'] : ['XS', 'S', 'M', 'L', 'XL'] } : {}),
        warranty: pick(['1 year limited', '2 year limited', 'Lifetime', '90 days']) };
      const description = `${shortDesc} Designed by ${brand.name}, the ${base.toLowerCase()} in ${color.toLowerCase()} is built for everyday use and backed by our 60-day happiness guarantee.\n\nHighlights:\n${features.map((f) => `- ${f}`).join('\n')}`;
      products.push({
        product_id: id,
        sku: `${sub.topName.slice(0, 3).toUpperCase()}-${brand.name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase()}-${pad(id, 4)}`,
        upc: upcWithCheck(String(maxUpc.n++)),
        name, slug, short_description: shortDesc, description,
        category_id: sub.category_id, brand_id: brand.brand_id, supplier_id: int(1, suppliers.length),
        list_price: listPrice, sale_price: salePrice, unit_cost: cost, weight_kg: weight, color, attributes,
        image_url: null, is_active: !chance(0.02), is_featured: false,
        created_at: addDays(HISTORY_START, -int(30, 400)), updated_at: addDays(REFERENCE_NOW, -int(1, 60)),
      });
    }
  }
}
// Feature ~16 products
sample(products.filter((p) => p.is_active), 16).forEach((p) => { p.is_featured = true; });
const activeProducts = products.filter((p) => p.is_active);
const effectivePrice = (p) => p.sale_price ?? p.list_price;

// Price history: older prices for ~30% of products
const priceHistory = [];
for (const p of products) {
  if (chance(0.3)) {
    const changed = addDays(REFERENCE_NOW, -int(60, 500));
    priceHistory.push({ product_id: p.product_id, list_price: priceEnding(p.list_price * (0.85 + rand() * 0.1)), effective_from: p.created_at, effective_to: changed });
    priceHistory.push({ product_id: p.product_id, list_price: p.list_price, effective_from: changed, effective_to: null });
  } else {
    priceHistory.push({ product_id: p.product_id, list_price: p.list_price, effective_from: p.created_at, effective_to: null });
  }
}
priceHistory.forEach((r, i) => { r.price_history_id = i + 1; });

// ---------------------------------------------------------------- Locations
const locations = [
  ['STR-SEA01', 'Harbor & Pine - Seattle Waterfront', 'STORE', '1420 Alaskan Way', 'Seattle', 'WA', '98101', 47.6062, -122.3421, '2019-04-12', 'America/Los_Angeles', 8],
  ['STR-PDX01', 'Harbor & Pine - Portland Pearl District', 'STORE', '915 NW Glisan St', 'Portland', 'OR', '97209', 45.5266, -122.6810, '2020-06-01', 'America/Los_Angeles', 8],
  ['STR-DEN01', 'Harbor & Pine - Denver LoDo', 'STORE', '1601 Wazee St', 'Denver', 'CO', '80202', 39.7516, -105.0003, '2021-03-20', 'America/Denver', 7],
  ['STR-AUS01', 'Harbor & Pine - Austin South Congress', 'STORE', '1500 S Congress Ave', 'Austin', 'TX', '78704', 30.2500, -97.7494, '2021-10-09', 'America/Chicago', 6],
  ['STR-CHI01', 'Harbor & Pine - Chicago River North', 'STORE', '440 N Wells St', 'Chicago', 'IL', '60654', 41.8899, -87.6340, '2022-05-14', 'America/Chicago', 6],
  ['STR-BOS01', 'Harbor & Pine - Boston Back Bay', 'STORE', '275 Newbury St', 'Boston', 'MA', '02116', 42.3489, -71.0839, '2023-09-30', 'America/New_York', 5],
  ['WHS-RNO01', 'Reno Fulfillment Center', 'WAREHOUSE', '9800 Logistics Pkwy', 'Reno', 'NV', '89506', 39.6488, -119.8352, '2019-01-15', 'America/Los_Angeles', 8],
  ['WHS-CMH01', 'Columbus Fulfillment Center', 'WAREHOUSE', '4200 Distribution Dr', 'Columbus', 'OH', '43217', 39.8306, -82.9378, '2021-08-02', 'America/New_York', 5],
].map(([code, name, type, address_line1, city, state, postal_code, latitude, longitude, opened, time_zone, utcOffset], i) => ({
  location_id: i + 1, code, name, type, address_line1, city, state, postal_code, latitude, longitude,
  phone: `(555) 2${pad(i + 10, 2)}-${pad(int(1000, 9999), 4)}`,
  opening_hours: type === 'STORE' ? 'Mon-Sat 10:00-20:00, Sun 11:00-18:00' : 'Mon-Fri 06:00-22:00',
  time_zone, _utcOffset: utcOffset, opened_on: opened, is_active: true,
}));
const stores = locations.filter((l) => l.type === 'STORE');
const warehouses = locations.filter((l) => l.type === 'WAREHOUSE');
const WEST_STATES = new Set(['WA', 'OR', 'CA', 'NV', 'AZ', 'UT', 'CO', 'ID', 'MT', 'WY', 'NM', 'TX']);

const taxRates = { WA: 0.1025, OR: 0, CO: 0.0881, TX: 0.0825, IL: 0.1025, MA: 0.0625, CA: 0.0825, NY: 0.08875, FL: 0.07, GA: 0.0735, AZ: 0.084, NC: 0.07, MN: 0.0788, PA: 0.06, OH: 0.0725, NV: 0.0823, MI: 0.06, VA: 0.053, TN: 0.0955, UT: 0.0719 };

// Inventory: every active product at every location
const inventory = [];
for (const p of products) {
  for (const l of locations) {
    const isWh = l.type === 'WAREHOUSE';
    const qty = isWh ? int(20, 400) : (chance(0.12) ? 0 : int(1, 40));
    inventory.push({ product_id: p.product_id, location_id: l.location_id, quantity_on_hand: qty, quantity_reserved: isWh ? int(0, 8) : 0, reorder_point: isWh ? 40 : 5, updated_at: addDays(REFERENCE_NOW, -int(0, 7)) });
  }
}

// ---------------------------------------------------------------- People
const firstNames = ['Olivia', 'Liam', 'Emma', 'Noah', 'Ava', 'Elijah', 'Sophia', 'James', 'Isabella', 'Lucas', 'Mia', 'Mateo', 'Amelia', 'Benjamin', 'Harper', 'Henry', 'Evelyn', 'Theodore', 'Luna', 'Jack', 'Camila', 'Levi', 'Gianna', 'Alexander', 'Aria', 'Jackson', 'Ella', 'Sebastian', 'Nora', 'Daniel', 'Chloe', 'Michael', 'Riley', 'Owen', 'Zoe', 'Samuel', 'Layla', 'Asher', 'Lily', 'Ethan', 'Hannah', 'Leo', 'Priya', 'Arjun', 'Mei', 'Hiroshi', 'Fatima', 'Omar', 'Sofia', 'Diego', 'Aaliyah', 'Malik', 'Grace', 'Wyatt', 'Chen', 'Ananya', 'Kai', 'Naomi', 'Rohan', 'Isla'];
const lastNames = ['Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller', 'Davis', 'Rodriguez', 'Martinez', 'Hernandez', 'Lopez', 'Gonzalez', 'Wilson', 'Anderson', 'Thomas', 'Taylor', 'Moore', 'Jackson', 'Martin', 'Lee', 'Perez', 'Thompson', 'White', 'Harris', 'Sanchez', 'Clark', 'Ramirez', 'Lewis', 'Robinson', 'Walker', 'Young', 'Allen', 'King', 'Wright', 'Scott', 'Nguyen', 'Hill', 'Flores', 'Green', 'Adams', 'Nelson', 'Baker', 'Patel', 'Kim', 'Chen', 'Okafor', 'Silva', 'Kowalski', 'Sato', 'Murphy', "O'Brien", 'Rivera', 'Cooper', 'Reyes'];
const cities = [
  ['Seattle', 'WA', '981'], ['Tacoma', 'WA', '984'], ['Bellevue', 'WA', '980'], ['Portland', 'OR', '972'], ['Eugene', 'OR', '974'],
  ['Denver', 'CO', '802'], ['Boulder', 'CO', '803'], ['Austin', 'TX', '787'], ['Dallas', 'TX', '752'], ['Houston', 'TX', '770'],
  ['Chicago', 'IL', '606'], ['Evanston', 'IL', '602'], ['Boston', 'MA', '021'], ['Cambridge', 'MA', '021'], ['San Francisco', 'CA', '941'],
  ['Los Angeles', 'CA', '900'], ['San Diego', 'CA', '921'], ['New York', 'NY', '100'], ['Brooklyn', 'NY', '112'], ['Miami', 'FL', '331'],
  ['Atlanta', 'GA', '303'], ['Phoenix', 'AZ', '850'], ['Charlotte', 'NC', '282'], ['Minneapolis', 'MN', '554'], ['Philadelphia', 'PA', '191'],
  ['Columbus', 'OH', '432'], ['Las Vegas', 'NV', '891'], ['Detroit', 'MI', '482'], ['Richmond', 'VA', '232'], ['Nashville', 'TN', '372'], ['Salt Lake City', 'UT', '841'],
];
const streets = ['Maple', 'Oak', 'Cedar', 'Pine', 'Elm', 'Willow', 'Lakeview', 'Hillcrest', 'Sunset', 'Park', 'River', 'Highland', 'Meadow', 'Forest', 'Harbor', 'Spring', 'Ridge', 'Main', 'Washington', 'Lincoln'];
const streetTypes = ['St', 'Ave', 'Blvd', 'Ln', 'Dr', 'Ct', 'Way', 'Pl'];
const storeCityToStore = { Seattle: 1, Tacoma: 1, Bellevue: 1, Portland: 2, Eugene: 2, Denver: 3, Boulder: 3, Austin: 4, Dallas: 4, Houston: 4, Chicago: 5, Evanston: 5, Boston: 6, Cambridge: 6 };

const customers = [];
const addresses = [];
const emailsUsed = new Set();
for (let i = 1; i <= CUSTOMER_COUNT; i++) {
  const first = pick(firstNames); const last = pick(lastNames);
  let email = `${first}.${last}`.toLowerCase().replace(/[^a-z.]/g, '') + '@example.com';
  if (emailsUsed.has(email)) email = email.replace('@', `${i}@`);
  emailsUsed.add(email);
  const [city, state, zip3] = pick(cities);
  const createdAt = addDays(HISTORY_START, int(-700, 700));
  customers.push({
    customer_id: i, first_name: first, last_name: last, email,
    phone: `(555) 3${pad(int(10, 99), 2)}-${pad(int(1000, 9999), 4)}`,
    date_of_birth: dateOnly(new Date(Date.UTC(int(1955, 2005), int(0, 11), int(1, 28)))),
    loyalty_number: `HP${pad(70000000 + i * 7, 10)}`, loyalty_tier: 'BRONZE', loyalty_points: 0,
    marketing_opt_in: chance(0.55), home_store_id: storeCityToStore[city] ?? null,
    created_at: createdAt < REFERENCE_NOW ? createdAt : addDays(REFERENCE_NOW, -int(5, 60)),
    _city: city, _state: state, lifetime: 0,
  });
  const line1 = `${int(100, 9899)} ${pick(streets)} ${pick(streetTypes)}`;
  addresses.push({ customer_id: i, label: 'Home', recipient: `${first} ${last}`, line1, line2: chance(0.25) ? `Apt ${int(1, 40)}${pick(['A', 'B', 'C', ''])}` : null, city, state, postal_code: `${zip3}${pad(int(1, 99), 2)}`, country: 'US', is_default: true });
  if (chance(0.25)) {
    const [c2, s2, z2] = pick(cities);
    addresses.push({ customer_id: i, label: 'Work', recipient: `${first} ${last}`, line1: `${int(1, 999)} ${pick(streets)} ${pick(streetTypes)}`, line2: `Suite ${int(100, 900)}`, city: c2, state: s2, postal_code: `${z2}${pad(int(1, 99), 2)}`, country: 'US', is_default: false });
  }
}
addresses.forEach((a, i) => { a.address_id = i + 1; });
const addressesByCustomer = {};
for (const a of addresses) (addressesByCustomer[a.customer_id] ??= []).push(a);

// Employees and registers
const employees = [];
const registers = [];
for (const s of stores) {
  const roles = ['STORE_MANAGER', 'ASSISTANT_MANAGER', 'SALES_ASSOCIATE', 'SALES_ASSOCIATE', 'SALES_ASSOCIATE', 'CASHIER', 'CASHIER', 'STOCK_ASSOCIATE'];
  for (const role of roles) {
    const id = employees.length + 1; const first = pick(firstNames); const last = pick(lastNames);
    employees.push({ employee_id: id, employee_number: `E${pad(10000 + id, 6)}`, location_id: s.location_id, first_name: first, last_name: last, email: `${first}.${last}.${id}`.toLowerCase().replace(/[^a-z0-9.]/g, '') + '@harborpine.example.com', role, hired_on: dateOnly(addDays(new Date(s.opened_on), int(0, 900))), is_active: !chance(0.05) });
  }
  for (let r = 1; r <= int(3, 5); r++) registers.push({ register_id: registers.length + 1, location_id: s.location_id, register_number: r, device_serial: `POS-${s.code.slice(4)}-${pad(r, 2)}-${pad(int(1000, 9999), 4)}` });
}

// Mobile devices (~60% of customers use the app)
const mobileDevices = [];
const devicesByCustomer = {};
for (const c of customers) {
  if (!chance(0.6)) continue;
  for (let k = 0; k < (chance(0.15) ? 2 : 1); k++) {
    const platform = chance(0.56) ? 'IOS' : 'ANDROID';
    const hex = () => Math.floor(rand() * 0x10000).toString(16).padStart(4, '0');
    const d = {
      device_id: mobileDevices.length + 1, customer_id: c.customer_id,
      device_uuid: `${hex()}${hex()}-${hex()}-4${hex().slice(1)}-a${hex().slice(1)}-${hex()}${hex()}${hex()}`,
      platform, os_version: platform === 'IOS' ? pick(['17.6', '18.2', '18.5', '19.1']) : pick(['13', '14', '15', '16']),
      app_version: pick(['3.8.2', '3.9.0', '4.0.1', '4.1.0', '4.2.3']),
      push_token: `${platform === 'IOS' ? 'apns' : 'fcm'}_${hex()}${hex()}${hex()}${hex()}${hex()}${hex()}`,
      push_enabled: chance(0.7), registered_at: addDays(c.created_at, int(0, 120)), last_seen_at: addDays(REFERENCE_NOW, -int(0, 90)),
    };
    if (d.registered_at > REFERENCE_NOW) d.registered_at = addDays(REFERENCE_NOW, -int(5, 30));
    mobileDevices.push(d);
    (devicesByCustomer[c.customer_id] ??= []).push(d);
  }
}
const appCustomers = customers.filter((c) => devicesByCustomer[c.customer_id]);

// Promotions
const promotions = [
  ['WELCOME10', '10% off your first order', 'PERCENT', 10, 0, null, '2024-01-01', null],
  ['FREESHIP', 'Free standard shipping on any order', 'FREE_SHIPPING', 0, 0, 'WEB', '2024-01-01', null],
  ['APPONLY15', '15% off when you order in the mobile app', 'PERCENT', 15, 50, 'MOBILE', '2024-06-01', null],
  ['SAVE20', '$20 off orders of $150 or more', 'FIXED_AMOUNT', 20, 150, null, '2024-01-01', null],
  ['BFCM25', 'Black Friday / Cyber Monday - 25% off sitewide', 'PERCENT', 25, 0, null, '2025-11-27', '2025-12-02'],
  ['HOLIDAY2026', 'Holiday Savings - 20% off orders over $100', 'PERCENT', 20, 100, null, '2026-11-20', '2026-12-31'],
  ['SPRINGCAMP', 'Spring camping event - $15 off $100', 'FIXED_AMOUNT', 15, 100, null, '2025-03-15', '2025-04-30'],
  ['INSTORE5', '$5 off any in-store purchase of $40+', 'FIXED_AMOUNT', 5, 40, 'IN_STORE', '2024-01-01', null],
].map(([code, description, discount_type, discount_value, min_subtotal, channel, starts, ends], i) => ({
  promotion_id: i + 1, code, description, discount_type, discount_value, min_subtotal, channel,
  starts_at: new Date(`${starts}T00:00:00Z`), ends_at: ends ? new Date(`${ends}T23:59:59Z`) : null, is_active: true,
}));

// =============================================================================
// Orders
// =============================================================================
const orders = []; const orderItems = []; const statusHistory = []; const payments = []; const shipments = []; const returns = [];
const purchases = {}; // customer_id -> Set(product_id)
const spanMs = REFERENCE_NOW - HISTORY_START;
function randomOrderDate() {
  // Growth over time + holiday seasonality (rejection sampling)
  for (;;) {
    const t = rand();
    const d = new Date(HISTORY_START.getTime() + t * spanMs);
    const m = d.getUTCMonth();
    const w = 1 + 0.8 * t + (m === 10 ? 0.9 : m === 11 ? 1.2 : 0) + (m === 6 ? 0.3 : 0);
    if (rand() * 3.4 < w) return d;
  }
}
const cardBrands = [['Visa', 50], ['Mastercard', 30], ['Amex', 12], ['Discover', 8]];
const carriers = [['UPS', 'Ground'], ['UPS', '2nd Day Air'], ['FedEx', 'Home Delivery'], ['FedEx', 'Express Saver'], ['USPS', 'Priority Mail']];
const txRef = () => `txn_${Math.floor(rand() * 1e12).toString(36)}${Math.floor(rand() * 1e12).toString(36)}`;
const usedTx = new Set();
function uniqueTx() { let r; do { r = txRef(); } while (usedTx.has(r)); usedTx.add(r); return r; }
const usedTracking = new Set();
function tracking(carrier) {
  let t;
  do {
    t = carrier === 'UPS' ? `1Z${pad(int(100000, 999999), 6)}${pad(int(10000000, 99999999), 8)}` : carrier === 'FedEx' ? `${pad(int(1000000, 9999999), 7)}${pad(int(10000, 99999), 5)}` : `9400${pad(int(10000000, 99999999), 8)}${pad(int(1000000, 9999999), 7)}`;
  } while (usedTracking.has(t));
  usedTracking.add(t); return t;
}
function promoFor(channel, subtotal, placedAt) {
  const eligible = promotions.filter((p) => (p.channel === null || p.channel === channel) && subtotal >= p.min_subtotal && placedAt >= p.starts_at && (!p.ends_at || placedAt <= p.ends_at));
  return eligible.length ? pick(eligible) : null;
}

const prefixes = { WEB: 'WEB', MOBILE: 'MOB', IN_STORE: 'POS' };
const draft = [];
for (let i = 0; i < ORDER_COUNT; i++) draft.push(randomOrderDate());
draft.sort((a, b) => a - b);

for (const placedAtRaw of draft) {
  const orderId = orders.length + 1;
  let channel = weighted([['WEB', 40], ['MOBILE', 28], ['IN_STORE', 32]]);
  let placedAt = placedAtRaw;
  let customer = null; let device = null;
  if (channel === 'MOBILE') {
    customer = pick(appCustomers); device = pick(devicesByCustomer[customer.customer_id]);
  } else if (channel === 'WEB') {
    customer = pick(customers);
  } else if (chance(0.62)) {
    customer = pick(customers.filter((c) => c.home_store_id)) ;
  }
  if (placedAt > REFERENCE_NOW) placedAt = addHours(REFERENCE_NOW, -int(1, 10));

  // Line items
  const lineCount = weighted([[1, 45], [2, 30], [3, 15], [4, 7], [5, 3]]);
  const chosen = sample(activeProducts, lineCount);
  const lines = chosen.map((p) => {
    const qty = weighted([[1, 80], [2, 15], [3, 5]]);
    const unit = effectivePrice(p);
    return { product: p, qty, unit, line: round2(unit * qty) };
  });
  const subtotal = round2(lines.reduce((s, l) => s + l.line, 0));

  // Fulfillment & location
  let fulfillment; let location; let ship = null;
  if (channel === 'IN_STORE') {
    fulfillment = 'IN_STORE_PURCHASE';
    location = customer?.home_store_id ? stores.find((s) => s.location_id === customer.home_store_id) : pick(stores);
    // In-store sales happen during local opening hours (10:00-19:59 local time)
    const d = new Date(placedAt); d.setUTCHours(0, 0, 0, 0);
    placedAt = addHours(d, int(10, 19) + location._utcOffset + rand());
    if (placedAt > REFERENCE_NOW) placedAt = addHours(REFERENCE_NOW, -int(24, 48));
  } else {
    const nearStore = customer.home_store_id ? stores.find((s) => s.location_id === customer.home_store_id) : null;
    if (nearStore && chance(0.22)) { fulfillment = 'BUY_ONLINE_PICKUP_IN_STORE'; location = nearStore; } else {
      fulfillment = 'SHIP_TO_HOME';
      const addr = pick(addressesByCustomer[customer.customer_id]);
      ship = addr;
      location = WEST_STATES.has(addr.state) ? warehouses[0] : warehouses[1];
    }
  }

  // Promotion, shipping, tax
  const promo = chance(channel === 'IN_STORE' ? 0.08 : 0.2) ? promoFor(channel, subtotal, placedAt) : null;
  let discount = 0;
  let shipping = fulfillment === 'SHIP_TO_HOME' ? (subtotal >= 75 ? 0 : 7.99) : 0;
  if (promo) {
    if (promo.discount_type === 'PERCENT') discount = round2(subtotal * promo.discount_value / 100);
    else if (promo.discount_type === 'FIXED_AMOUNT') discount = Math.min(promo.discount_value, subtotal);
    else shipping = 0;
  }
  // Spread order-level discount over lines proportionally
  let allocated = 0;
  lines.forEach((l, idx) => {
    l.discount = idx === lines.length - 1 ? round2(discount - allocated) : round2(discount * (l.line / subtotal));
    allocated = round2(allocated + l.discount);
  });
  const taxState = ship ? ship.state : location.state;
  const tax = round2((subtotal - discount) * (taxRates[taxState] ?? 0.07));
  const grand = round2(subtotal - discount + shipping + tax);

  // Status timeline based on age
  const ageDays = (REFERENCE_NOW - placedAt) / 86400000;
  let status; const timeline = [];
  if (channel === 'IN_STORE') {
    status = 'COMPLETED'; timeline.push(['PAID', placedAt, 'Paid at register'], ['COMPLETED', placedAt, 'Customer took items']);
  } else if (chance(0.025)) {
    status = 'CANCELLED'; timeline.push(['PENDING', placedAt, 'Order received'], ['CANCELLED', addHours(placedAt, int(1, 20)), pick(['Customer requested cancellation', 'Payment could not be verified'])]);
  } else if (fulfillment === 'BUY_ONLINE_PICKUP_IN_STORE') {
    timeline.push(['PENDING', placedAt, 'Order received'], ['PAID', addHours(placedAt, 0.02), 'Payment captured']);
    if (ageDays > 2) { status = 'COMPLETED'; timeline.push(['PROCESSING', addHours(placedAt, 2), 'Being picked in store'], ['COMPLETED', addHours(placedAt, int(5, 40)), 'Picked up by customer']); } else { status = 'PROCESSING'; timeline.push(['PROCESSING', addHours(placedAt, 2), 'Ready for pickup soon']); }
  } else {
    timeline.push(['PENDING', placedAt, 'Order received'], ['PAID', addHours(placedAt, 0.02), 'Payment captured']);
    if (ageDays < 0.5) status = 'PAID';
    else if (ageDays < 1.5) { status = 'PROCESSING'; timeline.push(['PROCESSING', addHours(placedAt, 6), 'Sent to fulfillment center']); }
    else if (ageDays < 6) { status = 'SHIPPED'; timeline.push(['PROCESSING', addHours(placedAt, 6), 'Sent to fulfillment center'], ['SHIPPED', addHours(placedAt, int(18, 36)), 'Handed to carrier']); }
    else { status = 'DELIVERED'; timeline.push(['PROCESSING', addHours(placedAt, 6), 'Sent to fulfillment center'], ['SHIPPED', addHours(placedAt, int(18, 36)), 'Handed to carrier']); }
  }

  const storeRegisters = registers.filter((r) => r.location_id === location.location_id);
  const storeStaff = employees.filter((e) => e.location_id === location.location_id && ['CASHIER', 'SALES_ASSOCIATE', 'ASSISTANT_MANAGER', 'STORE_MANAGER'].includes(e.role));
  const pointsEarned = customer && status !== 'CANCELLED' ? Math.floor(grand) : 0;
  const order = {
    order_id: orderId, order_number: `${prefixes[channel]}-${pad(orderId, 7)}`, channel, status, fulfillment_type: fulfillment,
    customer_id: customer?.customer_id ?? null, location_id: location.location_id,
    register_id: channel === 'IN_STORE' ? pick(storeRegisters).register_id : null,
    employee_id: channel === 'IN_STORE' ? pick(storeStaff).employee_id : null,
    device_id: device?.device_id ?? null, promotion_id: promo?.promotion_id ?? null,
    ship_recipient: ship?.recipient ?? null, ship_line1: ship?.line1 ?? null, ship_line2: ship?.line2 ?? null,
    ship_city: ship?.city ?? null, ship_state: ship?.state ?? null, ship_postal_code: ship?.postal_code ?? null,
    subtotal, discount_total: discount, shipping_total: shipping, tax_total: tax, grand_total: grand, currency: 'USD',
    loyalty_points_earned: pointsEarned, notes: chance(0.04) && channel !== 'IN_STORE' ? pick(['Please leave at the side door.', 'Gift - no invoice in box please.', 'Call on arrival.']) : null,
    placed_at: placedAt, updated_at: timeline[timeline.length - 1][1],
  };
  orders.push(order);
  const itemRows = lines.map((l) => {
    const row = { order_item_id: orderItems.length + 1, order_id: orderId, product_id: l.product.product_id, sku: l.product.sku, product_name: l.product.name, quantity: l.qty, unit_price: l.unit, discount_amount: l.discount, line_total: round2(l.line - l.discount) };
    orderItems.push(row); return row;
  });
  if (customer && status !== 'CANCELLED') {
    customer.lifetime += grand; customer.loyalty_points += pointsEarned;
    const set = (purchases[customer.customer_id] ??= new Map());
    for (const l of lines) set.set(l.product.product_id, placedAt);
  }

  // Payment
  let method;
  if (channel === 'IN_STORE') method = weighted([['CREDIT_CARD', 45], ['DEBIT_CARD', 22], ['CASH', 18], ['APPLE_PAY', 10], ['GOOGLE_PAY', 3], ['GIFT_CARD', 2]]);
  else if (channel === 'MOBILE') method = device.platform === 'IOS' ? weighted([['APPLE_PAY', 55], ['CREDIT_CARD', 35], ['PAYPAL', 10]]) : weighted([['GOOGLE_PAY', 45], ['CREDIT_CARD', 40], ['PAYPAL', 15]]);
  else method = weighted([['CREDIT_CARD', 60], ['DEBIT_CARD', 12], ['PAYPAL', 22], ['GIFT_CARD', 6]]);
  const isCard = ['CREDIT_CARD', 'DEBIT_CARD', 'APPLE_PAY', 'GOOGLE_PAY'].includes(method);
  payments.push({
    payment_id: payments.length + 1, order_id: orderId, method,
    status: status === 'CANCELLED' ? 'VOIDED' : 'CAPTURED', amount: grand,
    card_brand: isCard ? weighted(cardBrands) : null, card_last4: isCard ? pad(int(0, 9999), 4) : null,
    transaction_ref: uniqueTx(), processed_at: addHours(placedAt, 0.01),
  });

  // Shipment
  if (fulfillment === 'SHIP_TO_HOME' && ['SHIPPED', 'DELIVERED'].includes(status)) {
    const [carrier, level] = pick(carriers);
    const shippedAt = timeline.find((t) => t[0] === 'SHIPPED')[1];
    const transit = level.includes('2nd') || level.includes('Express') ? int(1, 2) : int(2, 5);
    const deliveredAt = status === 'DELIVERED' ? addDays(shippedAt, transit) : null;
    if (deliveredAt) timeline.push(['DELIVERED', deliveredAt, `Delivered by ${carrier}`]);
    shipments.push({ shipment_id: shipments.length + 1, order_id: orderId, carrier, service_level: level, tracking_number: tracking(carrier), status: status === 'DELIVERED' ? 'DELIVERED' : pick(['IN_TRANSIT', 'IN_TRANSIT', 'OUT_FOR_DELIVERY']), shipped_at: shippedAt, estimated_delivery: dateOnly(addDays(shippedAt, transit)), delivered_at: deliveredAt });
    order.updated_at = timeline[timeline.length - 1][1];
  }

  // Returns (~5% of completed / delivered orders older than a week)
  if (['DELIVERED', 'COMPLETED'].includes(status) && ageDays > 7 && chance(0.05)) {
    const item = pick(itemRows);
    const qty = int(1, item.quantity);
    const refund = round2((item.line_total / item.quantity) * qty * (1 + (taxRates[taxState] ?? 0.07)));
    const returnedAt = addDays(placedAt, int(5, 28));
    const fullReturn = itemRows.length === 1 && qty === item.quantity;
    returns.push({ return_id: returns.length + 1, rma_number: `RMA-${pad(returns.length + 1, 6)}`, order_id: orderId, order_item_id: item.order_item_id, location_id: channel === 'IN_STORE' || chance(0.4) ? (channel === 'IN_STORE' ? location.location_id : pick(stores).location_id) : null, quantity: qty, reason: weighted([['SIZE_OR_FIT', 25], ['NO_LONGER_NEEDED', 25], ['DAMAGED', 12], ['NOT_AS_DESCRIBED', 15], ['WRONG_ITEM', 8], ['FOUND_BETTER_PRICE', 15]]), refund_amount: refund, restocked: chance(0.85), created_at: returnedAt });
    order.status = fullReturn ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
    timeline.push([order.status, returnedAt, `Return processed - refund $${refund.toFixed(2)}`]);
    order.updated_at = returnedAt;
    payments.push({ payment_id: payments.length + 1, order_id: orderId, method, status: 'REFUNDED', amount: -refund, card_brand: payments[payments.length - 1].card_brand, card_last4: payments[payments.length - 1].card_last4, transaction_ref: uniqueTx(), processed_at: returnedAt });
  }
  for (const [s, at, note] of timeline) statusHistory.push({ status_history_id: statusHistory.length + 1, order_id: orderId, status: s, changed_at: at, note });
}

// Loyalty tiers from lifetime spend; accounts must pre-date the customer's first order
const firstOrderAt = {};
for (const o of orders) if (o.customer_id && !firstOrderAt[o.customer_id]) firstOrderAt[o.customer_id] = o.placed_at;
for (const c of mobileDevices) { const f = firstOrderAt[c.customer_id]; if (f && c.registered_at > f) c.registered_at = addDays(f, -1); }
for (const c of customers) {
  const first = firstOrderAt[c.customer_id];
  if (first && c.created_at > first) c.created_at = addDays(first, -((c.customer_id % 60) + 1));
  c.loyalty_tier = c.lifetime >= 6000 ? 'PLATINUM' : c.lifetime >= 3500 ? 'GOLD' : c.lifetime >= 1500 ? 'SILVER' : 'BRONZE';
}

// ---------------------------------------------------------------- Reviews
const reviewText = {
  5: [['Absolutely love it', 'Exceeded my expectations. Build quality is excellent and it looks even better in person.'], ['Best purchase this year', 'I use this every single day. Worth every penny and shipping was fast.'], ['Five stars, no notes', 'Exactly as described. Would happily buy again and already recommended it to friends.'], ['Fantastic quality', 'You can tell a lot of thought went into the design. Feels premium.']],
  4: [['Really good', 'Great overall - only small nitpick is the packaging was a bit excessive.'], ['Solid choice', 'Does everything I need. Took a star off because the color is slightly different from the photos.'], ['Very happy', 'Good value for the price. Would buy again.']],
  3: [['It is okay', 'Works as expected but nothing special. Fine for the price.'], ['Mixed feelings', 'Some things I like, some I do not. The quality is decent but I expected more.']],
  2: [['Disappointed', 'Started showing wear after a few weeks. Customer service was helpful though.'], ['Not for me', 'Smaller than I expected and the finish felt cheap.']],
  1: [['Would not recommend', 'Arrived damaged and the replacement had the same issue. Returned it.']],
};
const reviews = [];
for (const c of customers) {
  const bought = purchases[c.customer_id];
  if (!bought) continue;
  for (const [productId, at] of bought) {
    if (!chance(0.22)) continue;
    const rating = weighted([[5, 48], [4, 30], [3, 12], [2, 6], [1, 4]]);
    const [title, body] = pick(reviewText[rating]);
    const createdAt = addDays(at, int(3, 40));
    reviews.push({ review_id: reviews.length + 1, product_id: productId, customer_id: c.customer_id, rating, title, body, is_verified_purchase: true, helpful_votes: weighted([[0, 50], [int(1, 5), 35], [int(6, 40), 15]]), created_at: createdAt > REFERENCE_NOW ? REFERENCE_NOW : createdAt });
  }
}

// Wishlists
const wishlist = [];
for (const c of customers) {
  if (!chance(0.35)) continue;
  for (const p of sample(activeProducts, int(1, 6))) wishlist.push({ customer_id: c.customer_id, product_id: p.product_id, added_at: addDays(REFERENCE_NOW, -int(1, 300)) });
}

// =============================================================================
// Emit SQL
// =============================================================================
out.push('-- =====================================================================');
out.push('-- Harbor & Pine Co. demo seed data (generated by seed-generator/generate-seed.mjs)');
out.push(`-- Products: ${products.length}, Customers: ${customers.length}, Orders: ${orders.length}, Order items: ${orderItems.length}`);
out.push('-- Do not edit by hand: change the generator and run `node generate-seed.mjs`.');
out.push('-- =====================================================================');
out.push('SET search_path TO shop;');
out.push('BEGIN;');
out.push('');
insert('categories', ['category_id', 'parent_id', 'name', 'slug', 'description', 'display_order'], categories);
insert('brands', ['brand_id', 'name', 'country', 'website'], brands);
insert('suppliers', ['supplier_id', 'name', 'contact_email', 'phone', 'lead_time_days'], suppliers);
insert('products', ['product_id', 'sku', 'upc', 'name', 'slug', 'short_description', 'description', 'category_id', 'brand_id', 'supplier_id', 'list_price', 'sale_price', 'unit_cost', 'weight_kg', 'color', 'attributes', 'image_url', 'is_active', 'is_featured', 'created_at', 'updated_at'], products, 200);
insert('product_price_history', ['price_history_id', 'product_id', 'list_price', 'effective_from', 'effective_to'], priceHistory);
insert('locations', ['location_id', 'code', 'name', 'type', 'address_line1', 'city', 'state', 'postal_code', 'latitude', 'longitude', 'phone', 'opening_hours', 'time_zone', 'opened_on', 'is_active'], locations);
insert('inventory', ['product_id', 'location_id', 'quantity_on_hand', 'quantity_reserved', 'reorder_point', 'updated_at'], inventory);
insert('employees', ['employee_id', 'employee_number', 'location_id', 'first_name', 'last_name', 'email', 'role', 'hired_on', 'is_active'], employees);
insert('registers', ['register_id', 'location_id', 'register_number', 'device_serial'], registers);
insert('tax_rates', ['state', 'rate'], Object.entries(taxRates).map(([state, rate]) => ({ state, rate })));
insert('customers', ['customer_id', 'first_name', 'last_name', 'email', 'phone', 'date_of_birth', 'loyalty_number', 'loyalty_tier', 'loyalty_points', 'marketing_opt_in', 'home_store_id', 'created_at'], customers);
insert('addresses', ['address_id', 'customer_id', 'label', 'recipient', 'line1', 'line2', 'city', 'state', 'postal_code', 'country', 'is_default'], addresses);
insert('mobile_devices', ['device_id', 'customer_id', 'device_uuid', 'platform', 'os_version', 'app_version', 'push_token', 'push_enabled', 'registered_at', 'last_seen_at'], mobileDevices);
insert('promotions', ['promotion_id', 'code', 'description', 'discount_type', 'discount_value', 'min_subtotal', 'channel', 'starts_at', 'ends_at', 'is_active'], promotions);
insert('orders', ['order_id', 'order_number', 'channel', 'status', 'fulfillment_type', 'customer_id', 'location_id', 'register_id', 'employee_id', 'device_id', 'promotion_id', 'ship_recipient', 'ship_line1', 'ship_line2', 'ship_city', 'ship_state', 'ship_postal_code', 'subtotal', 'discount_total', 'shipping_total', 'tax_total', 'grand_total', 'currency', 'loyalty_points_earned', 'notes', 'placed_at', 'updated_at'], orders);
insert('order_items', ['order_item_id', 'order_id', 'product_id', 'sku', 'product_name', 'quantity', 'unit_price', 'discount_amount', 'line_total'], orderItems);
insert('order_status_history', ['status_history_id', 'order_id', 'status', 'changed_at', 'note'], statusHistory);
insert('payments', ['payment_id', 'order_id', 'method', 'status', 'amount', 'card_brand', 'card_last4', 'transaction_ref', 'processed_at'], payments);
insert('shipments', ['shipment_id', 'order_id', 'carrier', 'service_level', 'tracking_number', 'status', 'shipped_at', 'estimated_delivery', 'delivered_at'], shipments);
insert('returns', ['return_id', 'rma_number', 'order_id', 'order_item_id', 'location_id', 'quantity', 'reason', 'refund_amount', 'restocked', 'created_at'], returns);
insert('product_reviews', ['review_id', 'product_id', 'customer_id', 'rating', 'title', 'body', 'is_verified_purchase', 'helpful_votes', 'created_at'], reviews);
insert('wishlist_items', ['customer_id', 'product_id', 'added_at'], wishlist);

// Move every SERIAL sequence past the seeded ids
for (const [table, col] of [['categories', 'category_id'], ['brands', 'brand_id'], ['suppliers', 'supplier_id'], ['products', 'product_id'], ['product_price_history', 'price_history_id'], ['locations', 'location_id'], ['employees', 'employee_id'], ['registers', 'register_id'], ['customers', 'customer_id'], ['addresses', 'address_id'], ['mobile_devices', 'device_id'], ['promotions', 'promotion_id'], ['orders', 'order_id'], ['order_items', 'order_item_id'], ['order_status_history', 'status_history_id'], ['payments', 'payment_id'], ['shipments', 'shipment_id'], ['returns', 'return_id'], ['product_reviews', 'review_id']]) {
  out.push(`SELECT setval(pg_get_serial_sequence('shop.${table}', '${col}'), (SELECT MAX(${col}) FROM shop.${table}));`);
}
out.push('');
out.push('COMMIT;');
writeFileSync(OUT, out.join('\n') + '\n');
console.log(`Wrote ${OUT}`);
console.log({ products: products.length, customers: customers.length, devices: mobileDevices.length, orders: orders.length, orderItems: orderItems.length, payments: payments.length, shipments: shipments.length, returns: returns.length, reviews: reviews.length, inventory: inventory.length });
