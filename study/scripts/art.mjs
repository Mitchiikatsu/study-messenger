// Draws our own artwork over every SimpleX image, at the same paths and sizes, so no code has to change.
// Usage: node study/scripts/art.mjs. No dependencies: shapes are distance functions, sampled 4x4 per pixel.
import {readFileSync, writeFileSync, readdirSync, existsSync} from "node:fs"
import {deflateSync, crc32} from "node:zlib"
import {fileURLToPath} from "node:url"
import {join} from "node:path"

const root = fileURLToPath(new URL("../../", import.meta.url))
const tokens = JSON.parse(readFileSync(join(root, "design-tokens.json"), "utf8")).color
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
const C = {blue: rgb(tokens.light.action), paper: [255, 255, 255], red: rgb(tokens.light.focus), yellow: rgb(tokens.light.sent), ink: rgb(tokens.light.ink), night: [13, 26, 92], black: [0, 0, 0]}

function png(w, h, pixel) {
  const S = 4, raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, a = 0
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const p = pixel(x + (i + 0.5) / S, y + (j + 0.5) / S)
      if (p) { const k = p[3] ?? 1; r += p[0] * k; g += p[1] * k; b += p[2] * k; a += k }
    }
    const o = y * (w * 4 + 1) + 1 + x * 4
    if (a) { raw[o] = Math.round(r / a); raw[o + 1] = Math.round(g / a); raw[o + 2] = Math.round(b / a); raw[o + 3] = Math.round(a / S / S * 255) }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8)
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4)
    return out
  }
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 6
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw, {level: 9})), chunk("IEND", Buffer.alloc(0))])
}
const size = f => { const b = readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)] }

const box = (x, y, x0, y0, x1, y1, r) => {
  const dx = Math.max(x0 + r - x, x - x1 + r, 0), dy = Math.max(y0 + r - y, y - y1 + r, 0)
  return x >= x0 && x <= x1 && y >= y0 && y <= y1 && dx * dx + dy * dy <= r * r
}
const tail = (x, y) => y >= 60 && y <= 79 && x >= 36 && x <= 36 + (79 - y) * 0.95 // of the bubble, bottom left

// The mark, in a 108 unit square with everything inside the middle 66: an index card that is also a speech bubble.
const card = (x, y) => box(x, y, 28, 31, 80, 68, 8) || tail(x, y)
function mark(x, y) {
  if (!card(x, y)) return
  if (y >= 41 && y <= 43.5) return C.red
  if (box(x, y, 35, 49, 66, 58, 1.5)) return C.yellow
  return C.paper
}
const outline = (x, y) => card(x, y) && !(y >= 41 && y <= 44.5) && !box(x, y, 35, 50, 66, 58, 1.5) ? C.paper : undefined
const at = (w, h, f, zoom = 1) => (x, y) => { const s = Math.min(w, h); return f((x - w / 2) / s * 108 / zoom + 54, (y - h / 2) / s * 108 / zoom + 54) }

// Neutral pictures for places that showed a company's logo or an illustration
const server = c => (x, y) => [26, 44, 62].some(t => box(x, y, 24, t + 3, 84, t + 17, 4) && !box(x, y, 31, t + 8, 36, t + 13, 2.5) && !box(x, y, 52, t + 9, 76, t + 12, 1.5)) ? c : undefined
const shield = (x, y) => { const h = (y - 22) / 64; const w = h < 0 || h > 1 ? 0 : 27 * (h < 0.45 ? 1 : Math.sqrt(Math.max(0, 1 - ((h - 0.45) / 0.55) ** 2))); return Math.abs(x - 54) <= w ? (Math.abs(x - 54) <= w - 5 && h > 0.08 && h < 0.92 ? C.yellow : C.blue) : undefined }

// Chat backgrounds, tinted by the app, so only their opacity matters. All repeat every 1000 x 500.
const near = (v, period, half) => { const m = ((v % period) + period) % period; return Math.min(m, period - m) <= half }
const ink = a => [0, 0, 0, a]
const wallpapers = {
  cats: (x, y) => near(x, 250, 1.6) || near(y, 250, 1.6) ? ink(0.8) : near(x, 50, 1) || near(y, 50, 1) ? ink(0.4) : undefined, // graph paper
  flowers: (x, y) => near(x, 50, 5) && near(y, 50, 5) && Math.hypot(((x + 25) % 50) - 25, ((y + 25) % 50) - 25) <= 4 ? ink(0.8) : undefined, // dot grid
  hearts: (x, y) => near(y, 50, 1.4) ? ink(0.7) : undefined, // ruled
  kids: (x, y) => (near(x, 100, 11) && near(y, 100, 1.8)) || (near(x, 100, 1.8) && near(y, 100, 11)) ? ink(0.8) : undefined, // plus marks
  school: (x, y) => near(x, 100, 1.2) || near(x + 2 * y, 200, 2.6) || near(x - 2 * y, 200, 2.6) ? ink(0.5) : undefined, // isometric
  travel: (x, y) => near(y + 12 * Math.sin(x * Math.PI / 50), 62.5, 1.6) ? ink(0.6) : undefined, // contour lines
}

let count = 0
function draw(dir, re, make) {
  const path = join(root, dir)
  if (!existsSync(path)) return
  for (const f of readdirSync(path)) if (re.test(f)) {
    const [w, h] = size(join(path, f))
    writeFileSync(join(path, f), png(w, h, make(w, h, f)))
    count++
  }
}

const mp = "apps/multiplatform/", images = mp + "common/src/commonMain/moko-resources/images", res = mp + "android/src/main/res/"
draw(images, /^wallpaper_\w+@4x\.png$/, (w, h, f) => wallpapers[f.match(/_(\w+)@/)[1]])
// the app icon's tile, centred in a wide picture
const tile = (w, h) => { const s = Math.min(w, h), m = at(w, h, mark, 1.35), l = (w - s) / 2, t = (h - s) / 2; return (x, y) => box(x, y, l, t, l + s, t + s, s * .22) ? m(x, y) ?? C.blue : undefined }
draw(images, /^(logo|logo_light|vertical_logo)@/, tile)
draw(images, /^icon_foreground_common@/, (w, h) => at(w, h, mark))
draw(images, /^ic_simplex_light@/, (w, h) => { const m = at(w, h, mark, 1.45); return (x, y) => box(x, y, 0, 0, w, h, w * 0.22) ? m(x, y) ?? C.blue : undefined })
draw(images, /^ic_simplex_dark@/, (w, h) => { const m = at(w, h, mark, 1.45); return (x, y) => box(x, y, 0, 0, w, h, w * 0.22) ? m(x, y) ?? C.night : undefined })
draw(images, /^(decentralized|flux_logo|flux_logo_symbol)@/, (w, h) => at(w, h, server(C.blue), 1.5))
draw(images, /^(decentralized|flux_logo)_light@/, (w, h) => at(w, h, server(rgb(tokens.dark.action)), 1.5))
draw(images, /^(privacy|shield)@/, (w, h) => at(w, h, shield, 1.4))
draw(res + "drawable-hdpi", /^icon\.png$/, (w, h) => at(w, h, mark, 1.35))
draw(mp + "common/src/androidMain/res/drawable", /^icon_foreground_android_common\.png$/, (w, h) => at(w, h, mark))
draw(res + "drawable", /^logo(_light)?\.png$/, tile)
for (const d of ["mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"]) {
  for (const [suffix, bg] of [["", C.blue], ["_dark_blue", C.night]]) {
    draw(res + "mipmap-" + d, new RegExp(`^icon${suffix}_foreground\\.png$`), (w, h) => at(w, h, mark))
    draw(res + "mipmap-" + d, new RegExp(`^icon${suffix}\\.png$`), (w, h) => { const m = at(w, h, mark, 1.35); return (x, y) => box(x, y, w * .04, h * .04, w * .96, h * .96, w * .2) ? m(x, y) ?? bg : undefined })
    draw(res + "mipmap-" + d, new RegExp(`^icon${suffix}_round\\.png$|^icon_round${suffix}\\.png$`), (w, h) => { const m = at(w, h, mark, 1.3); return (x, y) => Math.hypot(x - w / 2, y - h / 2) <= w * .48 ? m(x, y) ?? bg : undefined })
  }
  draw(res + "drawable-" + d, /^ntf_(service_)?icon\.png$/, (w, h) => at(w, h, outline, 1.75))
}
// iOS icons have no transparency
const ios = "apps/ios/Shared/Assets.xcassets/"
draw(ios + "AppIcon.appiconset", /\.png$/, (w, h) => { const m = at(w, h, mark, 1.25); return (x, y) => m(x, y) ?? C.blue })
draw(ios + "DarkAppIcon.appiconset", /\.png$/, (w, h) => { const m = at(w, h, mark, 1.25); return (x, y) => m(x, y) ?? C.night })
const rounded = (bg, zoom) => (w, h) => { const m = at(w, h, mark, zoom); return (x, y) => box(x, y, 0, 0, w, h, w * 0.22) ? m(x, y) ?? bg : undefined }
for (const [name, make] of Object.entries({
  "icon-light": rounded(C.blue, 1.35), "icon-dark": rounded(C.night, 1.35), "icon-transparent": (w, h) => at(w, h, mark, 1.5),
  "logo": tile, "logo-light": tile, "vertical_logo": tile,
  "decentralized": (w, h) => at(w, h, server(C.blue), 1.5), "decentralized-light": (w, h) => at(w, h, server(rgb(tokens.dark.action)), 1.5),
  "flux_logo": (w, h) => at(w, h, server(C.blue), 1.5), "flux_logo-light": (w, h) => at(w, h, server(rgb(tokens.dark.action)), 1.5), "flux_logo_symbol": (w, h) => at(w, h, server(C.blue), 1.5),
  "privacy": (w, h) => at(w, h, shield, 1.4), "shield": (w, h) => at(w, h, shield, 1.4)
})) draw(ios + name + ".imageset", /\.png$/, make)
for (const [name, f] of Object.entries(wallpapers)) {
  const [full] = size(join(root, images, `wallpaper_${name}@4x.png`))
  draw(ios + `wallpaper_${name}.imageset`, /\.png$/, w => (x, y) => f(x * full / w, y * full / w))
}

// Desktop: a png, and the same picture packed for Windows and macOS
const desk = join(root, mp, "desktop/src/jvmMain/resources/distribute/")
const icon = n => png(n, n, rounded(C.blue, 1.35)(n, n))
writeFileSync(desk + "simplex.png", icon(size(desk + "simplex.png")[0]))
{
  const parts = [16, 32, 48, 256].map(n => [n, icon(n)]), head = Buffer.alloc(6 + 16 * parts.length)
  head.writeUInt16LE(1, 2); head.writeUInt16LE(parts.length, 4)
  let at = head.length
  parts.forEach(([n, data], i) => {
    const o = 6 + 16 * i
    head[o] = head[o + 1] = n % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(data.length, o + 8); head.writeUInt32LE(at, o + 12)
    at += data.length
  })
  writeFileSync(desk + "simplex.ico", Buffer.concat([head, ...parts.map(x => x[1])]))
  const chunks = [["ic07", 128], ["ic08", 256], ["ic09", 512]].map(([type, n]) => { const d = icon(n), h = Buffer.alloc(8); h.write(type); h.writeUInt32BE(d.length + 8, 4); return Buffer.concat([h, d]) })
  const body = Buffer.concat(chunks), h = Buffer.alloc(8); h.write("icns"); h.writeUInt32BE(body.length + 8, 4)
  writeFileSync(desk + "simplex.icns", Buffer.concat([h, body]))
  count += 3
}

for (const name of ["supporter", "legend", "investor"]) for (const file of [join(images, `badge_${name}.svg`), join(ios, `badge-${name}.imageset/badge-${name}.svg`)]) {
  writeFileSync(join(root, file), `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="${tokens.light.action}" d="M12 2 20 6 20 13Q20 19 12 22 4 19 4 13L4 6Z"/></svg>\n`)
  count++
}
writeFileSync(join(root, res, "values/icon_background.xml"), `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="icon_background">${tokens.light.action}</color>\n</resources>`)
writeFileSync(join(root, res, "values/icon_dark_blue_background.xml"), `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="icon_dark_blue_background">#0D1A5C</color>\n</resources>`)
console.log(`${count} images drawn`)
