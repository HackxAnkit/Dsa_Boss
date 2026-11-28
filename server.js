import { createReadStream } from "node:fs";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";

const apiKey = process.env.GEMINI_API_KEY?.trim();
if (!apiKey) {
  console.error("GEMINI_API_KEY is required. Set it in .env or the hosting environment.");
  process.exit(1);
}

const ai = new GoogleGenAI({ apiKey });
const pagePath = fileURLToPath(new URL("./Project/index.html", import.meta.url));
const maxBodyBytes = 16 * 1024;
const maxQuestionLength = 8_000;
const rateLimitWindowMs = 60_000;
const maxRequestsPerWindow = 10;
const requestsByIp = new Map();

setInterval(() => {
  const now = Date.now();
  for (const [ip, bucket] of requestsByIp) {
    if (now - bucket.startedAt >= rateLimitWindowMs) {
      requestsByIp.delete(ip);
    }
  }
}, rateLimitWindowMs).unref();

function sendJson(response, statusCode, data) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(data));
}

async function readJsonBody(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (Buffer.byteLength(body) > maxBodyBytes) {
      request.resume();
      const error = new Error("Request body is too large.");
      error.statusCode = 413;
      throw error;
    }
  }

  try {
    return JSON.parse(body);
  } catch {
    const error = new Error("Request body must be valid JSON.");
    error.statusCode = 400;
    throw error;
  }
}

function isRateLimited(ip) {
  const now = Date.now();
  let bucket = requestsByIp.get(ip);
  if (!bucket || now - bucket.startedAt >= rateLimitWindowMs) {
    bucket = { startedAt: now, count: 0 };
    requestsByIp.set(ip, bucket);
  }

  bucket.count += 1;
  return bucket.count > maxRequestsPerWindow;
}

const server = createServer(async (request, response) => {
  const pathname = new URL(request.url, "http://localhost").pathname;

  if (pathname === "/") {
    if (request.method !== "GET") {
      response.writeHead(405, { Allow: "GET", "Content-Type": "text/plain; charset=utf-8" });
      response.end("Method not allowed.");
      return;
    }

    response.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    });
    createReadStream(pagePath).pipe(response);
    return;
  }

  if (pathname !== "/api/generate") {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found.");
    return;
  }

  if (request.method !== "POST") {
    response.writeHead(405, {
      Allow: "POST",
      "Content-Type": "text/plain; charset=utf-8",
    });
    response.end("Method not allowed.");
    return;
  }

  if (isRateLimited(request.socket.remoteAddress ?? "unknown")) {
    sendJson(response, 429, { error: "Too many requests. Please try again in a minute." });
    return;
  }

  if (!request.headers["content-type"]?.startsWith("application/json")) {
    sendJson(response, 415, { error: "Content-Type must be application/json." });
    return;
  }

  try {
    const body = await readJsonBody(request);
    const question = typeof body.question === "string" ? body.question.trim() : "";
    if (!question || question.length > maxQuestionLength) {
      sendJson(response, 400, {
        error: `Question must be between 1 and ${maxQuestionLength} characters.`,
      });
      return;
    }

    const result = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: question,
      config: {
        systemInstruction:
          "You are a Coding Instructor, who answer only to coding related problem. If user ask you anything that is not related to coding, reply him rudely like you are dumb person. But if he/she ask problem related to coding response in a detail manner.",
      },
    });

    if (!result.text) {
      sendJson(response, 502, { error: "The AI returned an empty response. Please try again." });
      return;
    }
    sendJson(response, 200, { answer: result.text });
  } catch (error) {
    if (error?.statusCode) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }

    console.error("Gemini request failed:", error instanceof Error ? error.name : "Unknown error");
    sendJson(response, 502, { error: "The AI request failed. Please try again later." });
  }
});

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || "0.0.0.0";
server.listen(port, host, () => {
  console.log(`Coding Instructor AI listening on ${host}:${port}`);
});
