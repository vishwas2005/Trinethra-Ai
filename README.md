# Trinethra Supervisor Feedback Analyzer

Trinethra is DeepThought's supervisory layer for reviewing Fellow performance across client engagements. This app helps psychology interns turn a supervisor-call transcript into a structured draft analysis using a local Ollama model. The AI suggests evidence, scoring, KPI links, gaps, and follow-up questions; the intern still reviews and edits the draft before finalizing.

## Setup

Prerequisites:
- Node.js 18 or newer
- Ollama installed from https://ollama.com

Install and run:

```bash
ollama pull llama3.2
ollama run llama3.2 "Hello"
node server.js
```

Open the app at:

```text
http://localhost:3000
```

Optional configuration:

```bash
OLLAMA_MODEL=phi3 PORT=4000 node server.js
OLLAMA_URL=http://localhost:11434 node server.js
```

There are no npm dependencies. The backend uses Node's built-in HTTP server and `fetch`.

## Architecture

The browser UI in `public/` sends the transcript to `POST /api/analyze`. The Node backend in `server.js` builds a prompt using `data/rubric.json`, the assessment dimensions, KPI definitions, and Fellow-model guardrails, then calls Ollama at `http://localhost:11434/api/generate`. The server parses the model response into JSON, normalizes missing fields, and returns a draft analysis for the intern to review.

```text
Browser UI -> Node API -> Ollama local model -> Node JSON parser -> Reviewable analysis UI
```

## Model Choice

I used `llama3.2` as the default because it is small enough for most laptops, follows structured-output prompts reasonably well, and is listed in the assignment's recommended options. The model can be changed with `OLLAMA_MODEL` if a reviewer already has `mistral`, `phi3`, or `gemma` pulled locally.

## Design Challenges Tackled

**Structured output reliability:** The prompt asks Ollama for JSON only and uses Ollama's `format: "json"` option. The backend still includes a fallback extractor for cases where the model wraps JSON in extra text, then normalizes missing fields so the UI can show a reviewable draft instead of failing silently.

**Evidence linking:** Every evidence item must include an exact quote, behavioral interpretation, assessment dimension, and whether the work is a durable system or personally dependent on the Fellow. This makes the score auditable instead of appearing as an unexplained number.

**Showing uncertainty:** The UI labels the result as a suggested draft, displays confidence, shows bias checks, and gives interns editable notes under evidence, KPI links, gaps, and questions. The design intentionally makes human review part of the workflow.

**Gap detection:** The prompt explicitly checks the four assessment dimensions: execution, systems building, KPI impact, and change management. Missing dimensions are returned as gaps with follow-up questions.

## Hallucination Guardrails

- The prompt forbids invented facts, dates, metrics, or names.
- The model must cite transcript quotes for behavioral evidence.
- The prompt separates task execution from systems building using the survivability test.
- The 6 vs 7 rubric boundary is repeated in the prompt because it is the highest-risk scoring error.
- Bias checks cover helpfulness bias, presence bias, halo/horn effect, and recency bias.
- The UI keeps the output editable and visibly marked as a draft.

## Project Structure

```text
.
├── data/
│   ├── context.md
│   ├── rubric.json
│   └── sample-transcripts.json
├── public/
│   ├── app.js
│   ├── index.html
│   └── styles.css
├── package.json
└── server.js
```

## Testing With Samples

The sample transcript picker loads the three provided test cases:

- Karthik: should land around 6-7 because the supervisor is positive but most evidence is execution, with one systems-building signal.
- Meena: should land around 7-8 because the supervisor is critical but the transcript shows real systems work and KPI impact.
- Anil: should land around 5-6 because praise is driven by helpfulness and task absorption rather than durable systems.

## What I Would Improve With More Time

- Add a side-by-side transcript highlighter so clicking an evidence quote jumps to the source line.
- Add a retry path that asks the model to repair malformed JSON using the parse error.
- Add a final export view for the intern's edited assessment.
- Store reviewed decisions locally so interns can compare AI suggestions against final human judgments over time.

## Submission Notes

Remember to submit:

- GitHub repo link on Internshala.
- App demo video showing Ollama start, app start, one sample transcript, and the analysis output.
- Code walkthrough video explaining structure, prompt design, hardest technical issue, and improvements.
- Hand-drawn sketch with your thought process, hallucination controls, negative prompting, where you disagreed with AI, and how you aligned with the assignment guidelines.
