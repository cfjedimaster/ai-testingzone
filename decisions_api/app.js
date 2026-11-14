const imageInput = document.getElementById('imageInput');
const uploadBtnLabel = document.getElementById('uploadBtnLabel');
const previewSection = document.getElementById('previewSection');
const imagePreview = document.getElementById('imagePreview');
const statusSection = document.getElementById('statusSection');
const errorSection = document.getElementById('errorSection');
const errorText = document.getElementById('errorText');
const resultsSection = document.getElementById('resultsSection');
const rawOutput = document.getElementById('rawOutput');

const QUESTIONS = ['is_cat', 'is_asleep', 'on_keyboard'];

imageInput.addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;

  // Read file as a Data URL for preview and base64 extraction
  const dataUrl = await readFileAsDataURL(file);
  imagePreview.src = dataUrl;
  previewSection.classList.remove('hidden');

  // Extract raw base64 bytes and MIME type
  const [header, base64Data] = dataUrl.split(',');
  const mimeMatch = header.match(/data:(.*?);base64/);
  const mimeType = mimeMatch ? mimeMatch[1] : (file.type || 'image/jpeg');

  // Update UI for loading state
  errorSection.classList.add('hidden');
  resultsSection.classList.add('hidden');
  statusSection.classList.remove('hidden');
  uploadBtnLabel.classList.add('disabled');

  try {
    const response = await fetch('/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        image: base64Data,
        mimeType
      })
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || `Server responded with ${response.status}`);
    }

    renderResults(data);
  } catch (err) {
    errorText.textContent = err.message || 'An unexpected error occurred.';
    errorSection.classList.remove('hidden');
  } finally {
    statusSection.classList.add('hidden');
    uploadBtnLabel.classList.remove('disabled');
  }
});

function renderResults(data) {
  const answers = data.answers || {};

  for (const key of QUESTIONS) {
    const answer = answers[key] || {};
    // Support noul or probability fields from Decisions API
    const prob = typeof answer.noul === 'number'
      ? answer.noul
      : (typeof answer.probability === 'number' ? answer.probability : 0);
    const confidence = typeof answer.confidence === 'number' ? answer.confidence : 0;
    const isYes = prob >= 0.5;
    const pct = Math.round(prob * 100);
    const confPct = Math.round(confidence * 100);

    const badgeEl = document.getElementById(`badge-${key}`);
    const probEl = document.getElementById(`prob-${key}`);
    const barEl = document.getElementById(`bar-${key}`);
    const confEl = document.getElementById(`conf-${key}`);

    badgeEl.textContent = isYes ? 'Yes' : 'No';
    badgeEl.className = `badge ${isYes ? 'yes' : 'no'}`;

    probEl.textContent = `${pct}% (${prob.toFixed(2)})`;
    barEl.style.width = `${pct}%`;
    barEl.className = `meter-fill ${isYes ? 'yes' : 'no'}`;

    confEl.textContent = `${confPct}% (${confidence.toFixed(2)})`;
  }

  rawOutput.textContent = JSON.stringify(data, null, 2);
  resultsSection.classList.remove('hidden');
}

function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.readAsDataURL(file);
  });
}
