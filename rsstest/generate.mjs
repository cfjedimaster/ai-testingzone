import { GoogleGenAI } from "@google/genai";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const MODEL = "gemini-3.8-flash";
const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const DEFAULT_REQUIRED_FIELDS = ["title", "link", "date"];
const FIELD_SCHEMA = {
  type: "object",
  properties: {
    sel: { type: "string", description: "Optional CSS selector relative to the item." },
    attr: { type: "string", description: "Optional HTML attribute to read." },
    match: { type: "string", description: "Optional JavaScript regular expression." },
    format: { type: "string", description: "Output template for regex capture groups." },
    base: { type: "string", description: "Optional URL prefix for root-relative values." },
  },
  additionalProperties: false,
};

export function buildSpecSchema(requiredFields = DEFAULT_REQUIRED_FIELDS) {
  if (
    !Array.isArray(requiredFields) ||
    requiredFields.length === 0 ||
    requiredFields.some((field) => typeof field !== "string" || field.length === 0) ||
    new Set(requiredFields).size !== requiredFields.length
  ) {
    throw new TypeError("requiredFields must be a non-empty array of unique field names");
  }

  return {
    type: "object",
    properties: {
      error: { type: "string" },
      item: { type: "string" },
      dedupe: { type: "string" },
      minItems: { type: "integer", minimum: 1 },
      fields: {
        type: "object",
        properties: Object.fromEntries(requiredFields.map((field) => [field, FIELD_SCHEMA])),
        required: requiredFields,
        additionalProperties: false,
      },
    },
    anyOf: [
      { required: ["error"] },
      { required: ["item", "dedupe", "minItems", "fields"] },
    ],
    additionalProperties: false,
  };
}

function renderPrompt(template, { requiredFields, url, html }) {
  return template
    .replace("{{REQUIRED_FIELDS, e.g. title, link, date}}", requiredFields.join(", "))
    .replace("{{URL}}", url)
    .replace("{{HTML}}", html);
}

export async function generateSpec(url, requiredFields = DEFAULT_REQUIRED_FIELDS) {
  if (typeof url !== "string" || !url) {
    throw new TypeError("url must be a non-empty URL string");
  }
  const parsedUrl = new URL(url);
  if (!["http:", "https:"].includes(parsedUrl.protocol)) {
    throw new TypeError("url must use HTTP or HTTPS");
  }
  const responseJsonSchema = buildSpecSchema(requiredFields);

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is missing from the process environment");
  }
  const ai = new GoogleGenAI({ apiKey });

  const pageResponse = await fetch(parsedUrl, {
    headers: { "User-Agent": BROWSER_USER_AGENT },
  });
  if (!pageResponse.ok) {
    throw new Error(
      `Failed to fetch ${parsedUrl.href}: ${pageResponse.status} ${pageResponse.statusText}`,
    );
  }
  const html = await pageResponse.text();
  const template = await readFile(new URL("./plan.md", import.meta.url), "utf8");
  const prompt = renderPrompt(template, { requiredFields, url: parsedUrl.href, html });

  const result = await ai.models.generateContent({
    model: MODEL,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseJsonSchema,
    },
  });
  const text = result.text;
  if (!text) {
    throw new Error("Gemini API returned no generated JSON content");
  }
  return JSON.parse(text);
}

// CLI entry point
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [url] = process.argv.slice(2);
  if (!url) {
    console.error("Please provide a URL. Usage: node generate.mjs <url>");
    process.exitCode = 1;
  } else {
    const spec = await generateSpec(url);
    console.log(JSON.stringify(spec, null, 2));
  }
}