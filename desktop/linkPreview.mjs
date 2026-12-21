import { createHash } from "node:crypto";
import { lookup } from "node:dns";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import path from "node:path";
import { youtubeVideo } from "./youtube.mjs";
import { Parser } from "htmlparser2";
import { imageSize } from "image-size";
import ipaddr from "ipaddr.js";

const maxImage = 4 * 1024 * 1024;
const maxHead = 512 * 1024;

export function publicAddress(address) {
  const ip = ipaddr.parse(address);
  return ip.range() === "unicast" && (ip.kind() === "ipv4" || ip.match(ipaddr.parse("2000::"), 3));
}

export function previewUrl(value, base) {
  const url = new URL(value, base);
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!["https:", "http:"].includes(url.protocol) || url.port || url.username || url.password ||
      url.href.length > 8192 || /(^|\.)(localhost|local|internal)$/i.test(host) ||
      (isIP(host) ? !publicAddress(host) : !host.includes("."))) throw Error("Invalid preview URL");
  return url;
}

// Check the address used by the socket itself, including redirects and CDN images.
// Numeric hosts bypass lookup, so previewUrl checks them before every request.
function publicLookup(host, options, done) {
  lookup(host, { ...options, all: true }, (error, addresses) => {
    if (error) return done(error);
    const allowed = addresses.filter(({ address }) => publicAddress(address));
    if (!allowed.length) return done(Error("No public address"));
    if (options.all) return done(null, allowed);
    done(null, allowed[0].address, allowed[0].family);
  });
}

async function download(url, signal, kind = "page", redirects = 3) {
  const client = url.protocol === "https:" ? https : http;
  const response = await new Promise((resolve, reject) => {
    client.get(url, {
      agent: false, lookup: publicLookup, signal,
      headers: { "User-Agent": "Solaris/1.0 (Link Preview)", "Accept-Encoding": "identity",
        Accept: kind === "image" ? "image/jpeg,image/png,image/webp" :
          kind === "oembed" ? "application/json" : "text/html,application/xhtml+xml,image/*" },
    }, resolve).on("error", reject);
  });
  try {
    const { statusCode, headers } = response;
    if ([301, 302, 303, 307, 308].includes(statusCode) && redirects && headers.location)
      return download(previewUrl(headers.location, url), signal, kind, redirects - 1);
    if (statusCode !== 200) throw Error("Preview unavailable");
    const mime = headers["content-type"]?.split(";")[0].trim().toLowerCase();
    const image = ["image/jpeg", "image/png", "image/webp"].includes(mime);
    if (kind === "oembed" ? mime !== "application/json" :
        !image && (kind === "image" || !["text/html", "application/xhtml+xml"].includes(mime)))
      throw Error("Unsupported preview");
    const chunks = [];
    let size = 0;
    for await (const chunk of response) {
      size += chunk.length;
      if (image && size > maxImage) throw Error("Image too large");
      chunks.push(chunk);
      if (!image && (size >= maxHead || /<\/head\s*>/i.test(chunk.toString("latin1")))) break;
    }
    return { url, image, bytes: Buffer.concat(chunks).subarray(0, image ? maxImage : maxHead) };
  } finally {
    response.destroy();
  }
}

export function metadata(html) {
  let title = "", inTitle = false, source = "";
  const fields = new Map();
  const parser = new Parser({
    onopentag(name, attrs) {
      if (name === "body") parser.pause();
      if (name === "title") inTitle = true;
      if (name === "link" && /^image_src$/i.test(attrs.rel) && attrs.href)
        source ||= attrs.href;
      if (name !== "meta") return;
      const key = (attrs.property || attrs.name || attrs.itemprop || "").toLowerCase();
      const content = attrs.content?.trim();
      if (!content) return;
      if (!fields.has(key)) fields.set(key, []);
      fields.get(key).push(content);
    },
    ontext(text) { if (inTitle) title += text; },
    onclosetag(name) { if (name === "title") inTitle = false; },
  });
  parser.end(html);
  return {
    title: (fields.get("og:title")?.[0] || fields.get("twitter:title")?.[0] || title)
      .replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069\s]+/g, " ").trim().slice(0, 200),
    images: [...new Set(["og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src", "image"]
      .flatMap(key => fields.get(key) || []).concat(source).filter(Boolean))],
  };
}

function cacheFile(profile, href) {
  const key = createHash("sha256").update(new URL(href).href).digest("hex");
  return path.join(profile, "link-thumbnails", key + ".jpg");
}

// Opening a document only reads this local thumbnail. Only a user action calls download.
export async function readThumbnail(profile, href) {
  try {
    return "data:image/jpeg;base64," + await readFile(cacheFile(profile, href), "base64");
  } catch {
    return null;
  }
}

export async function createLinkPreview(profile, href, nativeImage) {
  const signal = AbortSignal.timeout(8000);
  let title = "";
  try {
    const url = previewUrl(href);
    const video = youtubeVideo(url.href);
    const endpoint = video && new URL("https://www.youtube.com/oembed");
    if (video) endpoint.searchParams.set("url", video.link);
    const page = await download(endpoint || url, signal, video ? "oembed" : "page");
    let images = [page.url];
    if (!page.image) {
      const text = page.bytes.toString("utf8");
      const meta = video ? JSON.parse(text) : metadata(text);
      title = String(meta.title || "").trim().slice(0, 200);
      images = video ? [meta.thumbnail_url].filter(Boolean) : meta.images;
    }
    // A social image can be stale or unsupported. Try other photos published
    // by this page within the same deadline, never a favicon or unrelated URL.
    for (const candidate of images.slice(0, 3)) {
      if (signal.aborted) break;
      try {
        const bytes = page.image ? page.bytes : (await download(previewUrl(candidate, page.url), signal, "image")).bytes;
        const { width, height, type } = imageSize(bytes);
        if (!["jpg", "png", "webp"].includes(type) || !width || !height || width * height > 16000000)
          continue;
        const image = nativeImage.createFromBuffer(bytes);
        if (image.isEmpty()) continue;
        const scale = Math.min(1, 640 / width, 480 / height);
        const thumb = image.resize({ width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) });
        const file = cacheFile(profile, href);
        await mkdir(path.dirname(file), { recursive: true });
        await writeFile(file, thumb.toJPEG(85));
        return { title, saved: true };
      } catch {
        // Keep trying the remaining candidates.
      }
    }
  } catch {
    // A blocked site, missing image or offline Mac can still produce a usable bookmark.
  }
  return { title, saved: false };
}
