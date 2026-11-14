import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Load .env if present (supported natively in Node 21.7+)
try {
  process.loadEnvFile?.();
} catch {
  // Ignore if no .env file exists
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

const STATIC_FILES = {
  '/': { file: 'index.html', contentType: 'text/html; charset=utf-8' },
  '/index.html': { file: 'index.html', contentType: 'text/html; charset=utf-8' },
  '/style.css': { file: 'style.css', contentType: 'text/css; charset=utf-8' },
  '/app.js': { file: 'app.js', contentType: 'application/javascript; charset=utf-8' }
};

async function analyzeImageWithDecisionsAPI(base64Image, mimeType) {
  if (!GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY environment variable is not set.');
  }

  const requestBody = {
    model: 'gemini-decision-1',
    input: [
      {
        type: 'image',
        data: base64Image,
        mime_type: mimeType || 'image/jpeg'
      }
    ],
    questions: {
      is_cat: {
        type: 'noul',
        instructions: 'Is there a cat in this image?'
      },
      is_asleep: {
        type: 'noul',
        instructions: 'Is the cat asleep?'
      },
      on_keyboard: {
        type: 'noul',
        instructions: 'Is the cat on a keyboard?'
      }
    }
  };

  const startTime = performance.now();
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/decisions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': GEMINI_API_KEY
    },
    body: JSON.stringify(requestBody)
  });

  const data = await response.json();
  const durationMs = (performance.now() - startTime).toFixed(2);
  console.log(`Gemini Decisions API call completed in ${durationMs} ms`);
  if (!response.ok) {
    const message = data?.error?.message || `Gemini API error (${response.status})`;
    throw new Error(message);
  }

  return data;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON payload.'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  // Serve our 3 static frontend files (index.html, style.css, app.js)
  if (req.method === 'GET' && STATIC_FILES[url.pathname]) {
    const { file, contentType } = STATIC_FILES[url.pathname];
    try {
      const content = await fs.readFile(path.join(__dirname, file));
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('File not found');
    }
    return;
  }

  // Handle POST /analyze
  if (req.method === 'POST' && url.pathname === '/analyze') {
    try {
      const { image, mimeType } = await readJsonBody(req);
      if (!image) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Missing base64 image data.' }));
        return;
      }

      const result = await analyzeImageWithDecisionsAPI(image, mimeType);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(result));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
