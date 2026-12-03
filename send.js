const fs = require("fs");
const path = require("path");
const readline = require("readline");
const qrcode = require("qrcode-terminal");
const XLSX = require("xlsx");
const { Client, LocalAuth } = require("whatsapp-web.js");

const ROOT = __dirname;
const NUMBERS_TXT = path.join(ROOT, "numbers.txt");
const NUMBERS_XLSX = path.join(ROOT, "numbers.xlsx");
const TEMPLATE_XLSX = path.join(ROOT, "numbers-template.xlsx");
const MESSAGE_FILE = path.join(ROOT, "message.txt");
const RESULTS_FILE = path.join(ROOT, "send-results.txt");
const DEFAULT_VIDEO = path.join(ROOT, "video.mp4");

function readText(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error("Missing file: " + filePath);
  }
  return fs.readFileSync(filePath, "utf8");
}

function normalizeNumber(raw) {
  let digits = String(raw).replace(/[^\d]/g, "");
  if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  if (digits.length === 10) {
    digits = "91" + digits;
  }
  if (digits.length < 11 || digits.length > 15) {
    return null;
  }
  return digits;
}

function loadNumbersFromTxt() {
  const lines = readText(NUMBERS_TXT).split(/\r?\n/);
  const seen = new Set();
  const numbers = [];
  const skipped = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const number = normalizeNumber(trimmed);
    if (!number) {
      skipped.push(trimmed);
      continue;
    }
    if (seen.has(number)) continue;
    seen.add(number);
    numbers.push({ phone: number, name: "", customMessage: "", videoFile: "" });
  }

  return { numbers, skipped };
}

function loadNumbersFromExcel(filePath) {
  if (!fs.existsSync(filePath)) {
    return null;
  }

  const workbook = XLSX.readFile(filePath);
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  const jsonData = XLSX.utils.sheet_to_json(worksheet);

  const seen = new Set();
  const numbers = [];
  const skipped = [];

  for (const row of jsonData) {
    const phoneRaw = row.Phone || row.phone || row.Number || row.number || row["Phone Number"] || row["phone_number"];
    if (!phoneRaw) {
      skipped.push("Missing phone number in row: " + JSON.stringify(row));
      continue;
    }

    const phone = normalizeNumber(phoneRaw);
    if (!phone) {
      skipped.push("Invalid phone: " + phoneRaw);
      continue;
    }

    if (seen.has(phone)) continue;
    seen.add(phone);

    numbers.push({
      phone,
      name: String(row.Name || row.name || "").trim(),
      customMessage: String(row.CustomMessage || row.customMessage || row.Message || row.message || "").trim(),
      videoFile: String(row.VideoFile || row.videoFile || row.Video || row.video || "").trim(),
    });
  }

  return { numbers, skipped };
}

function loadNumbers() {
  // Try Excel files first
  const excelFiles = [NUMBERS_XLSX, TEMPLATE_XLSX];
  for (const excelFile of excelFiles) {
    const result = loadNumbersFromExcel(excelFile);
    if (result && result.numbers.length > 0) {
      console.log(`📊 Loaded ${result.numbers.length} numbers from ${path.basename(excelFile)}`);
      if (result.skipped.length) {
        console.log("⚠️  Skipped rows:");
        result.skipped.forEach((s) => console.log("   - " + s));
      }
      return result;
    }
  }

  // Fallback to text file
  if (fs.existsSync(NUMBERS_TXT)) {
    const result = loadNumbersFromTxt();
    console.log(`📄 Loaded ${result.numbers.length} numbers from numbers.txt`);
    if (result.skipped.length) {
      console.log("⚠️  Skipped lines:");
      result.skipped.forEach((s) => console.log("   - " + s));
    }
    return result;
  }

  throw new Error("No numbers found. Create numbers.xlsx, numbers-template.xlsx, or numbers.txt");
}

function loadMessage() {
  const message = readText(MESSAGE_FILE).replace(/^\uFEFF/, "").trim();
  if (!message) {
    throw new Error("message.txt is empty. Write the message, then run again.");
  }
  return message;
}

function ask(question) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Conservative pacing is the default. Timing alone cannot prevent account restrictions.
// Use --delay=MIN-MAX (seconds) only to meet an approved operational policy.
function getDelayRange() {
  const arg = process.argv.find((a) => a.startsWith("--delay="));
  if (arg) {
    const [min, max] = arg.slice("--delay=".length).split("-").map(Number);
    if (!isNaN(min) && !isNaN(max) && min >= 0 && max >= min) {
      return { min: min * 1000, max: max * 1000 };
    }
  }
  return { min: 8000, max: 13000 };
}
const DELAY = getDelayRange();

function pauseBetweenSends() {
  const ms = DELAY.min + Math.floor(Math.random() * (DELAY.max - DELAY.min));
  return sleep(ms);
}

// Cache so the logo and link previews are read/fetched once, not once per recipient.
let cachedLogo;
const previewCache = new Map();

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(label + " timed out after " + Math.round(ms / 1000) + "s"));
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function readMeta(html, property) {
  const quoted = property.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(
      "<meta[^>]+(?:property|name)=[\"']" + quoted + "[\"'][^>]+content=[\"']([^\"']*)[\"']",
      "i"
    ),
    new RegExp(
      "<meta[^>]+content=[\"']([^\"']*)[\"'][^>]+(?:property|name)=[\"']" + quoted + "[\"']",
      "i"
    ),
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match) {
      return match[1]
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">");
    }
  }
  return "";
}

function loadLogo() {
  if (cachedLogo !== undefined) return cachedLogo;
  const logoPath = path.join(ROOT, "logo.png");
  cachedLogo = fs.existsSync(logoPath)
    ? {
        data: fs.readFileSync(logoPath).toString("base64"),
        mimetype: "image/png",
        filename: "castlewise.png",
      }
    : null;
  return cachedLogo;
}

async function previewFromPage(text) {
  const match = String(text).match(/https?:\/\/[^\s]+/i);
  if (!match) return null;
  const url = match[0].replace(/[),.;]+$/, "");
  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(15000),
      headers: {
        "user-agent": "WhatsApp/2.23.20.0",
      },
    });
    const html = await response.text();
    const titleTag = html.match(/<title[^>]*>([^<]*)<\/title>/i);
    const logoPath = path.join(ROOT, "logo.jpg");
    const thumbnail = fs.existsSync(logoPath) ? fs.readFileSync(logoPath).toString("base64") : "";
    return {
      url,
      title: readMeta(html, "og:title") || (titleTag ? titleTag[1].trim() : ""),
      description: readMeta(html, "og:description") || readMeta(html, "description"),
      thumbnail,
    };
  } catch (error) {
    return {
      url,
      title: "",
      description: "",
      error: error && error.message ? error.message : String(error),
    };
  }
}

function getVideoData(videoPath) {
  if (!fs.existsSync(videoPath)) {
    return null;
  }
  const stats = fs.statSync(videoPath);
  const maxSize = 16 * 1024 * 1024; // 16MB limit for WhatsApp
  if (stats.size > maxSize) {
    console.log(`⚠️  Video ${path.basename(videoPath)} is ${(stats.size / 1024 / 1024).toFixed(1)}MB - exceeds 16MB limit`);
    return null;
  }
  return {
    data: fs.readFileSync(videoPath).toString("base64"),
    mimetype: "video/mp4",
    filename: path.basename(videoPath),
  };
}

async function sendOne(client, number, text, videoData) {
  const logo = loadLogo();
  let pagePreview = null;
  if (!logo && !videoData && /https?:\/\/\S+/i.test(text)) {
    try {
      if (!previewCache.has(text)) {
        previewCache.set(text, await previewFromPage(text));
      }
      pagePreview = previewCache.get(text);
    } catch (error) {
      pagePreview = {
        url: (text.match(/https?:\/\/[^\s]+/i) || [""])[0],
        title: "",
        description: "",
        error: error && error.message ? error.message : String(error),
      };
    }
  }

  const result = await withTimeout(
    client.pupPage.evaluate(async (phone, body, fallback, media, videoMedia) => {
      function pageTimeout(promise, ms, label) {
        return Promise.race([
          promise,
          new Promise((_, reject) => {
            setTimeout(() => reject(new Error(label + " timed out")), ms);
          }),
        ]);
      }

      function previewFields(raw, url) {
        const source = raw && raw.data ? raw.data : raw;
        if (!source || typeof source !== "object") return { fields: null, keys: [] };
        const allowed = [
          "title",
          "description",
          "canonicalUrl",
          "matchedText",
          "thumbnail",
          "thumbnailHQ",
          "thumbnailDirectPath",
          "thumbnailSha256",
          "thumbnailEncSha256",
          "thumbnailWidth",
          "thumbnailHeight",
          "mediaKey",
          "mediaKeyTimestamp",
          "richPreviewType",
          "doNotPlayInline",
          "faviconMmsMetadata",
          "jpegThumbnail",
        ];
        const fields = { subtype: "url", preview: true };
        allowed.forEach((key) => {
          if (source[key] != null) fields[key] = source[key];
        });
        fields.matchedText = fields.matchedText || url;
        fields.canonicalUrl = fields.canonicalUrl || url;
        if (!fields.title && !fields.description) {
          return { fields: null, keys: Object.keys(source) };
        }
        return { fields, keys: Object.keys(source) };
      }

      try {
        const phoneWid = window.require("WAWebWidFactory").createWid(phone + "@c.us");
        const exists = await window.require("WAWebQueryExistsJob").queryWidExists(phoneWid);
        if (!exists || !exists.wid) {
          return { status: "SKIP", detail: "not on WhatsApp" };
        }

        const opened = await window
          .require("WAWebFindChatAction")
          .findOrCreateLatestChat(exists.wid);
        const chat = opened && opened.chat ? opened.chat : opened;
        const chatId = chat && chat.id ? chat.id._serialized : "";
        if (!chat) {
          return { status: "FAIL", detail: "could not open the WhatsApp chat" };
        }

        const urlMatch = String(body).match(/https?:\/\/[^\s]+/i);
        const url = urlMatch ? urlMatch[0].replace(/[),.;]+$/, "") : "";
        const useImage = Boolean(media && media.data);
        const useVideo = Boolean(videoMedia && videoMedia.data);
        let card = null;
        let previewKeys = [];
        let previewError = fallback && fallback.error ? fallback.error : "";

        if (!useImage && !useVideo && url) {
          try {
            const { findLink } = window.require("WALinkify");
            const link = findLink(body) || findLink(url) || url;
            const raw = await pageTimeout(
              window.require("WAWebLinkPreviewChatAction").getLinkPreview(link),
              20000,
              "Link preview"
            );
            const parsed = previewFields(raw, url);
            card = parsed.fields;
            previewKeys = parsed.keys;
          } catch (error) {
            previewError = String(error && error.message ? error.message : error);
          }

          if (!card && fallback && (fallback.title || fallback.description)) {
            card = {
              subtype: "url",
              preview: true,
              matchedText: url,
              canonicalUrl: fallback.url || url,
              title: "",
              description: "",
            };
          }

          if (card && fallback) {
            const host = (() => {
              try {
                return new URL(url).host;
              } catch (error) {
                return "";
              }
            })();
            const weak = (value) => {
              const text = String(value || "").trim();
              return !text || text === url || text === host;
            };
            if (weak(card.title) && fallback.title) card.title = fallback.title;
            if (weak(card.description) && fallback.description) {
              card.description = fallback.description;
            }
            card.matchedText = url;
            card.canonicalUrl = fallback.url || url;
            if (fallback.thumbnail) {
              delete card.thumbnailDirectPath;
              delete card.thumbnailSha256;
              delete card.thumbnailEncSha256;
              delete card.thumbnailHQ;
              delete card.mediaKey;
              delete card.mediaKeyTimestamp;
              card.thumbnail = fallback.thumbnail;
              card.jpegThumbnail = fallback.thumbnail;
              card.thumbnailWidth = 640;
              card.thumbnailHeight = 640;
            }
          }

          if (!card || !card.title) {
            return {
              status: "FAIL",
              detail:
                "Link card was not ready for " +
                url +
                (previewError ? " (" + previewError + ")" : "") +
                (previewKeys.length ? " keys: " + previewKeys.join(",") : ""),
            };
          }
        }

        const beforeModels =
          chat.msgs && chat.msgs.getModelsArray ? chat.msgs.getModelsArray() : [];
        const normalize = (value) => String(value || "").replace(/\r\n/g, "\n").trim();
        const idOf = (message) => {
          if (!message || message.id == null) return "";
          if (typeof message.id === "string") return message.id;
          if (message.id._serialized) return message.id._serialized;
          return "";
        };
        const expected = normalize(body);
        const textOf = (item) => {
          if (!item) return "";
          const caption = normalize(item.caption || "");
          const text = normalize(item.body || "");
          if (caption === expected) return caption;
          if (text === expected) return text;
          return "";
        };
        const bodyCount = (list) => list.filter((item) => textOf(item) === expected).length;
        const beforeBodyCount = bodyCount(beforeModels);
        let sendError = "";
        let msg = null;
        try {
          if (useVideo) {
            // Send video with caption
            const mediaData = await window.WWebJS.processMediaData(videoMedia, {
              forceMediaHd: true,
              sendToChannel: false,
              sendToStatus: false,
            });
            const plain = { caption: body, type: mediaData.type || "video" };
            [
              "mimetype",
              "size",
              "fullWidth",
              "fullHeight",
              "filehash",
              "encFilehash",
              "mediaKey",
              "mediaKeyTimestamp",
              "directPath",
              "deprecatedMms3Url",
              "preview",
              "uploadhash",
              "streamingSidecar",
              "isViewOnce",
            ].forEach((key) => {
              const value = mediaData[key];
              if (value == null || typeof value === "function") return;
              if (typeof value === "object" && !(value instanceof Uint8Array)) return;
              plain[key] = value;
            });

            const { getMaybeMeLidUser, getMaybeMePnUser } = window.require("WAWebUserPrefsMeUser");
            const from = chat.id.isLid() ? getMaybeMeLidUser() : getMaybeMePnUser();
            const newId = await window.require("WAWebMsgKey").newId();
            const newMsgKey = new (window.require("WAWebMsgKey"))({
              from: from,
              to: chat.id,
              id: newId,
              selfDir: "out",
            });
            const message = {
              ...plain,
              id: newMsgKey,
              ack: 0,
              body: typeof plain.preview === "string" ? plain.preview : "",
              from: from,
              to: chat.id,
              local: true,
              self: "out",
              t: parseInt(Date.now() / 1000, 10),
              isNewMsg: true,
              type: "video",
            };
            const [msgPromise, sendMsgResultPromise] = window
              .require("WAWebSendMsgChatAction")
              .addAndSendMsgToChat(chat, message);
            await msgPromise;
            await sendMsgResultPromise;
            msg = window.require("WAWebCollections").Msg.get(newMsgKey._serialized) || message;
          } else if (useImage) {
            // Send image with caption
            const mediaData = await window.WWebJS.processMediaData(media, {
              forceMediaHd: true,
              sendToChannel: false,
              sendToStatus: false,
            });
            const plain = { caption: body, type: mediaData.type || "image" };
            [
              "mimetype",
              "size",
              "fullWidth",
              "fullHeight",
              "filehash",
              "encFilehash",
              "mediaKey",
              "mediaKeyTimestamp",
              "directPath",
              "deprecatedMms3Url",
              "preview",
              "uploadhash",
              "streamingSidecar",
              "isViewOnce",
            ].forEach((key) => {
              const value = mediaData[key];
              if (value == null || typeof value === "function") return;
              if (typeof value === "object" && !(value instanceof Uint8Array)) return;
              plain[key] = value;
            });

            const { getMaybeMeLidUser, getMaybeMePnUser } = window.require("WAWebUserPrefsMeUser");
            const from = chat.id.isLid() ? getMaybeMeLidUser() : getMaybeMePnUser();
            const newId = await window.require("WAWebMsgKey").newId();
            const newMsgKey = new (window.require("WAWebMsgKey"))({
              from: from,
              to: chat.id,
              id: newId,
              selfDir: "out",
            });
            const message = {
              ...plain,
              id: newMsgKey,
              ack: 0,
              body: typeof plain.preview === "string" ? plain.preview : "",
              from: from,
              to: chat.id,
              local: true,
              self: "out",
              t: parseInt(Date.now() / 1000, 10),
              isNewMsg: true,
              type: "image",
            };
            const [msgPromise, sendMsgResultPromise] = window
              .require("WAWebSendMsgChatAction")
              .addAndSendMsgToChat(chat, message);
            await msgPromise;
            await sendMsgResultPromise;
            msg = window.require("WAWebCollections").Msg.get(newMsgKey._serialized) || message;
          } else {
            // Send text message (with optional link card)
            msg = await window.WWebJS.sendMessage(chat, body, {
              waitUntilMsgSent: true,
              linkPreview: false,
              extraOptions: card || undefined,
            });
          }
        } catch (error) {
          sendError = String(error && error.stack ? error.stack : error);
        }

        await new Promise((resolve) => setTimeout(resolve, 500));
        const models = chat.msgs && chat.msgs.getModelsArray ? chat.msgs.getModelsArray() : [];
        const matches = models.filter((item) => textOf(item) === expected);
        const sent = matches.length > beforeBodyCount ? matches[matches.length - 1] : null;
        const messageId = (msg && idOf(msg)) || idOf(sent) || (sent ? "stored" : "");
        const renderedTitle = (msg && msg.title) || (sent && sent.title) || "";
        let ack =
          (msg && typeof msg.ack === "number" ? msg.ack : 0) ||
          (sent && typeof sent.ack === "number" ? sent.ack : 0);

        if (!messageId) {
          const newest = models.length ? models[models.length - 1] : null;
          return {
            status: "FAIL",
            detail:
              "WhatsApp did not accept the message. card " +
              ((card && card.title) || "") +
              ". copies " +
              beforeBodyCount +
              "->" +
              matches.length +
              ". newest \"" +
              (newest && newest.body ? String(newest.body).slice(0, 40) : "") +
              "\"" +
              (sendError ? " (" + sendError.slice(0, 300) + ")" : ""),
          };
        }

        if (!useImage && !useVideo && url && card && renderedTitle !== card.title) {
          return {
            status: "FAIL",
            detail:
              "Link card showed \"" +
              renderedTitle +
              "\" instead of \"" +
              card.title +
              "\"",
          };
        }

        const started = Date.now();
        while (ack < 1 && Date.now() - started < 8000) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          const current = window.require("WAWebCollections").Msg.get(messageId);
          if (current) ack = current.ack;
        }

        let detail = "";
        if (useVideo) {
          detail = "video sent with caption";
        } else if (useImage) {
          detail = "image sent with caption";
        } else if (renderedTitle) {
          detail = "link card: " + renderedTitle;
        } else {
          detail = "text message sent";
        }

        return {
          status: "PENDING",
          detail,
          ack,
          messageId,
        };
      } catch (error) {
        return {
          status: "FAIL",
          detail: String(error && error.message ? error.message : error),
        };
      }
    }, number, text, pagePreview, logo, videoData),
    180000, // 3 minutes timeout for video upload
    "Sending to " + number
  );

  if (result.status !== "PENDING") {
    return { status: result.status, number, detail: result.detail };
  }
  if (result.ack < 1) {
    return {
      status: "FAIL",
      number,
      detail: "still pending in chat " + result.detail + " (ack " + result.ack + ")",
    };
  }

  const delivery =
    result.ack >= 3 ? "read" : result.ack >= 2 ? "delivered to the phone" : "accepted by WhatsApp";
  return { status: "SENT", number, detail: delivery };
}

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  ].filter(Boolean);

  return candidates.find((candidate) => fs.existsSync(candidate)) || null;
}

function writeResults(rows) {
  const stamp = new Date().toISOString();
  const body = [
    "Run: " + stamp,
    ...rows.map((row) => row.status + "\t" + row.number + "\t" + row.detail),
    "",
  ].join("\n");
  fs.writeFileSync(RESULTS_FILE, body, "utf8");
}

async function sendAll(client, numbers, defaultMessage, defaultVideoData) {
  const rows = [];
  const videoCache = new Map();

  for (let index = 0; index < numbers.length; index += 1) {
    const recipient = numbers[index];
    const number = recipient.phone;
    const label = index + 1 + "/" + numbers.length + " " + number + (recipient.name ? " (" + recipient.name + ")" : "");

    // Use custom message if provided, otherwise default
    const message = recipient.customMessage || defaultMessage;

    // Use custom video if provided, otherwise default
    let videoData = defaultVideoData;
    if (recipient.videoFile) {
      const customVideoPath = path.resolve(ROOT, recipient.videoFile);
      if (!videoCache.has(customVideoPath)) videoCache.set(customVideoPath, getVideoData(customVideoPath));
      videoData = videoCache.get(customVideoPath);
      if (!videoData) {
        console.log("⚠️  Custom video not found or too large: " + recipient.videoFile + ", using default");
        videoData = defaultVideoData;
      }
    }

    try {
      const row = await sendOne(client, number, message, videoData);
      console.log(row.status + "  " + label + "  (" + row.detail + ")");
      rows.push(row);
    } catch (error) {
      const detail = error && error.message ? error.message : String(error);
      console.log("FAIL  " + label + "  (" + detail + ")");
      rows.push({ status: "FAIL", number, detail });
    }

    if (index < numbers.length - 1) {
      await pauseBetweenSends();
    }
  }

  return rows;
}

async function main() {
  const { numbers, skipped } = loadNumbers();
  const defaultMessage = loadMessage();

  // Load default video
  const defaultVideoData = getVideoData(DEFAULT_VIDEO);
  if (defaultVideoData) {
    console.log("📹 Default video loaded: " + path.basename(DEFAULT_VIDEO));
  } else {
    console.log("📹 No default video found (video.mp4) - sending text only");
  }

  if (numbers.length === 0) {
    throw new Error(
      "No numbers found. Add data to numbers.xlsx, numbers-template.xlsx, or numbers.txt, then run again."
    );
  }

  console.log("");
  console.log("📝 Default Message:");
  console.log("----------------------------------------");
  console.log(defaultMessage);
  console.log("----------------------------------------");
  console.log("👥 Recipients: " + numbers.length);
  numbers.forEach((recipient, index) => {
    const custom = recipient.customMessage ? " [custom msg]" : "";
    const video = recipient.videoFile ? " [custom video]" : (defaultVideoData ? " [default video]" : "");
    console.log("  " + (index + 1) + ". " + recipient.phone + (recipient.name ? " - " + recipient.name : "") + custom + video);
  });
  if (skipped.length) {
    console.log("Ignored (not a valid phone number):");
    skipped.forEach((line) => console.log("  - " + line));
  }
  console.log("");
  console.log("Each message is sent from your own WhatsApp account.");
  console.log(
    "There is a " + DELAY.min / 1000 + "-" + DELAY.max / 1000 + " second pause between people."
  );
  console.log("");

  if (!process.argv.includes("--confirm-consent")) {
    throw new Error("Safety check: verify every recipient explicitly opted in, then rerun with --confirm-consent.");
  }

  const skipConfirm = process.argv.includes("--yes");
  if (!skipConfirm) {
    const answer = await ask('Confirm all recipients opted in. Type YES to send, or anything else to cancel: ');
    if (answer.toLowerCase() !== "yes") {
      console.log("Cancelled. Nothing was sent.");
      return;
    }
  }

  const browserPath = findBrowser();
  if (!browserPath) {
    throw new Error(
      "Chrome or Edge was not found. Install Google Chrome, or set CHROME_PATH to the browser .exe."
    );
  }

  console.log("Opening WhatsApp Web with " + browserPath);
  console.log("If a QR code appears, scan it from WhatsApp -> Linked devices.");
  console.log("");

  const client = new Client({
    authStrategy: new LocalAuth({ dataPath: path.join(ROOT, ".wwebjs_auth") }),
    puppeteer: {
      headless: false,
      executablePath: browserPath,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    },
  });

  const ready = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error("Timed out waiting for WhatsApp to connect (2 minutes)."));
    }, 120000);

    client.on("qr", (qr) => {
      qrcode.generate(qr, { small: true });
      console.log("Scan the QR code above with your phone.");
    });

    client.on("authenticated", () => {
      console.log("Phone linked. Waiting until WhatsApp is ready...");
    });

    client.on("auth_failure", (messageText) => {
      clearTimeout(timeout);
      reject(new Error("WhatsApp login failed: " + messageText));
    });

    client.on("ready", () => {
      clearTimeout(timeout);
      console.log("WhatsApp is ready.");
      resolve();
    });

    client.on("disconnected", (reason) => {
      console.log("WhatsApp disconnected: " + reason);
    });
  });

  await client.initialize();
  await ready;

  const rows = await sendAll(client, numbers, defaultMessage, defaultVideoData);
  writeResults(rows);

  const sent = rows.filter((row) => row.status === "SENT").length;
  const skippedRows = rows.filter((row) => row.status === "SKIP").length;
  const failed = rows.filter((row) => row.status === "FAIL").length;

  console.log("");
  console.log(
    "Done. Sent " + sent + ", skipped " + skippedRows + ", failed " + failed + "."
  );
  console.log("Details saved to send-results.txt");
  console.log("Keeping WhatsApp open so your phone can show the chat...");

  await sleep(8000);
  try {
    await client.destroy();
  } catch (error) {
    console.log("WhatsApp window closed.");
  }
}

main().catch((error) => {
  console.error("");
  console.error(error.message || error);
  process.exitCode = 1;
});