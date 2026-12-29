---
title: SA Embroidery Parts Assistant
sdk: docker
app_port: 7860
---

# SA Embroidery — Multimodal AI Parts Assistant

**Computer Vision · Retrieval-Augmented Generation · Conversational AI**

[![Open live demo](https://img.shields.io/badge/Open_live_demo-C8102E?style=for-the-badge&logo=railway&logoColor=white)](https://sa-embroidery-chatbot-production-949e47bb.up.railway.app/)
![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)

An embroidery machine operator can start with a photo, a stamped number or a fault description. The assistant searches the shop's parts records, answers technical questions in English or Roman Urdu and prepares a WhatsApp enquiry for the sales team.

**Try it in two messages.** Enter `300-5M-15`, then send *Is belt ke 5 pieces chahiye Lahore delivery ke sath.* The assistant keeps the belt selected, sets the quantity to five and includes Lahore, Pakistan in the draft. You can review the result without sending a message.

## Project at a glance

| Project detail | Implementation |
| --- | --- |
| Catalogue records | 545 spare parts |
| Technical knowledge notes | 111 |
| Machine and equipment records | 23 |
| Automated regression tests | 76 passing |
| Conversational languages | English and Roman Urdu |
| Retrieval method | BM25-style lexical retrieval |
| Deployment | Railway |
| Backend | FastAPI |

![SA Embroidery landing page with a photo upload, part search and illustrated parts library](docs/images/landing.png)

## Contents

[Project at a glance](#project-at-a-glance) · [Business problem](#business-problem) · [Features](#features) · [Demo walkthrough](#demo-walkthrough) · [Architecture](#architecture) · [AI and retrieval](#ai-and-retrieval) · [Technology stack](#technology-stack) · [Repository map](#repository-map) · [Local setup](#local-setup) · [Testing and evaluation](#testing-and-evaluation) · [Reliability and safety](#reliability-and-safety) · [Deployment](#deployment) · [Limitations and next steps](#limitations-and-next-steps) · [Author](#author)

## Business problem

Customers often have a worn component in hand and no name for it. A photo can narrow the search, but two parts that look alike may fit different machines. Even a product name can be ambiguous. The catalogue contains two **Gates PowerGrip HTD Timing Belt** records with different numbers, `300-5M-15` and `375-5M-15`.

The assistant separates three decisions. A vision-language model uses the photos and accompanying text to suggest what the component might be. Python checks which catalogue records match the evidence. A person confirms fit, price, stock and delivery before the customer orders.

## Features

| Customer need | What the assistant does |
| --- | --- |
| Identify a part | Accepts up to three views of one component, reports visible markings and suggests possible matches. |
| Search by number or name | Prioritizes catalogue codes, handles common spacing variations and asks for clarification when multiple records match. |
| Troubleshoot a fault | Retrieves technical notes, parts and machine records. Shows reference titles when the model identifies a retrieved note it used. |
| Continue in English or Roman Urdu | Resolves follow-ups such as *iska price* and *same product but 30 pieces* using the current selection and structured order details. |
| Prepare an enquiry | Fills an editable form, carries the city into the WhatsApp draft and flags uncertain identification. The customer decides whether to send it. |

## Demo walkthrough

![Chat workspace with parts categories, photo upload and quick actions](docs/images/chat.png)

### Look up a part

Enter `QK230451`. The record identifies a **Barudan Needle Bar Assembly** and includes a parts-list reference. A matching number establishes what is in the catalogue. The customer still needs to check the machine model.

![QK230451 result with part function, listed machine and source reference](docs/images/lookup.png)

### Continue the conversation

Run the following sequence in one chat. The table describes the resulting state so you can check the behaviour even if the wording changes.

| Customer message | Expected behaviour |
| --- | --- |
| `300-5M-15` | Select the Gates PowerGrip HTD Timing Belt with this code. Its number lacks the confirmation flag. |
| `Is belt ke 5 pieces chahiye Lahore delivery ke sath.` | Keep the belt, extract 5 pieces and resolve Lahore to Pakistan. |
| `Can you quote 12 units of HT240094 for Dubai, UAE?` | Switch to the Barudan Check Spring. Replace the previous quantity and destination with 12 units and Dubai, UAE. |
| `Actually make it 25 instead of 12.` | Update the quantity to 25. Keep the spring and Dubai destination. |
| `ZZX999999` | Clear the selection and report that the number cannot be confirmed. |

![Editable WhatsApp quotation form populated from the Roman Urdu belt request](docs/images/quote.png)

The screenshots show a local browser session. The lookup screenshot uses the bundled [needle bar image](frontend/img/example-part.webp) in place of the remote catalogue image. The recorded interactions use the local API.

## Architecture

One FastAPI service serves the website and the chat API. The browser holds conversation state in memory and sends it with each turn. The server resolves product IDs against its own records.

```mermaid
flowchart TB
    User["Customer"] --> UI["Browser · HTML, CSS and JavaScript"]
    UI -->|"POST /chat · message, context, photos"| API["FastAPI · validation and request limits"]
    API --> Turn["Conversation state and intent routing"]
    Turn --> Lookup["Number, name and quote rules"]
    Turn --> Search["BM25 retrieval"]
    Turn --> Vision["Photo identification"]
    Records[("Parts, notes and machine JSON")] --> Search
    Records --> Lookup
    Records -->|"Compact parts list"| Vision
    Search --> Text["Groq text · Gemini fallback"]
    Vision --> Models["Gemini vision · Groq fallback"]
    Text --> Check["Response checks and catalogue validation"]
    Models --> Check
    Lookup --> Reply["Answer, cards and updated context"]
    Check --> Reply
    Feed["Shop products API"] --> Cache["Normalized catalogue and local cache"]
    Snapshot[("Bundled product snapshot")] --> Cache
    Cache -->|"Product pages and images"| Reply
    Reply --> UI
    UI -->|"Customer opens draft"| WA["WhatsApp"]
    WA -->|"Customer sends"| Team["Sales team"]
```

### Data sources

<details>
<summary>Record counts, catalogue refresh and caching</summary>

Counts describe the bundled files. Shop listings and technical parts overlap, so their counts cannot be added to obtain a unique inventory total.

| File | Bundled records | Responsibility |
| --- | ---: | --- |
| [parts.json](data/parts.json) | 545 | Part identities, numbers, categories, fit information and available source references |
| [notes.json](data/notes.json) | 111 | Technical guidance with source, general, website or shop labels |
| [machines.json](data/machines.json) | 23 | Machine and equipment descriptions used for questions |
| [knowledge_base.json](data/knowledge_base.json) | 216 | Shop product snapshot with descriptions, links and image URLs |
| [featured_products.json](data/featured_products.json) | 10 IDs | Manually selected products in display order |

On startup the service tries the local cache and then the bundled snapshot. On long-running servers a background task refreshes the shop feed every 600 seconds by default. It filters inactive and archived listings, removes dedicated price and stock fields, and writes the normalized catalogue to `.cache/knowledge_base.json`. A failed refresh leaves the last loaded catalogue available. Technical records are maintained separately and indexed at startup.

</details>

## AI and retrieval

```mermaid
flowchart TD
    Input["New message and current selection"] --> Route{"What evidence is available?"}
    Route -->|"Number or product name"| Match["Exact and normalized lookup, then keywords"]
    Match --> Multiple{"Multiple candidates?"}
    Multiple -->|"Yes"| Clarify["Ask for a number or machine model"]
    Multiple -->|"No"| Record["Show record or report an unknown number"]
    Route -->|"Order or correction"| Extract["Extract quantity, units, machine and destination"]
    Extract --> Draft["Prepare editable quote"]
    Route -->|"Technical question"| Rank["Rank notes, parts and equipment"]
    Rank --> Prompt["Add evidence, instructions and recent context"]
    Prompt --> Generate["Generate an answer"]
    Generate --> Guard["Check claims and filter reference IDs"]
    Route -->|"Photo"| Read["Read shape and visible markings"]
    Read --> Validate["Resolve suggested IDs and check for conflicts"]
    Validate --> Possible["Possible matches or request a clearer photo"]
```

### Technical questions

For troubleshooting, the assistant uses **BM25-style lexical RAG**. It ranks local records, supplies relevant passages to the language model and checks the generated answer against catalogue rules. The interface shows reference titles only for notes the model cites from the retrieved set.

<details>
<summary>Query construction, ranking, prompt limits and a reproducible retrieval example</summary>

1. **Build the query.** Combine the message, brand and model. Short or referential questions can include up to 240 characters from the previous result or user question.
2. **Rank the evidence.** [The retrieval module](backend/retrieval.py) builds three in-memory BM25-style indexes. It removes common words, maps aliases such as `dhaga → thread` and `toot → break`, weights rare terms and boosts title matches. Results below 22% of the best score in each index drop out.
3. **Construct the prompt.** Include up to six notes, ten ranked parts plus exact hits, and three machine records. The instructions limit model-specific settings to the relevant machine. The widget sends at most four recent history entries.
4. **Generate and check.** Text-only questions use Groq when configured, with Gemini as a fallback. Questions with images use Gemini. The backend filters model-reported note IDs against the retrieved notes, removes repeated sentences and checks for unsupported commercial claims and unfamiliar codes.

**Retrieval example.** In the bundled data, `Thread keeps breaking.` and `Mera dhaga baar baar toot raha hai` both rank *Thread keeps breaking: what to check, in order* first. This result can be reproduced without a model key.

```bash
python -c "from backend.part_finder import NOTE_INDEX; print(NOTE_INDEX.search('Thread keeps breaking.', 1)[0]['title'])"
```

The 22% cutoff measures relevance relative to the top result. It does not estimate the probability that an answer is correct.

</details>

### Photo identification

For multimodal identification, Gemini receives the photos, optional machine details and a compact **text** representation of the parts list. It returns structured observations, readable markings and up to three suggested catalogue IDs. Python checks those IDs, prioritizes typed or visible numbers and warns when the number conflicts with the visual category. A photo alone yields a **possible match**.

<details>
<summary>Image preparation and vision provider fallback</summary>

The widget decodes the image locally, resizes it and encodes a JPEG for the request. Bundled decoders extend browser support for formats including JPEG XL, HEIC and TIFF.

For selected transient errors, the service retries or switches Gemini models. If eligible failures persist, the optional Groq vision path describes visible evidence independently. Python can then shortlist records by part name. The comparison uses visual observations and catalogue text. The application does not maintain a reference-image index.

</details>

### Conversation and quotation

[Conversation handling](backend/conversation.py) keeps the selected ID, previous candidates, intent and photo context. Deterministic entity extraction uses patterns and location lists to identify the machine, quantity, units, city and country. Explicit corrections override earlier values. A new product clears stale order details. **New conversation** clears the browser state.

The widget automatically prepares a WhatsApp quotation request from the editable fields using a URL-encoded `wa.me` link. The city travels with the destination, so the form needs no extra visible field. A quote event counts an interaction. It cannot establish that a customer sent the draft or bought anything.

## Technology stack

| Technology | Purpose | Implementation |
| --- | --- | --- |
| Python, FastAPI, Pydantic | HTTP API and input validation | [Routes and request models](backend/main.py) |
| HTML, CSS, JavaScript | Landing page, chat, image preparation and forms | [Widget](frontend/widget.js) and [styles](frontend/studio.css) |
| Python standard library and JSON | Tokenization, lexical ranking and code matching | [Search](backend/retrieval.py) and [part matching](backend/part_finder.py) |
| Groq SDK, Requests, Gemini API | Text generation, image interpretation and fallback calls | [Provider integration](backend/part_finder.py) |
| Uvicorn, Docker, Railway | ASGI server, container packaging and hosting | [Dockerfile](Dockerfile) |
| unittest, FastAPI TestClient, HTTPX | Local API regression tests and simulated provider responses | [Tests](tests/) |

## Repository map

<details>
<summary>Directories, entry points and file responsibilities</summary>

```text
backend/
  main.py                 HTTP routes, catalogue refresh and dispatch
  conversation.py         Selection, intent and quotation extraction
  part_finder.py          Matching, model calls and response checks
  retrieval.py            In-memory indexes and language aliases
  prompts.py              Off-topic patterns and refusal text
frontend/
  index.html              Landing page
  studio.css              Site styling
  widget.js               Chat interface, state and WhatsApp draft
  decoders/               Browser image decoders
  img/                    Local artwork and product examples
data/                     Catalogue snapshot and technical records
tests/                    API, retrieval and conversation regressions
docs/images/              README screenshots
api/index.py              Vercel adapter
Dockerfile                Container entry point
docker-compose.yml        Local container configuration
requirements.txt          Python runtime dependencies
.env.example              Configuration template
```

</details>

## Local setup

Use Python 3.10 or newer. The Docker image and the test run documented here use Python 3.11. Run these commands from the repository root in a POSIX shell.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Open [the local assistant](http://127.0.0.1:8000) and try `QK230451`. Catalogue browsing, direct number matching and the example quotations work without AI credentials. The [health endpoint](http://127.0.0.1:8000/health) reports catalogue and configuration status.

### Optional AI configuration

Copy [the template](.env.example) only if you do not already have a local `.env`. Fill in the credentials for the providers you intend to use, clear unused placeholders and restart the server.

```bash
test -f .env || cp .env.example .env
```

<details>
<summary>Environment variables, model defaults and usage limits</summary>

| Variable | Purpose or code default |
| --- | --- |
| `GROQ_API_KEY`, `GEMINI_API_KEY` | Server-side credentials for the corresponding providers |
| `GROQ_MODEL` | Text generation, default `openai/gpt-oss-120b` |
| `GEMINI_MODEL`, `GEMINI_BACKUP_MODEL` | Default `gemini-3.8-flash` and `gemini-3.5-flash-lite` |
| `GROQ_VISION_MODEL` | Default `qwen/qwen3.8-27b`. Set an empty value to disable this fallback. |
| `PRODUCTS_API`, `REFRESH_SECONDS` | Product feed and refresh interval |
| `ALLOWED_ORIGINS` | Additional permitted origins for embedded clients |
| `RATE_LIMIT_PER_MINUTE`, `RATE_LIMIT_BURST` | Per-IP request limits |
| `VISITOR_DAILY_LIMIT`, `SITE_DAILY_LIMIT` | Daily AI turn limits within each process |

Model identifiers are repository defaults. Provider availability, account access and production overrides may differ. Keep credentials in the ignored local file or the host's secret settings.

</details>

**Docker alternative.** With Docker Compose installed and a local `.env` present, run `docker compose up --build`. Compose maps port 8000 to the container.

## Testing and evaluation

With the virtual environment active, install the test client dependency and run discovery from the project root.

```bash
python -m pip install httpx
python -m unittest discover -s tests -v
```

**Local result on Python 3.11.18 · 76 passed, 0 failed** against application revision `4e7c6c3`.

| Evaluation | Evidence | Scope |
| --- | --- | --- |
| [Chatbot suite](tests/test_chatbot.py) | 23 passed | Catalogue integrity, retrieval, citations, origin and quota checks, simulated vision outputs, provider failures and retries |
| [Conversation suite](tests/test_conversation.py) | 53 passed | Selection changes, ambiguous records, unknown codes, bilingual follow-ups, quantities, destinations and corrections |
| Local Chromium walkthrough | Passed separately | Landing page, chat, number lookup, both quote examples, quantity correction and unknown-number reset |
| Real provider and field evaluation | Pending | Live model accuracy, labelled photo identification, production latency and concurrent load |

The automated tests simulate provider responses. They verify how the application handles those responses. A field evaluation should use technician-labelled photos, keep multiple views of one physical part in the same case and report part-type accuracy, top-three SKU recall and false matches on unknown objects separately.

## Reliability and safety

- **Verification status.** Of 545 parts, 296 records carry the confirmation flag, representing 292 distinct number strings. Similar codes and partial matches require review. The shop's KHS12-RYP is a compatible replacement. The original Koban hook's machine list cannot establish its fit.
- **Commercial claims.** The assistant routes pricing and delivery enquiries to the team. Prompt instructions and response checks reduce unsupported claims, but generated guidance still needs review.
- **Request controls.** The API checks origins, validates request fields and checks the declared body size against 4,200,000 bytes. Defaults allow 20 chat requests per minute and a burst of five per 10 seconds per IP.
- **Usage limits.** Daily AI counters default to 20 turns per IP and 400 per process. Counters reset on restart and are independent across replicas.
- **Photo privacy.** The browser keeps recent images for follow-ups. Selected images and context can reach external AI providers. Avoid uploading personal documents or sensitive images.

## Deployment

The [Railway demo](https://sa-embroidery-chatbot-production-949e47bb.up.railway.app/) uses the repository's Dockerfile. The deployed workflow connects GitHub branch `photo-part-finder` to the Railway service.

<details>
<summary>Railway build settings, port configuration and health checks</summary>

1. Use the repository root as the build context. Docker copies `backend/`, `frontend/` and `data/` into the image.
2. Set provider credentials and any configuration overrides in the service environment.
3. Leave the custom start command empty. The Dockerfile uses a shell to expand `${PORT:-7860}` and starts Uvicorn on `0.0.0.0`. Passing a literal `$PORT` directly to Uvicorn causes a startup error.
4. Check `GET /health`, then test a known part and a follow-up quote. The health route checks configuration and loaded data. It does not call either AI provider.

</details>

## Limitations and next steps

| Current constraint | Proposed improvement |
| --- | --- |
| One selected part per quotation | Support multiple line items with independent quantities and verification flags. |
| Visual suggestions lack a labelled field benchmark | Evaluate real shop photos across lighting, viewing angles and similar-looking components. |
| Location and Roman Urdu rules cover a finite vocabulary | Expand aliases and place names using reviewed examples of missed requests. |
| Some records lack page-level evidence | Track document revision, page and review date for each technical claim. |
| Session state lives in the browser and counters live in each server process | Evaluate shared quotas before scaling and define a retention policy before adding durable sessions. |

## Author

**[Abdullah](https://github.com/Abdii-aut)**<br>
AI/ML Developer | Generative AI | RAG Systems<br>
BS Computer Science, GCU Lahore<br>
GitHub: [https://github.com/Abdii-aut](https://github.com/Abdii-aut)
