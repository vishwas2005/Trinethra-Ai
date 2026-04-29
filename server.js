import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const OLLAMA_URL = process.env.OLLAMA_URL || "http://localhost:11434";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "llama3.2";

const rubric = JSON.parse(await readFile(join(__dirname, "data", "rubric.json"), "utf8"));
const samples = JSON.parse(await readFile(join(__dirname, "data", "sample-transcripts.json"), "utf8"));

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8"
};

function sendJson(res, statusCode, body) {
  res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function readRequestBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

function buildReferenceSummary() {
  const levels = rubric.rubric.bands.flatMap((band) =>
    band.levels.map((level) => ({
      score: level.score,
      label: level.label,
      band: band.band,
      description: level.description,
      signals: level.signals
    }))
  );

  return {
    rubricLevels: levels,
    criticalBoundary: rubric.rubric.criticalBoundary,
    assessmentDimensions: rubric.assessmentDimensions,
    kpis: rubric.kpis,
    fellowModel: {
      executionLayer: "Visible task execution: meetings, tracking, follow-ups, coordination, data entry, vendor/client calls, reporting, physical presence.",
      systemsLayer: "Durable tools or processes: SOPs, trackers, dashboards, workflows, accountability structures, documentation that can survive after the Fellow leaves.",
      survivabilityTest: "Ask whether the work would keep running if the Fellow left tomorrow."
    },
    supervisorBiases: [
      "Helpfulness bias: praise for taking work off the supervisor's plate may only be task absorption.",
      "Presence bias: being on the floor is useful but can be overvalued versus quieter systems work.",
      "Halo or horn effect: one strong story may distort the whole rating.",
      "Recency bias: recent weeks may dominate the supervisor's memory."
    ]
  };
}

function buildPrompt(transcript) {
  return `You are drafting a supervisor-feedback analysis for a DeepThought psychology intern.

The intern is the final decision-maker. Your job is to produce a grounded draft, not a verdict.

Use this reference material:
${JSON.stringify(buildReferenceSummary(), null, 2)}

Required reasoning guardrails:
- Cite only evidence that appears in the transcript. Do not invent facts, dates, metrics, or names.
- Separate task execution from systems building. A Fellow personally doing work is not the same as creating a system that survives them.
- Apply the 6 vs 7 boundary strictly: 6 means highly reliable within assigned scope; 7 requires independent problem identification beyond what the supervisor assigned.
- Watch for helpfulness bias, presence bias, halo/horn effect, and recency bias.
- If a transcript does not cover an assessment dimension, mark it as a gap instead of guessing.
- Use "system" for work that could continue without the Fellow, "personal" for work that depends on the Fellow, and "unclear" when the transcript is ambiguous.

Return only valid JSON, with no markdown and no commentary outside JSON.
The JSON must match this shape:
{
  "score": {
    "value": 1,
    "label": "",
    "band": "",
    "justification": "",
    "confidence": "low|medium|high",
    "reviewNote": ""
  },
  "evidence": [
    {
      "quote": "",
      "signal": "positive|negative|neutral",
      "dimension": "execution|systems_building|kpi_impact|change_management|bias_or_risk",
      "interpretation": "",
      "systemOrPersonal": "system|personal|unclear"
    }
  ],
  "kpiMapping": [
    {
      "kpi": "Lead Generation|Lead Conversion|Upselling|Cross-selling|NPS|PAT|TAT|Quality",
      "evidence": "",
      "systemOrPersonal": "system|personal|unclear",
      "confidence": "low|medium|high"
    }
  ],
  "gaps": [
    {
      "dimension": "execution|systems_building|kpi_impact|change_management|problem_identification",
      "detail": "",
      "whyItMatters": ""
    }
  ],
  "followUpQuestions": [
    {
      "question": "",
      "targetGap": "",
      "lookingFor": ""
    }
  ],
  "biasChecks": [
    {
      "bias": "helpfulness|presence|halo_horn|recency",
      "risk": "",
      "howHandled": ""
    }
  ]
}

Scoring constraints:
- Choose one integer score from 1 to 10.
- Provide 4 to 8 evidence items.
- Provide 0 to 4 KPI mappings. If no KPI is supported, return an empty array.
- Provide 2 to 5 gaps.
- Provide 3 to 5 follow-up questions.
- Keep each quote exact and concise.

Transcript:
${transcript}`;
}

function extractJson(text) {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const first = trimmed.indexOf("{");
    const last = trimmed.lastIndexOf("}");
    if (first === -1 || last === -1 || last <= first) throw new Error("No JSON object found in model response.");
    return JSON.parse(trimmed.slice(first, last + 1));
  }
}

function normalizeAnalysis(raw) {
  const scoreValue = Number(raw?.score?.value);
  return {
    score: {
      value: Number.isFinite(scoreValue) ? Math.min(10, Math.max(1, Math.round(scoreValue))) : 1,
      label: String(raw?.score?.label || "Needs human review"),
      band: String(raw?.score?.band || "Unclear"),
      justification: String(raw?.score?.justification || "The model did not provide a justification."),
      confidence: ["low", "medium", "high"].includes(raw?.score?.confidence) ? raw.score.confidence : "low",
      reviewNote: String(raw?.score?.reviewNote || "Review evidence before finalizing.")
    },
    evidence: Array.isArray(raw?.evidence) ? raw.evidence : [],
    kpiMapping: Array.isArray(raw?.kpiMapping) ? raw.kpiMapping : [],
    gaps: Array.isArray(raw?.gaps) ? raw.gaps : [],
    followUpQuestions: Array.isArray(raw?.followUpQuestions) ? raw.followUpQuestions : [],
    biasChecks: Array.isArray(raw?.biasChecks) ? raw.biasChecks : []
  };
}

async function analyzeTranscript(transcript) {
  const prompt = buildPrompt(transcript);
  const response = await fetch(`${OLLAMA_URL}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: OLLAMA_MODEL,
      prompt,
      stream: false,
      format: "json",
      options: {
        temperature: 0.2,
        num_ctx: 8192
      }
    })
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Ollama returned ${response.status}: ${errorText}`);
  }

  const data = await response.json();
  const parsed = extractJson(data.response || "");
  return normalizeAnalysis(parsed);
}

async function getOllamaHealth() {
  try {
    const response = await fetch(`${OLLAMA_URL}/api/tags`, {
      signal: AbortSignal.timeout(1500)
    });
    if (!response.ok) return { reachable: false, models: [] };
    const data = await response.json();
    const models = Array.isArray(data.models) ? data.models.map((model) => model.name) : [];
    return { reachable: true, models };
  } catch {
    return { reachable: false, models: [] };
  }
}

async function handleStatic(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const requestedPath = url.pathname === "/" ? "/index.html" : url.pathname;
  const safePath = normalize(requestedPath).replace(/^(\.\.[/\\])+/, "");
  const filePath = join(__dirname, "public", safePath);

  try {
    const content = await readFile(filePath);
    res.writeHead(200, { "Content-Type": mimeTypes[extname(filePath)] || "application/octet-stream" });
    res.end(content);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
  }
}

const server = createServer(async (req, res) => {
  try {
    if (req.method === "GET" && req.url === "/api/samples") {
      sendJson(res, 200, samples);
      return;
    }

    if (req.method === "GET" && req.url === "/api/health") {
      const ollama = await getOllamaHealth();
      sendJson(res, 200, { ok: true, model: OLLAMA_MODEL, ollamaUrl: OLLAMA_URL, ollama });
      return;
    }

    if (req.method === "POST" && req.url === "/api/analyze") {
      const body = JSON.parse(await readRequestBody(req));
      const transcript = String(body.transcript || "").trim();
      if (transcript.length < 80) {
        sendJson(res, 400, { error: "Paste a supervisor transcript before running analysis." });
        return;
      }

      const analysis = await analyzeTranscript(transcript);
      sendJson(res, 200, {
        analysis,
        meta: {
          model: OLLAMA_MODEL,
          generatedAt: new Date().toISOString(),
          reminder: "AI-generated draft. Intern must review and edit before finalizing."
        }
      });
      return;
    }

    if (req.method === "GET") {
      await handleStatic(req, res);
      return;
    }

    sendJson(res, 405, { error: "Method not allowed" });
  } catch (error) {
    sendJson(res, 500, {
      error: error.message,
      hint: "Check that Ollama is running and the selected model is pulled locally."
    });
  }
});

server.listen(PORT, () => {
  console.log(`Trinethra analyzer running at http://localhost:${PORT}`);
  console.log(`Using Ollama model ${OLLAMA_MODEL} at ${OLLAMA_URL}`);
});
