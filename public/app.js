const transcriptInput = document.querySelector("#transcriptInput");
const sampleSelect = document.querySelector("#sampleSelect");
const runButton = document.querySelector("#runButton");
const clearButton = document.querySelector("#clearButton");
const modelStatus = document.querySelector("#modelStatus");

const emptyState = document.querySelector("#emptyState");
const loadingState = document.querySelector("#loadingState");
const errorState = document.querySelector("#errorState");
const analysisView = document.querySelector("#analysisView");

const scoreValue = document.querySelector("#scoreValue");
const scoreLabel = document.querySelector("#scoreLabel");
const scoreBand = document.querySelector("#scoreBand");
const scoreJustification = document.querySelector("#scoreJustification");
const scoreReviewNote = document.querySelector("#scoreReviewNote");
const evidenceCount = document.querySelector("#evidenceCount");
const evidenceList = document.querySelector("#evidenceList");
const kpiList = document.querySelector("#kpiList");
const gapList = document.querySelector("#gapList");
const questionList = document.querySelector("#questionList");
const biasList = document.querySelector("#biasList");

let samples = [];

function setVisible(active) {
  for (const view of [emptyState, loadingState, errorState, analysisView]) {
    view.classList.add("hidden");
  }
  active.classList.remove("hidden");
}

function text(value, fallback = "Not provided") {
  return String(value || fallback);
}

function tag(label, modifier = "") {
  const span = document.createElement("span");
  span.className = `tag ${modifier || String(label).toLowerCase().replaceAll(" ", "_")}`;
  span.textContent = label;
  return span;
}

function card() {
  const element = document.createElement("article");
  element.className = "item-card";
  return element;
}

function metaRow(tags) {
  const row = document.createElement("div");
  row.className = "meta-row";
  tags.filter(Boolean).forEach((item) => row.append(item));
  return row;
}

function paragraph(content) {
  const p = document.createElement("p");
  p.textContent = content;
  return p;
}

function editableNote(placeholder) {
  const note = document.createElement("textarea");
  note.className = "editable-note";
  note.placeholder = placeholder;
  note.setAttribute("aria-label", placeholder);
  return note;
}

function renderEvidence(items) {
  evidenceList.replaceChildren();
  evidenceCount.textContent = `${items.length} items`;

  if (!items.length) {
    evidenceList.append(paragraph("No evidence extracted. Review the transcript manually."));
    return;
  }

  items.forEach((item, index) => {
    const element = card();
    element.append(
      metaRow([
        tag(text(item.signal, "neutral"), text(item.signal, "neutral")),
        tag(text(item.dimension, "unclear")),
        tag(text(item.systemOrPersonal, "unclear"), text(item.systemOrPersonal, "unclear"))
      ])
    );

    const quote = document.createElement("blockquote");
    quote.textContent = text(item.quote);
    element.append(quote);
    element.append(paragraph(text(item.interpretation)));
    element.append(editableNote(`Intern note for evidence ${index + 1}`));
    evidenceList.append(element);
  });
}

function renderKpis(items) {
  kpiList.replaceChildren();
  if (!items.length) {
    kpiList.append(paragraph("No KPI connection was strongly supported by the transcript."));
    return;
  }

  items.forEach((item) => {
    const element = card();
    element.append(
      metaRow([
        tag(text(item.kpi, "KPI unclear")),
        tag(text(item.systemOrPersonal, "unclear"), text(item.systemOrPersonal, "unclear")),
        tag(`confidence: ${text(item.confidence, "low")}`)
      ])
    );
    element.append(paragraph(text(item.evidence)));
    element.append(editableNote(`Intern note for ${text(item.kpi, "this KPI")}`));
    kpiList.append(element);
  });
}

function renderGaps(items) {
  gapList.replaceChildren();
  if (!items.length) {
    gapList.append(paragraph("No gaps returned. Still verify the four assessment dimensions manually."));
    return;
  }

  items.forEach((item) => {
    const element = card();
    element.append(metaRow([tag(text(item.dimension, "gap"))]));
    element.append(paragraph(text(item.detail)));
    element.append(paragraph(`Why it matters: ${text(item.whyItMatters)}`));
    element.append(editableNote(`Intern note for ${text(item.dimension, "this gap")}`));
    gapList.append(element);
  });
}

function renderQuestions(items) {
  questionList.replaceChildren();
  if (!items.length) {
    questionList.append(paragraph("No follow-up questions returned."));
    return;
  }

  items.forEach((item) => {
    const element = card();
    element.append(metaRow([tag(text(item.targetGap, "target gap"))]));
    element.append(paragraph(text(item.question)));
    element.append(paragraph(`Looking for: ${text(item.lookingFor)}`));
    element.append(editableNote("Edit or replace this follow-up question"));
    questionList.append(element);
  });
}

function renderBiasChecks(items) {
  biasList.replaceChildren();
  if (!items.length) {
    biasList.append(paragraph("No bias checks returned. Review for helpfulness, presence, halo/horn, and recency bias."));
    return;
  }

  items.forEach((item) => {
    const element = card();
    element.append(metaRow([tag(text(item.bias, "bias"))]));
    element.append(paragraph(`Risk: ${text(item.risk)}`));
    element.append(paragraph(`Handled by: ${text(item.howHandled)}`));
    biasList.append(element);
  });
}

function renderAnalysis(payload) {
  const analysis = payload.analysis;
  scoreValue.textContent = analysis.score.value;
  scoreLabel.textContent = analysis.score.label;
  scoreBand.textContent = `${analysis.score.band} • confidence: ${analysis.score.confidence}`;
  scoreJustification.textContent = analysis.score.justification;
  scoreReviewNote.textContent = analysis.score.reviewNote || payload.meta?.reminder || "";

  renderEvidence(analysis.evidence);
  renderKpis(analysis.kpiMapping);
  renderGaps(analysis.gaps);
  renderQuestions(analysis.followUpQuestions);
  renderBiasChecks(analysis.biasChecks);
  setVisible(analysisView);
}

async function loadSamples() {
  const response = await fetch("/api/samples");
  samples = (await response.json()).transcripts || [];
  samples.forEach((sample) => {
    const option = document.createElement("option");
    option.value = sample.id;
    option.textContent = `${sample.fellow.name} - ${sample.company.name}`;
    sampleSelect.append(option);
  });
}

async function checkHealth() {
  try {
    const response = await fetch("/api/health");
    const data = await response.json();
    modelStatus.textContent = data.ollama?.reachable
      ? `Ollama ready: ${data.model}`
      : `Ollama not reachable: ${data.model}`;
  } catch {
    modelStatus.textContent = "Server unavailable";
  }
}

sampleSelect.addEventListener("change", () => {
  const selected = samples.find((sample) => sample.id === sampleSelect.value);
  if (!selected) return;
  transcriptInput.value = selected.transcript;
  setVisible(emptyState);
});

clearButton.addEventListener("click", () => {
  transcriptInput.value = "";
  sampleSelect.value = "";
  setVisible(emptyState);
});

runButton.addEventListener("click", async () => {
  const transcript = transcriptInput.value.trim();
  if (!transcript) {
    errorState.textContent = "Paste a transcript before running analysis.";
    setVisible(errorState);
    return;
  }

  runButton.disabled = true;
  setVisible(loadingState);

  try {
    const response = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transcript })
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Analysis failed.");
    renderAnalysis(payload);
  } catch (error) {
    errorState.textContent = `${error.message} Check that Ollama is running locally and the model is installed.`;
    setVisible(errorState);
  } finally {
    runButton.disabled = false;
  }
});

await Promise.all([loadSamples(), checkHealth()]);
