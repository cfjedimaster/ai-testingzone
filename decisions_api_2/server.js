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
const MODEL = 'gemini-decision-2-eap';
// Decisions API supports inline PDFs up to 50 MB (~68 MB base64 + JSON envelope)
const MAX_BODY_BYTES = 70 * 1024 * 1024;

const STATIC_FILES = {
  '/': { file: 'index.html', contentType: 'text/html; charset=utf-8' },
  '/index.html': { file: 'index.html', contentType: 'text/html; charset=utf-8' },
  '/style.css': { file: 'style.css', contentType: 'text/css; charset=utf-8' },
  '/app.js': { file: 'app.js', contentType: 'application/javascript; charset=utf-8' }
};

const RESUME_QUESTIONS = {
  experience_level: {
    type: 'choice',
    instructions:
      "What is the candidate's overall career seniority level based on years of experience, job titles, and scope of responsibilities?",
    criteria: {
      entry_junior:
        'Entry-level or junior (0–2 years, internships, early-career individual contributor).',
      mid_level:
        'Mid-level (3–5 years, independent execution and feature or project ownership).',
      senior:
        'Senior (6–10 years, owns complex systems or projects, mentors peers).',
      staff_lead_exec:
        'Staff, Principal, Architect, or Director+ (10+ years or org-wide technical or strategic leadership).',
      unclear:
        'Insufficient work history or the document is not a resume.'
    }
  },
  primary_domain: {
    type: 'choice',
    instructions:
      "What is the candidate's primary professional skill domain based on their work history and listed skills?",
    criteria: {
      software_engineering:
        'Software, web, mobile, backend, full-stack, or DevOps/cloud engineering.',
      data_ai:
        'Data science, machine learning, AI engineering, or analytics.',
      product_design:
        'Product management, UX/UI design, or user research.',
      business_operations:
        'Sales, marketing, finance, HR, operations, or general management.',
      other:
        'Another specialty outside these categories, or the document is not a resume.'
    }
  },
  skill_depth: {
    type: 'score',
    instructions:
      "Rate the depth of the candidate's demonstrated technical or specialized skill set based on concrete projects, tools, and outcomes.",
    criteria: [
      'No relevant specialized skills or tools evidenced.',
      'Basic familiarity, coursework, or keyword-only listings.',
      'Solid applied skills used in standard day-to-day roles.',
      'Strong hands-on depth across multiple tools or systems with clear impact.',
      'Deep mastery shown through architecting complex systems, major initiatives, talks, open source, or publications.'
    ]
  },
  leadership_experience: {
    type: 'noul',
    instructions:
      'Does the candidate have demonstrated team leadership, mentoring, or people/project management experience?',
    criteria: {
      true_description:
        'Managed direct reports, led teams or cross-functional initiatives, or formally mentored peers.',
      false_description:
        'Strictly individual contributor roles with no clear team leadership, management, or mentoring scope.'
    }
  },
  quantified_impact: {
    type: 'noul',
    instructions:
      'Does the resume back up experience with concrete, measurable outcomes (such as metrics, percentages, revenue, scale, or performance gains)?',
    criteria: {
      true_description:
        'Accomplishments include specific numbers, metrics, percentages, or measurable business or technical results.',
      false_description:
        'Descriptions are purely task- or responsibility-based without concrete metrics or measurable outcomes.'
    }
  }
};

async function analyzeResumeWithDecisionsAPI(base64Pdf) {
  if (!GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY environment variable is not set. Add it to your .env file.');
  }

  const requestBody = {
    model: MODEL,
    input: [
      {
        type: 'document',
        data: base64Pdf,
        mime_type: 'application/pdf'
      }
    ],
    questions: RESUME_QUESTIONS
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
  const durationMs = Math.round(performance.now() - startTime);
  console.log(`Gemini Decisions API (${MODEL}) completed in ${durationMs} ms`);

  if (!response.ok) {
    const message = data?.error?.message || `Gemini API error (${response.status})`;
    throw new Error(message);
  }

  return {
    decision: data,
    meta: {
      model: MODEL,
      durationMs
    }
  };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        const err = new Error('PDF file exceeds the 50 MB Decisions API inline limit.');
        err.statusCode = 413;
        req.destroy(err);
        reject(err);
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(JSON.parse(raw));
      } catch {
        const err = new Error('Invalid JSON payload.');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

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

  if (req.method === 'POST' && url.pathname === '/analyze') {
    try {
      const { pdf } = await readJsonBody(req);
      if (!pdf || typeof pdf !== 'string') {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Missing base64 PDF data.' }));
        return;
      }

      const result = await analyzeResumeWithDecisionsAPI(pdf);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(result));
    } catch (err) {
      const status = err.statusCode || 500;
      res.writeHead(status, { 'Content-Type': 'application/json' });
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
