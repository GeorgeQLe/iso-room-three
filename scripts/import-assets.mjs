import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";

const manifestPath = process.argv[2];
if (!manifestPath) throw new Error("Usage: pnpm import-assets ./assets.pinned.json");
const manifest = JSON.parse(await readFile(resolve(manifestPath), "utf8"));
if (!/^https:\/\//.test(manifest.url) || !/^[a-f0-9]{64}$/.test(manifest.sha256)) {
  throw new Error("Manifest must pin an HTTPS url and lowercase 64-character sha256");
}
const response = await fetch(manifest.url);
if (!response.ok) throw new Error(`Asset download failed: ${response.status}`);
const bytes = Buffer.from(await response.arrayBuffer());
const actual = createHash("sha256").update(bytes).digest("hex");
if (actual !== manifest.sha256) throw new Error(`Checksum mismatch: expected ${manifest.sha256}, received ${actual}`);
const target = resolve("assets/imported", manifest.id);
await mkdir(resolve(target, "thumbnails"), { recursive: true });
await writeFile(resolve(target, basename(new URL(manifest.url).pathname) || "archive.bin"), bytes);
const assets = (manifest.assets ?? []).map((asset) => ({
  id: asset.id, source: asset.source, footprint: asset.footprint ?? { width: 1, height: 1 },
  thumbnail: `thumbnails/${asset.id}.svg`,
}));
for (const asset of assets) {
  const label = String(asset.id).replaceAll(/[<>&'"]/g, "");
  await writeFile(resolve(target, asset.thumbnail), `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#293441"/><text x="128" y="132" text-anchor="middle" fill="white" font-family="sans-serif">${label}</text></svg>`);
}
await writeFile(resolve(target, "catalog.json"), `${JSON.stringify(assets, null, 2)}\n`);
await writeFile(resolve(target, "attribution.json"), `${JSON.stringify({
  id: manifest.id, title: manifest.title, author: manifest.author, license: manifest.license,
  source: manifest.url, sha256: manifest.sha256, importedAt: new Date().toISOString(),
}, null, 2)}\n`);
console.log(`Verified and stored ${manifest.id} with catalog metadata in ${target}`);
