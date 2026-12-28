---
title: SA Embroidery Parts Assistant
sdk: docker
app_port: 7860
---

# SA Embroidery Parts Assistant

Customers can look up a part number, upload photos, or describe a machine
fault in English or Roman Urdu. The assistant searches the shop catalogue
and technical notes. A WhatsApp draft collects the details the sales team
needs to confirm fit, availability, and pricing.

## Local setup

Use Python 3.10 or later. Run these commands from the repository root.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
cp .env.example .env
```

Set `GROQ_API_KEY` and `GEMINI_API_KEY` in the local `.env` file.
The catalogue and direct number lookup work without credentials.

```sh
.venv/bin/python -m uvicorn backend.main:app --port 8000
```

Open [localhost:8000](http://localhost:8000). The [health endpoint](http://localhost:8000/health)
reports catalogue loading and provider configuration. It does not contact the providers.

## Deployment

Use this directory as the service root. Configure secrets in the hosting
environment. Set `ALLOWED_ORIGINS` to the sites that embed the widget.

- **Docker** builds from the included Dockerfile. Run `docker compose up --build` locally on port 8000.
- **Render** uses the service definition in `render.yaml`.
- **Vercel** uses the FastAPI entry point in `pyproject.toml` and the adapter in `api/`.

Set the health check path to `/health`. Rate limits and daily request counters
are local to each running process. Confirm provider quotas before scaling.

## Project layout

| Directory | Contents |
| --- | --- |
| backend | FastAPI routes, part matching, retrieval and response checks |
| data | Catalogue snapshot, featured products, machine records and technical notes |
| frontend | Homepage, chat widget, styles, images and local photo decoders |
| tests | API and catalogue regression tests |

The application starts from the bundled catalogue. On long-running servers,
a background task refreshes products into an ignored local cache. Technical
notes and verified numbers are maintained separately from that feed.

Photo searches return possible matches. The browser converts supported
images to JPEG before sending them. Gemini handles photo identification
with Groq as a fallback. Set `GROQ_VISION_MODEL` to an empty value to disable
the independent fallback.

## Tests

```sh
.venv/bin/python -m pip install httpx
.venv/bin/python -m unittest discover tests
```

The suite uses simulated provider responses. Recognition accuracy needs
a separate evaluation using labelled photographs.
