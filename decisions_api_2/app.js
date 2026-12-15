const pdfInput = document.getElementById('pdfInput');
const uploadBtnLabel = document.getElementById('uploadBtnLabel');
const uploadBtnText = document.getElementById('uploadBtnText');
const fileBadge = document.getElementById('fileBadge');
const fileNameLabel = document.getElementById('fileNameLabel');
const fileSizeLabel = document.getElementById('fileSizeLabel');

const pdfPane = document.getElementById('pdfPane');
const pdfEmptyState = document.getElementById('pdfEmptyState');
const viewerHost = document.getElementById('viewerHost');
const pdfViewer = document.getElementById('pdfViewer');

const resultsEmpty = document.getElementById('resultsEmpty');
const statusSection = document.getElementById('statusSection');
const errorSection = document.getElementById('errorSection');
const errorText = document.getElementById('errorText');
const retryBtn = document.getElementById('retryBtn');
const resultsSection = document.getElementById('resultsSection');
const telemetryBar = document.getElementById('telemetryBar');
const decisionCards = document.getElementById('decisionCards');
const rawOutput = document.getElementById('rawOutput');
const copyJsonBtn = document.getElementById('copyJsonBtn');

const MAX_PDF_BYTES = 50 * 1024 * 1024;

const QUESTION_META = [
  {
    key: 'experience_level',
    title: 'Seniority Level',
    type: 'choice',
    labels: {
      entry_junior: 'Entry / Junior (0–2 yrs)',
      mid_level: 'Mid-Level (3–5 yrs)',
      senior: 'Senior (6–10 yrs)',
      staff_lead_exec: 'Staff / Lead / Exec (10+ yrs)',
      unclear: 'Unclear / Not a Resume'
    }
  },
  {
    key: 'primary_domain',
    title: 'Primary Skill Domain',
    type: 'choice',
    labels: {
      software_engineering: 'Software Engineering',
      data_ai: 'Data & AI',
      product_design: 'Product & Design',
      business_operations: 'Business & Operations',
      other: 'Other'
    }
  },
  {
    key: 'skill_depth',
    title: 'Demonstrated Skill Depth',
    type: 'score',
    maxScore: 4,
    levelLabels: ['None', 'Basic', 'Applied', 'Strong', 'Mastery']
  },
  {
    key: 'leadership_experience',
    title: 'Leadership & Management',
    type: 'noul'
  },
  {
    key: 'quantified_impact',
    title: 'Quantified Impact',
    type: 'noul'
  }
];

let currentObjectUrl = null;
let currentPdfBase64 = null;
let activeController = null;
let lastRawJson = '';

pdfInput.addEventListener('change', (event) => {
  const file = event.target.files?.[0];
  if (file) {
    handlePdfFile(file);
  }
  // Allow re-selecting the same file later
  pdfInput.value = '';
});

// Drag-and-drop support on the left PDF pane
['dragenter', 'dragover'].forEach((eventName) => {
  pdfPane.addEventListener(eventName, (event) => {
    event.preventDefault();
    pdfPane.classList.add('drag-over');
  });
});

['dragleave', 'drop'].forEach((eventName) => {
  pdfPane.addEventListener(eventName, (event) => {
    event.preventDefault();
    if (eventName === 'drop' || !pdfPane.contains(event.relatedTarget)) {
      pdfPane.classList.remove('drag-over');
    }
  });
});

pdfPane.addEventListener('drop', (event) => {
  const file = event.dataTransfer?.files?.[0];
  if (file) {
    handlePdfFile(file);
  }
});

retryBtn.addEventListener('click', () => {
  if (currentPdfBase64) {
    runDecisionsAnalysis(currentPdfBase64);
  }
});

copyJsonBtn.addEventListener('click', async (event) => {
  event.preventDefault();
  event.stopPropagation();
  if (!lastRawJson) return;
  try {
    await navigator.clipboard.writeText(lastRawJson);
    copyJsonBtn.textContent = 'Copied!';
    setTimeout(() => {
      copyJsonBtn.textContent = 'Copy JSON';
    }, 1500);
  } catch {
    copyJsonBtn.textContent = 'Copy failed';
    setTimeout(() => {
      copyJsonBtn.textContent = 'Copy JSON';
    }, 1500);
  }
});

async function handlePdfFile(file) {
  const isPdf =
    file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (!isPdf) {
    showError('Please select a valid PDF file (.pdf).', false);
    return;
  }

  if (file.size > MAX_PDF_BYTES) {
    showError('This PDF is larger than the 50 MB Decisions API inline limit.', false);
    return;
  }

  // Update file badge in top bar
  fileNameLabel.textContent = file.name;
  fileSizeLabel.textContent = formatBytes(file.size);
  fileBadge.title = `${file.name} (${formatBytes(file.size)})`;
  fileBadge.classList.remove('hidden');
  uploadBtnText.textContent = 'Change PDF';

  // Display PDF in EmbedPDF viewer on the left
  loadPdfInViewer(file);

  // Read PDF as base64 and send to Decisions API
  try {
    const base64Pdf = await readFileAsBase64(file);
    currentPdfBase64 = base64Pdf;
    await runDecisionsAnalysis(base64Pdf);
  } catch (err) {
    showError(err.message || 'Failed to read PDF file.', false);
  }
}

function loadPdfInViewer(file) {
  if (currentObjectUrl) {
    URL.revokeObjectURL(currentObjectUrl);
    currentObjectUrl = null;
  }

  pdfEmptyState.classList.add('hidden');
  viewerHost.classList.remove('hidden');

  currentObjectUrl = URL.createObjectURL(file);
  pdfViewer.src = currentObjectUrl;
}

async function runDecisionsAnalysis(base64Pdf) {
  if (activeController) {
    activeController.abort();
  }
  activeController = new AbortController();
  const { signal } = activeController;

  resultsEmpty.classList.add('hidden');
  errorSection.classList.add('hidden');
  resultsSection.classList.add('hidden');
  statusSection.classList.remove('hidden');
  uploadBtnLabel.classList.add('disabled');

  try {
    const response = await fetch('/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pdf: base64Pdf }),
      signal
    });

    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload.error || `Server responded with ${response.status}`);
    }

    renderResults(payload.decision, payload.meta);
  } catch (err) {
    if (err.name === 'AbortError') return;
    showError(err.message || 'An unexpected error occurred.', true);
  } finally {
    if (!signal.aborted) {
      statusSection.classList.add('hidden');
      uploadBtnLabel.classList.remove('disabled');
    }
  }
}

function showError(message, canRetry) {
  resultsEmpty.classList.add('hidden');
  resultsSection.classList.add('hidden');
  statusSection.classList.add('hidden');
  errorText.textContent = message;
  retryBtn.classList.toggle('hidden', !canRetry);
  errorSection.classList.remove('hidden');
}

function renderResults(decision, meta = {}) {
  const answers = decision?.answers || {};
  const usage = decision?.usage || {};

  // Telemetry chips
  const chips = [];
  if (meta.durationMs != null) {
    chips.push(`${meta.durationMs} ms`);
  }
  if (typeof usage.total_input_tokens === 'number') {
    chips.push(`${usage.total_input_tokens.toLocaleString()} input tokens`);
  }
  if (typeof usage.total_output_tokens === 'number') {
    chips.push(`${usage.total_output_tokens} output tokens`);
  }
  telemetryBar.innerHTML = chips
    .map((label) => `<span class="telemetry-chip">${escapeHtml(label)}</span>`)
    .join('');

  // Render cards
  decisionCards.innerHTML = '';
  for (const q of QUESTION_META) {
    const answer = answers[q.key];
    if (!answer) continue;

    let cardEl;
    if (q.type === 'choice') {
      cardEl = buildChoiceCard(q, answer);
    } else if (q.type === 'score') {
      cardEl = buildScoreCard(q, answer);
    } else {
      cardEl = buildNoulCard(q, answer);
    }
    decisionCards.appendChild(cardEl);
  }

  lastRawJson = JSON.stringify(decision, null, 2);
  rawOutput.textContent = lastRawJson;
  resultsSection.classList.remove('hidden');
}

function buildChoiceCard(question, answer) {
  const chosenKey = answer.choice || '';
  const chosenLabel = question.labels[chosenKey] || chosenKey || '—';
  const confidence = typeof answer.confidence === 'number' ? answer.confidence : 0;
  const probs = answer.probabilities || {};

  const entries = Object.entries(probs).sort((a, b) => b[1] - a[1]);

  const card = document.createElement('article');
  card.className = 'card';
  card.innerHTML = `
    <div class="card-header">
      <div class="card-title-group">
        <div class="card-title-row">
          <span class="card-title">${escapeHtml(question.title)}</span>
          <span class="type-pill type-choice">choice</span>
        </div>
        <span class="card-confidence">Confidence ${formatPct(confidence)} (${confidence.toFixed(2)})</span>
      </div>
      <span class="answer-badge choice">${escapeHtml(chosenLabel)}</span>
    </div>
    <div class="dist-list">
      ${entries
        .map(([key, prob]) => {
          const isWinner = key === chosenKey;
          const pct = Math.round(prob * 100);
          const label = question.labels[key] || key;
          return `
            <div class="dist-row ${isWinner ? 'is-winner' : ''}">
              <span class="dist-label">${escapeHtml(label)}</span>
              <span class="dist-pct">${pct}%</span>
              <div class="dist-track">
                <div class="dist-fill" style="width: ${Math.max(pct, prob > 0 ? 1 : 0)}%"></div>
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
  return card;
}

function buildScoreCard(question, answer) {
  const score = typeof answer.score === 'number' ? answer.score : 0;
  const confidence = typeof answer.confidence === 'number' ? answer.confidence : 0;
  const probs = answer.probabilities || {};
  const legend = answer.legend || {};
  const maxScore = question.maxScore || 4;
  const fillPct = Math.min(100, Math.max(0, (score / maxScore) * 100));

  // Find most likely discrete level
  let topLevel = '0';
  let topProb = -1;
  for (const [idx, prob] of Object.entries(probs)) {
    if (prob > topProb) {
      topProb = prob;
      topLevel = idx;
    }
  }
  const topLabel = question.levelLabels?.[Number(topLevel)] || `Level ${topLevel}`;

  const levelKeys = Object.keys(legend).sort((a, b) => Number(a) - Number(b));

  const card = document.createElement('article');
  card.className = 'card';
  card.innerHTML = `
    <div class="card-header">
      <div class="card-title-group">
        <div class="card-title-row">
          <span class="card-title">${escapeHtml(question.title)}</span>
          <span class="type-pill type-score">score</span>
        </div>
        <span class="card-confidence">Top level: ${escapeHtml(topLabel)} · Confidence ${formatPct(confidence)} (${confidence.toFixed(2)})</span>
      </div>
      <span class="answer-badge score">${score.toFixed(2)} / ${maxScore}</span>
    </div>
    <div class="score-scale-wrap">
      <div class="score-track">
        <div class="score-fill" style="width: ${fillPct.toFixed(1)}%"></div>
      </div>
      <div class="score-ticks">
        ${(question.levelLabels || ['0', '1', '2', '3', '4'])
          .map((lbl, i) => `<span>${i} · ${escapeHtml(lbl)}</span>`)
          .join('')}
      </div>
    </div>
    <div class="rubric-list">
      ${levelKeys
        .map((idx) => {
          const prob = typeof probs[idx] === 'number' ? probs[idx] : 0;
          const isTop = idx === topLevel;
          return `
            <div class="rubric-row ${isTop ? 'is-top' : ''}">
              <span class="rubric-idx">${escapeHtml(idx)}</span>
              <span class="rubric-desc">${escapeHtml(legend[idx])}</span>
              <span class="rubric-prob">${Math.round(prob * 100)}%</span>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
  return card;
}

function buildNoulCard(question, answer) {
  const prob =
    typeof answer.noul === 'number'
      ? answer.noul
      : typeof answer.probability === 'number'
        ? answer.probability
        : 0;
  const confidence = typeof answer.confidence === 'number' ? answer.confidence : 0;
  const isYes = prob >= 0.5;
  const pct = Math.round(prob * 100);

  const card = document.createElement('article');
  card.className = 'card';
  card.innerHTML = `
    <div class="card-header">
      <div class="card-title-group">
        <div class="card-title-row">
          <span class="card-title">${escapeHtml(question.title)}</span>
          <span class="type-pill type-noul">noul</span>
        </div>
        <span class="card-confidence">Confidence ${formatPct(confidence)} (${confidence.toFixed(2)})</span>
      </div>
      <span class="answer-badge ${isYes ? 'yes' : 'no'}">${isYes ? 'Yes' : 'No'}</span>
    </div>
    <div class="meter-row">
      <span>Probability P(yes)</span>
      <strong>${pct}% (${prob.toFixed(2)})</strong>
    </div>
    <div class="meter">
      <div class="meter-fill ${isYes ? 'yes' : 'no'}" style="width: ${pct}%"></div>
    </div>
  `;
  return card;
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Could not encode PDF file as base64.'));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(new Error('Failed to read selected PDF file.'));
    reader.readAsDataURL(file);
  });
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatPct(val) {
  return `${Math.round(val * 100)}%`;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
