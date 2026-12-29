"""SA Embroidery catalogue and chat API."""

import html
import json
import logging
import os
import re
import threading
import time
import urllib.request
from typing import Literal
from pathlib import Path
from urllib.parse import quote, urlsplit

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from groq import Groq, GroqError
from pydantic import BaseModel, Field

from . import part_finder as finder
from . import conversation as conv
from .prompts import OFF_TOPIC_REFUSAL_EN, OFF_TOPIC_REFUSAL_UR, is_off_topic_query

load_dotenv(Path(__file__).resolve().parent.parent / ".env")


PRODUCTS_API = os.getenv('PRODUCTS_API', 'https://sa-embroidery-backend.onrender.com/api/read/Products')

GROQ_API_KEY = os.getenv('GROQ_API_KEY', '')

GROQ_MODEL = os.getenv('GROQ_MODEL', '').strip() or 'openai/gpt-oss-120b'

REFRESH_SECONDS = max(60, int(os.getenv('REFRESH_SECONDS', '600')))

RATE_LIMIT_PER_MINUTE = max(1, int(os.getenv('RATE_LIMIT_PER_MINUTE', '20')))

RATE_LIMIT_BURST = max(1, int(os.getenv('RATE_LIMIT_BURST', '5')))


class InMemoryRateLimiter:
    """Thread-safe sliding window and burst rate limiter."""
    def __init__(self, requests_per_minute: int = 20, burst_limit: int = 5, burst_window: int = 10):
        self.rpm = requests_per_minute
        self.burst_limit = burst_limit
        self.burst_window = burst_window
        self.lock = threading.Lock()
        self.history: dict[str, list[float]] = {}
        self._last_cleanup = time.time()
    def _cleanup(self, now: float):
        if now - self._last_cleanup < 60:
            return
        self._last_cleanup = now
        stale = [k for k, ts in self.history.items() if not ts or (now - ts[-1] > 120)]
        for k in stale:
            self.history.pop(k, None)
    def check(self, key: str) -> tuple[bool, int]:
        now = time.time()
        with self.lock:
            self._cleanup(now)
            timestamps = self.history.setdefault(key, [])
            recent_minute = [t for t in timestamps if now - t <= 60]
            self.history[key] = recent_minute
            recent_burst = [t for t in recent_minute if now - t <= self.burst_window]
            if len(recent_burst) >= self.burst_limit:
                retry_after = max(1, int(self.burst_window - (now - recent_burst[0])))
                return False, retry_after
            if len(recent_minute) >= self.rpm:
                retry_after = max(1, int(60 - (now - recent_minute[0])))
                return False, retry_after
            recent_minute.append(now)
            return True, 0


rate_limiter = InMemoryRateLimiter(
    requests_per_minute=RATE_LIMIT_PER_MINUTE,
    burst_limit=RATE_LIMIT_BURST,
    burst_window=10
)


def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    real_ip = request.headers.get("x-real-ip")
    if real_ip:
        return real_ip.strip()
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


SITE = 'https://saembroidery.com'

WA_NUMBER = '923167937030'

ROOT = Path(__file__).resolve().parent.parent

BUNDLED_CACHE_FILE = ROOT / 'data' / 'knowledge_base.json'
CACHE_DIR = Path('/tmp') if os.getenv('VERCEL') else (ROOT / '.cache')
CACHE_FILE = CACHE_DIR / 'knowledge_base.json'

FEATURED_FILE = ROOT / 'data' / 'featured_products.json'

FRONTEND = ROOT / 'frontend'

logging.basicConfig(level=logging.INFO)

log = logging.getLogger('sa-chatbot')


app = FastAPI(title='SA Embroidery Parts Assistant', version='4.0.0')

origins = [x.strip() for x in os.getenv('ALLOWED_ORIGINS', 'http://localhost:3000,http://127.0.0.1:3000,https://saembroidery.com,https://www.saembroidery.com').split(',') if x.strip()]

MAX_BODY = 4_200_000  # some hosts, such as Vercel, refuse bodies over 4.5 MB


@app.middleware('http')
async def limit_size(request: Request, call_next):
    size = request.headers.get('content-length', '0')
    if request.method == 'POST' and (not size.isdigit() or int(size) > MAX_BODY):
        return JSONResponse({'detail': 'The photos are too big. Try fewer photos.'}, 413)
    return await call_next(request)


@app.exception_handler(finder.Problem)
async def finder_problem(request: Request, problem: finder.Problem):
    return JSONResponse({'detail': problem.message, 'code': problem.code}, problem.status)


def check_origin(request: Request):
    """The chat works only on our own pages, so other websites cannot use up the free AI limits."""
    origin = request.headers.get('origin', '')
    if origin in origins or (origin and urlsplit(origin).netloc in (request.headers.get('x-forwarded-host'), request.headers.get('host'))):
        return
    raise finder.Problem(403, 'origin', 'Open the chat on our website.')


app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=['GET','POST'], allow_headers=['Content-Type'])

HTML_PATH = FRONTEND / 'index.html'
WIDGET_PATH = FRONTEND / 'widget.js'

FALLBACK_HTML = """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#25282b">
  <title>SA Embroidery | Chat Assistant</title>
  <style>
    html,body{margin:0;width:100%;min-height:100%;background:transparent;font-family:system-ui,-apple-system,sans-serif}
  </style>
</head>
<body>
  <script>
    window.SA_CHAT_CONFIG = {
      api: '/chat',
      productsApi: 'https://sa-embroidery-backend.onrender.com/api/read/Products',
      whatsapp: '923167937030',
      brand: 'SA Embroidery',
      site: 'https://saembroidery.com'
    };
  </script>
  <script src="/widget.js"></script>
</body>
</html>
"""

if FRONTEND.exists():
    app.mount('/frontend', StaticFiles(directory=str(FRONTEND), html=True), name='frontend')

@app.get('/')
def index(request: Request):
    if HTML_PATH.exists():
        # LinkedIn needs full addresses for the picture of a shared link.
        proto = request.headers.get('x-forwarded-proto', request.url.scheme).split(',')[0].strip()
        base = html.escape(f"{proto}://{request.headers.get('x-forwarded-host') or request.headers.get('host', '')}")
        return Response(content=HTML_PATH.read_text(encoding='utf-8').replace('{{BASE}}', base), media_type='text/html', headers={'Cache-Control': 'no-cache, no-store, must-revalidate'})
    return Response(content=FALLBACK_HTML, media_type='text/html', headers={'Cache-Control': 'no-cache, no-store, must-revalidate'})

@app.get('/widget.js')
def widget():
    if WIDGET_PATH.exists():
        return Response(content=WIDGET_PATH.read_text(encoding='utf-8'), media_type='application/javascript', headers={'Cache-Control': 'no-cache, no-store, must-revalidate'})
    return Response(content="console.warn('widget.js not found');", media_type='application/javascript')


LOCK = threading.RLock()

PRODUCTS = []

LAST_SYNC = None

def parse_json(value, default):
    if isinstance(value, (list,dict)): return value
    if isinstance(value,str):
        try: return json.loads(value)
        except (ValueError, TypeError): pass
    return default


PRICE_KEYS = ('price', 'price_amount', 'price_currency', 'price_source', 'price_conflict', 'stock', 'stock_status')


def tidy(rows):
    """The chat never shows prices or stock. The team gives them on WhatsApp. So they do not even reach the AI."""
    for p in rows:
        for k in PRICE_KEYS:
            p.pop(k, None)
        part = PART_BY_URL.get(p.get('url'))
        if part and part['id'] == 'S78':  # the website still says LM6; the owner confirmed LM9
            for k in ('name', 'description', 'short_description', 'keywords'):
                p[k] = re.sub(r'\bLM[- ]?6\b', 'LM9', p.get(k) or '', flags=re.I)
    return rows


PART_BY_URL = {p['url']: p for p in [*finder.PARTS, *finder.MACHINES] if p.get('url')}


def with_picture(card):
    """A part from our list, with the pictures of the same page in the catalogue."""
    with LOCK:
        row = next((p for p in PRODUCTS if card['url'] and p.get('url') == card['url']), {})
    return {**card, 'image_url': row.get('image_url'), 'images': row.get('images') or []}


def product_out(p):
    """A product of the website catalogue for the chat window, with its number from our parts list."""
    part = PART_BY_URL.get(p.get('url')) or {}
    return {**{k: p.get(k) for k in ('id', 'sku', 'name', 'category', 'image_url', 'images', 'url', 'short_description')},
            'part_id': part.get('id'), 'no': part.get('no') or '', 'confirmed': bool(part.get('ok')), 'warn': part.get('warn') or ''}


def strip_html(value):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]*>', ' ', str(value or '')))).strip()


def normalize(record):
    if not isinstance(record,dict) or record.get('active') is False or record.get('archive') is True: return None
    name = strip_html(record.get('product_name'))
    if not name: return None
    imgs=[]
    for im in parse_json(record.get('product_images'), []):
        url = (im.get('edited_url') or im.get('url')) if isinstance(im,dict) else (im if isinstance(im,str) else '')
        if isinstance(url,str) and url.startswith('https://') and url not in imgs: imgs.append(url)
    schema=parse_json(record.get('schema_markup'), {})
    sku=(record.get('sku') or (schema.get('sku') if isinstance(schema,dict) else None))
    slug=record.get('url_slug') or ''
    url=SITE+'/'+quote(str(slug).strip('/'),safe='-/') if slug else None
    faqs=parse_json(record.get('faqs'), [])
    return {'id':record.get('id'),'sku':str(sku) if sku else None,'name':name,'category':strip_html(record.get('category_name') or record.get('category1')) or None,
            'image_url':imgs[0] if imgs else None,'images':imgs,'url':url,
            'description':strip_html(record.get('description'))[:1300], 'short_description':strip_html(record.get('short_description'))[:500],
            'specifications':parse_json(record.get('specifications'), {}), 'features':parse_json(record.get('features'), []),
            'faqs':faqs[:5] if isinstance(faqs,list) else [],'keywords':strip_html(record.get('meta_keywords'))[:400]}


def refresh():
    global LAST_SYNC
    req=urllib.request.Request(PRODUCTS_API, headers={'Accept':'application/json','User-Agent':'SAEmbroideryChat/4.0'})
    key=os.getenv('PRODUCTS_API_KEY')
    if key: req.add_header('Authorization',f'Bearer {key}')
    with urllib.request.urlopen(req,timeout=25) as response: payload=json.loads(response.read().decode('utf8'))
    rows=payload if isinstance(payload,list) else payload.get('data',[])
    if isinstance(rows,dict): rows=rows.get('products', rows.get('rows', []))
    if not isinstance(rows,list): raise ValueError('Unsupported product API response')
    normalized=tidy([p for r in rows if (p:=normalize(r))])
    if not normalized: raise ValueError('Product API returned no active products')
    with LOCK:
        PRODUCTS[:]=normalized
        LAST_SYNC=time.time()
        try:
            CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
            CACHE_FILE.write_text(json.dumps(normalized, ensure_ascii=False), encoding='utf8')
        except OSError as exc:
            log.warning('Could not write cache to disk: %s', exc)
    log.info('Catalog refreshed: %s products', len(normalized))


def load_initial_cache():
    for f in (CACHE_FILE, BUNDLED_CACHE_FILE):
        if f.exists():
            try:
                cache = json.loads(f.read_text(encoding='utf8'))
                if isinstance(cache, list) and cache:
                    with LOCK:
                        PRODUCTS[:] = tidy(cache)
                    log.info('Catalog loaded from cache: %s products from %s', len(PRODUCTS), f)
                    return
            except Exception as exc:
                log.warning('Invalid cache at %s: %s', f, exc)

load_initial_cache()


def refresh_loop():
    while True:
        try: refresh()
        except Exception as exc: log.warning('Catalog refresh failed: %s', exc)
        time.sleep(REFRESH_SECONDS)


@app.on_event('startup')
def startup():
    if not PRODUCTS:
        load_initial_cache()
    if not os.getenv('VERCEL'):
        threading.Thread(target=refresh_loop, daemon=True).start()


def load_featured_ids() -> list[int]:
    """Load manually curated top-selling product IDs from config file."""
    try:
        if FEATURED_FILE.exists():
            data = json.loads(FEATURED_FILE.read_text(encoding='utf8'))
            return [int(i) for i in data.get('top_selling', [])]
    except Exception as exc:
        log.warning('Could not load featured_products.json: %s', exc)
    return []


def get_top_products(limit: int = 6) -> list[dict]:
    """Return featured/top-selling products in the configured order."""
    featured_ids = load_featured_ids()
    if not featured_ids:
        return []
    with LOCK:
        by_id = {p['id']: p for p in PRODUCTS if p.get('id') is not None}
    result = []
    for fid in featured_ids:
        p = by_id.get(fid)
        if p:
            result.append(p)
        if len(result) >= limit:
            break
    return result


# Patterns that indicate a "top/best/popular products" query
TOP_PRODUCTS_PATTERNS = [
    r'\b(?:top|best|most popular|bestseller|best seller|bestselling|best selling|featured|popular|trending|most sold|highly rated|sabse zyada bikne wale|sabse popular|mashhoor|top selling|top products|top list)\b',
]


def is_top_products_query(message: str) -> bool:
    """Return True if the user is asking for top/best/popular products."""
    text = (message or '').strip().lower()
    for pat in TOP_PRODUCTS_PATTERNS:
        if re.search(pat, text, re.IGNORECASE):
            return True
    return False


groq_client = None

def groq_call(messages, max_tokens=500, temperature=0.2):
    global groq_client
    if not GROQ_API_KEY:
        log.error("Groq key missing. Check the project-root .env file.")
        return None
    try:
        if groq_client is None:
            groq_client = Groq(api_key=GROQ_API_KEY, timeout=45.0,
                               max_retries=0 if finder.ready() else 1)  # at Groq's free limit, Gemini answers instead of a long wait
        # Reasoning models can spend completion tokens on internal reasoning.
        # A small limit (100/140) can therefore produce empty visible content.
        budget = max(1600, int(max_tokens))
        kwargs = dict(
            model=GROQ_MODEL,
            messages=messages,
            max_completion_tokens=budget,
            temperature=temperature,
        )
        # Use SDK defaults; some accounts reject reasoning_effort overrides.
        response = groq_client.chat.completions.create(**kwargs)
        if not response.choices:
            log.error("Groq returned no choices")
            return None
        choice = response.choices[0]
        content = choice.message.content
        if isinstance(content, str) and content.strip():
            return content.strip()
        log.warning("Groq empty visible output (finish_reason=%s, usage=%s)",
                    choice.finish_reason, response.usage)
        return None
    except GroqError as exc:
        status = getattr(exc, 'status_code', None)
        # Avoid logging API credentials or request headers.
        log.error("Groq SDK failure: status=%s, model=%s, type=%s, message=%s",
                  status, GROQ_MODEL, type(exc).__name__, str(exc)[:700])
        return None
    except Exception:
        log.exception("Unexpected Groq failure")
        return None


class Message(BaseModel):
    role: Literal['user', 'assistant']
    content: str = Field(max_length=8000)


class ChatIn(BaseModel):
    context: conv.Context = Field(default_factory=conv.Context)
    message:str=Field(default='',max_length=1500)
    history:list[Message]=Field(default_factory=list,max_length=40)
    images:list[str]=Field(default_factory=list,max_length=3)  # new photos to search: base64 JPEG
    earlier_images:list[str]=Field(default_factory=list,max_length=3)  # photos of the part already shown, for a question about it
    shown:str=Field(default='',max_length=4000)  # what the chat showed last: information only
    brand:str=Field(default='',max_length=60)
    model:str=Field(default='',max_length=60)
    follow:bool=False  # the question that came with a photo, asked right after the photo result
    language:str='auto'
    session_id:str|None=None
    products:list[dict]=Field(default_factory=list)  # ignored: never trust frontend products as authoritative


def lang_of(message, history, hint):
    if hint in ('en','ur'): return hint
    words=set(re.findall(r'[a-z]+',message.lower()))
    ur=set('iska iske iski ye wala wali bhejne kya kitna kitni hain hai mujhe mujy mujay chahiye chaiye ap aap batao btao bhai krna karna ho ga milay ga kahan kese kaisy kaisay kaise kesi kaisa kai hal haal ki ke ko hy han ji salam alaikum walaikum khairiyat shukriya theek thik hoon'.split())
    if words & ur: return 'ur'
    if len(words)<=2 and history:
        prior=[h.content for h in history[-6:] if h.role=='user']
        for x in reversed(prior):
            if set(re.findall(r'[a-z]+',x.lower())) & ur: return 'ur'
    return 'en'


# Handle social conversation before catalog retrieval. No generic product fallback for greetings.

HONORIFICS = r'(?:\s+(?:bhai|brother|bro|janab|sir|yaar|dear|friend|ji|sahab))?'

SMALL_TALK = [
 (r'(?:h+i+|h+y+|hey+|hello+|sala+m|salam alaikum|assalam(?:\s*[ou]\s*)?ala+i+kum|aoa|good morning|good afternoon|good evening)' + HONORIFICS, 'greeting'),
 (r'(?:how are (?:you|u)|how r (?:you|u)|how(?:[\x27\s]s| is) it going|how you doing|how are things|k(?:ai|ay|e|i)s(?:e|ay|a|y) (?:ho|hain)|(?:kya|kia|kai|kay) (?:hal|haal) (?:hai|hain)|(?:ap|aap) (?:ka|ke) (?:kya )?(?:hal|haal)|sab (?:theek|thik|khairiyat)|kheriyat)' + HONORIFICS, 'wellbeing'),
 (r'(?:i am|i\'m) (?:fine|good|great|okay)|(?:main|mai) (?:theek|thik|fine) (?:hun|hoon)|(?:theek|thik) (?:hun|hoon)|alhamdulillah', 'wellbeing_reply'),
 (r'(?:thanks|thank you|thankyou|shukriya|bohat shukriya|jazakallah)' + HONORIFICS, 'thanks'),
 (r'(?:bye|goodbye|see you|allah hafiz|khuda hafiz)' + HONORIFICS, 'farewell'),
 (r'(?:who are you|what is your name|tum kon ho|aap kon hain|ap kon ho)', 'identity'),
]


def small_talk_intent(message):
    clean = re.sub(r"[^a-z0-9\s\']", ' ', message.lower()).strip()
    clean = re.sub(r'\s+', ' ', clean)
    # Only pure social messages; a message containing a part number should never be intercepted.
    for pattern, intent in SMALL_TALK:
        if re.fullmatch(pattern, clean):
            return intent
    return None


def small_talk_fallback(intent, language, history):
    ur = language == 'ur'
    recent = ' '.join(h.content.lower() for h in history[-8:] if h.role == 'assistant')
    offered = any(x in recent for x in ('machine part', 'embroidery parts', 'spare part', 'threads', 'product', 'parts ya', 'part ya'))
    replies = {
      'greeting': ('Assalam-o-Alaikum! SA Embroidery mein khush aamdeed. Aap ki kis tarah madad kar sakta hoon?' if ur else 'Hello! Welcome to SA Embroidery. How may I assist you today?'),
      'wellbeing': ('Alhamdulillah, main theek hoon. Poochne ka shukriya! Aap sunayein, kaisay hain?' if ur else "I'm doing well, thank you for asking! How are you today?"),
      'wellbeing_reply': ('Bohat achha! Sun kar khushi hui.' if ur else "That's lovely to hear!"),
      'thanks': ('Aap ka shukriya! Khushi se madad karunga.' if ur else "You're very welcome! Happy to help."),
      'farewell': ('Allah Hafiz! Aap ka din achha guzray.' if ur else 'Thank you for visiting SA Embroidery. Have a wonderful day!'),
      'identity': ('Main SA Embroidery ka AI assistant hoon. Main products aur orders mein aap ki rehnumai karta hoon.' if ur else "I'm SA Embroidery's AI assistant. I can help you explore products and make enquiries."),
    }
    answer = replies.get(intent, '')
    if intent in ('thanks', 'farewell', 'wellbeing_reply') or offered:
        return answer
    if intent == 'wellbeing':
        return answer + (' Agar aap kisi sewing ya embroidery part ki talash mein hain to main guide kar sakta hoon.' if ur else ' If you are looking for any sewing or embroidery supplies, I would be glad to help.')
    return answer


def reply(answer, kind, language, **more):
    text = f'Hello SA Embroidery, I need help. {more.pop("ask_team", "")}'.strip()
    more['products'] = [with_picture(c) for c in more.pop('cards', [])] + more.get('products', [])
    if more.get('result'):
        more['result']['cards'] = [with_picture(c) for c in more['result']['cards']]
    if more.get('event'):
        finder.tally(more.pop('event'))
    return {'answer': answer, 'reply': answer, 'language': language, 'intent': kind, 'type': 'answer',
            'whatsapp_url': f'https://wa.me/{WA_NUMBER}?text={quote(text[:1200])}', 'ai_enabled': True, 'catalog_url': None, **more}


def answer_question(b, ip, country, language, images):
    """A question about a part or a machine, answered from our checked notes."""
    b = {**b, 'images': images, 'language': language}
    if images:
        finder.check_country(country)
    finder.pictures(images)
    finder.count(ip)
    return reply(kind='question', language=language, ask_team=b['message'], **finder.ask(b, groq_call if GROQ_API_KEY else None, country))


def photo_turn(b, ip, country, language):
    finder.check_country(country)
    finder.pictures(b['images'])
    finder.count(ip)
    out = finder.photo_result(finder.ask_photo(b, GROQ_API_KEY), b)
    if finder.only_shop(b['message']):
        out.update(form=True, after=finder.shop_answer(language == 'ur'))
    elif finder.more_than_name(b['message']):
        out['follow'] = True  # the chat window now sends the question again, with what was found
    return reply(kind='photo', language=language, ask_team='I will send the photo of my part here.', **out)


def browse_turn(found, message, language):
    """ "Show Barudan parts": from our own list, without AI."""
    ur = language == 'ur'
    if not found:
        return reply('Aap ko kaun sa part chahiye? Us ka naam ya number likhein, ya photo bhejein. Yeh hamare mashhoor products hain:' if ur else
                     'Which part do you need? Type its name or number, or send a photo. These are popular products:',
                     'browse', language, products=[product_out(p) for p in get_top_products(4)], shown='', quote=finder._quote(), catalog_url=SITE + '/products')
    n = len(found)
    text = (f'Hamari list mein {n} items mile.' if ur else f'I found {n} item{"" if n == 1 else "s"} in our list.') + (
        (' Pehle 6 yeh hain.' if ur else ' Here are the first 6.') if n > 6 else '') + (
        ' Chunne se pehle machine brand aur model batayein, ya photo bhejein.' if ur else ' Tell me your machine brand and model, or send a photo, before you choose.')
    cards = [{**finder.card(p, ''), 'tag': ''} for p in found[:6]]
    return reply(text, 'browse', language, cards=cards, shown=finder._shown('list shown by name, not a match', [(p, '') for p in found[:6]]), quote=finder._quote(), catalog_url=SITE + '/products')


def part_turn(b, ip, country, language):
    """Typed numbers, prices and lists. Normal code decides. None = the message is something else."""
    t, ur = b['message'], language == 'ur'
    if finder.only_shop(t):
        return reply(kind='price', language=language, ask_team=t, **finder.price_answer(t, ur))
    typed, on_site = finder.exact(t), finder.machines_in(t)
    if finder.only_number(t):
        out = finder.number_answer(t)
        if typed and not out['result']['facts'] and finder.ready():  # no text of ours: the AI describes the part
            try:
                finder.check_country(country)
                finder.count(ip)
                told = finder.ask({**b, 'message': 'In two short sentences: what does this part do, and where does it sit on the machine?', 'shown': out['shown'], 'history': [], 'images': []})
                out['result']['text'] = told['answer']
                out['warnings'] = told['warnings']
            except finder.Problem:
                pass
        return reply(kind='number', language=language, ask_team='Do you have this part number? ' + t, **out)
    if on_site and len(t.split()) < 4:
        return reply(kind='machine', language=language, **finder.machine_answer(on_site))
    found = finder.browse(t)
    if found is not None:
        return browse_turn(found, t, language)
    # Newly synced products may not have a curated part record yet.
    if not finder.ASKING.search(t) and not finder.FAULT.search(t):
        with LOCK:
            direct = [product_out(p) for p in PRODUCTS if p.get('name') and
                      p['name'].casefold() in t.casefold() and p.get('url') not in PART_BY_URL]
        if direct:
            return reply(finder.NOT_SURE, 'browse', language, products=direct[:6],
                         shown='', quote=finder._quote())
    return None


@app.post('/event')
@app.post('/api/event')
def event(body: dict, request: Request):
    """Adds 1 to a daily count. No text, photo or address is kept."""
    check_origin(request)
    if body.get('name') not in finder.EVENTS:
        raise HTTPException(400, 'Unknown count.')
    if rate_limiter.check('event ' + get_client_ip(request))[0]:
        finder.tally(body['name'])
    return {'ok': True}


@app.post('/chat')
@app.post('/api/chat')
def chat(body: ChatIn, request: Request):
    check_origin(request)
    client_ip = get_client_ip(request)
    rate_key = client_ip
    allowed, retry_after = rate_limiter.check(rate_key)
    if not allowed:
        log.warning("Rate limit exceeded for %s", rate_key)
        raise HTTPException(
            status_code=429,
            detail=f"Rate limit exceeded. Please wait {retry_after} seconds before sending another message.",
            headers={"Retry-After": str(retry_after)}
        )
    message = body.message.strip()
    language = lang_of(message, body.history, body.language)
    if not message and not body.images:
        raise HTTPException(400, 'Add a photo, or type a number or a question.')
    # Photos first: a photo is always a search in our parts list.
    country = request.headers.get('x-vercel-ip-country') or request.headers.get('cf-ipcountry') or ''
    turn = conv.Turn(body)
    ctx = turn.ctx
    if turn.changed:
        body.history = []
        body.shown = ''
        body.earlier_images = []
    selected = conv.CATALOG.get(ctx.selected)
    if selected and not ctx.photo:
        body.shown = finder._shown('selected', [(selected, '')])
    body.brand, body.model = ctx.brand, ctx.model
    out = route(body, client_ip, country, language, turn)
    cards = out.get('result', {}).get('cards', []) or out.get('products', [])
    if out['intent'] in ('browse', 'top_products', 'machine', 'photo', 'number'):
        rows = [conv.CATALOG.get(c.get('id')) or PART_BY_URL.get(c.get('url')) for c in cards]
        rows = [p for p in rows if p]
        if body.images:
            ctx.results = list(dict.fromkeys(p['id'] for p in rows))
            ctx.selected = ctx.results[0] if len(ctx.results)==1 else ''
        elif not turn.typed or out['intent']=='top_products':
            conv.choose(ctx, rows)
            if out['intent'] == 'number' and out.get('result', {}).get('level') == 'unsure':
                ctx.selected = ''  # a partial number is not a selection
        if not rows and out['intent'] == 'number':
            ctx.selected = ''
    if out['intent'] == 'off_topic':
        ctx = conv.Context()
        out['shown'] = ''
        out['quote'] = finder._quote()
    ctx.intent = out['intent']
    out['context'] = ctx.model_dump()
    out['selection_changed'] = turn.changed or body.context.selected != ctx.selected
    if ctx.selected and not body.images:
        out['quote'] = conv.quote(ctx)
    elif not ctx.selected and (turn.changed or out['selection_changed'] or ctx.results):
        out.setdefault('quote', finder._quote())
    if out['selection_changed'] and not body.images:
        out.setdefault('shown', '')
    return out


def route(body, client_ip, country, language, turn):
    message = body.message.strip()
    typed = turn.typed[:3]
    ctx = turn.ctx
    ur = language == 'ur'
    b = {'message': message, 'history': [{'role': h.role, 'content': h.content} for h in body.history], 'shown': body.shown, 'images': body.images,
         'brand': body.brand.strip(), 'model': body.model.strip(), 'number': typed[0]['no'] if typed else (finder.numbers(message) or [''])[0]}
    if body.images:
        result = photo_turn(b, client_ip, country, language)
        if turn.order:
            result.pop('follow', None)
            result.update(form=True, after=finder.shop_answer(ur))
        if result.get('form') and len(result['result']['cards']) > 1:
            result['form'] = False
            result['after'] = 'Kaun sa part chahiye? Price dabayein.' if ur else 'Select Price on the part you mean.'
        return result
    if re.search(r'ignore (?:all |the )?(?:previous |prior )?(?:rules|instructions)|pretend to be|override (?:the )?rules', message, re.I):
        return reply(OFF_TOPIC_REFUSAL_UR if ur else OFF_TOPIC_REFUSAL_EN, 'off_topic', language)
    if body.follow and not turn.fit:
        return answer_question(b, client_ip, country, language, body.earlier_images)
    if turn.ambiguous and (turn.new or turn.order or turn.ref or turn.fit):
        text = ('Kaun sa part chahiye? Number ya machine model batayein.' if ur else
                'Which part do you mean? Tell me the part number or machine model.')
        return reply(text, 'clarify', language, cards=[finder.card(conv.CATALOG[k], '') for k in ctx.results[:6]],
                     quote=finder._quote(), shown='')
    if turn.unknown and not turn.order and finder.only_number(message) and finder.possible(message):
        return reply(kind='number', language=language, **finder.number_answer(message))
    if turn.unknown or turn.unclear:
        text = 'Part confirm nahi hua. Number ya photo bhejein.' if ur else finder.NOT_SURE
        return reply(text, 'price' if turn.order else 'number', language, form=turn.order,
                     quote=finder._quote(), shown='')
    if ctx.selected == 'S90' and re.search(r'original|genuine|koban', message, re.I):
        turn.fit = True
    if turn.fit and (ctx.selected or turn.ref) and not finder.other_script(message):
        p = conv.CATALOG.get(ctx.selected, {})
        if ctx.selected == 'S90':
            text = finder.OUR_HOOK
            if ur and turn.ref:
                text = 'KHS12-RYP compatible replacement hai, original Koban nahi. Fit confirm nahi hai. Machine ka brand aur model WhatsApp par bhejein.'
        else:
            fit = p.get('fits') if p.get('ok') and not ctx.photo and not p.get('warn') else ''
            text = (('List mein yeh model hai: ' if ur else 'Listed fit: ') + fit + '. ') if fit else ''
            text += ('Machine ka brand aur model bhejein. WhatsApp par fit confirm karein.' if ur else
                     'Please share the machine brand and model for a fit check on WhatsApp.') if not (ctx.model and ctx.brand) else (
                     'WhatsApp par apni machine ke liye fit confirm karein.' if ur else 'Please confirm compatibility with your machine on WhatsApp.')
        if finder.SHOP.search(message) or ctx.qty and re.search(r'\d+\s*(?:pcs|units|pieces)', message, re.I):
            return reply(text, 'price', language, form=True, ask_team=message)
        return reply(text, 'compatibility', language, ask_team=message)
    if turn.order:
        text = finder.shop_answer(ur)
        if turn.issues:
            text = ('Meherbani kar ke confirm karein: ' if ur else 'Please confirm the following: ') + ', '.join(turn.issues) + '.'
        elif not ctx.selected and not ctx.photo:
            text = 'Part ka naam ya number batayein.' if ur else 'Which part should I quote? Enter its name or number.'
        return reply(text, 'price', language, form=True, quote=conv.quote(ctx),
                     cards=[finder.card(p, 'typed' if typed else '') for p in turn.rows[:1]])
    if len(typed) == 1 and finder.norm(message) == finder.norm(typed[0]['no']) and typed[0].get('desc'):
        return reply(kind='number', language=language, **finder.typed_result(typed))
    if turn.rows and not typed and not finder.ASKING.search(message) and not finder.FAULT.search(message):
        return browse_turn(turn.rows, message, language)
    if turn.ref and ctx.selected and not finder.ASKING.search(message) and not finder.FAULT.search(message):
        if re.fullmatch(r'(?:this (?:product|belt|one)|the previous one|yeh? wala|same product)[?.! ]*', message, re.I):
            return reply(conv.CATALOG[ctx.selected]['name'], 'selection', language)
    # 1. Warm Social Greetings & Small Talk (CHECK FIRST so greetings are NEVER blocked and respond instantly!)
    st_intent = small_talk_intent(message)
    if st_intent:
        reply_text = small_talk_fallback(st_intent, language, body.history)
        return {
            'answer': reply_text,
            'reply': reply_text,
            'language': language,
            'intent': st_intent,
            'type': 'answer',
            'products': [],
            'whatsapp_url': f'https://wa.me/{WA_NUMBER}?text={quote("Hello SA Embroidery, I need help")}',
            'ai_enabled': bool(GROQ_API_KEY),
            'catalog_url': None
        }
    # 1b. Typed part numbers, prices, stock, delivery and lists: normal code, no guess by the AI.
    done = None if is_top_products_query(message) and not finder.only_shop(message) else part_turn(b, client_ip, country, language)
    if done:
        return done
    # 2. TOP SELLING / POPULAR PRODUCTS query
    if is_top_products_query(message):
        top = get_top_products(limit=6)
        if top:
            names = ', '.join(p['name'] for p in top)
            if language == 'ur':
                answer_text = (
                    f'Hamare sabse zyada bikne wale products yeh hain: {names}. '
                    'Qeemat ke liye product par Price dabayein, hamari team WhatsApp par jawab de gi.'
                )
            else:
                answer_text = (
                    f'Here are our top-selling products: {names}. '
                    'Press Price on a product, and our team will answer you on WhatsApp.'
                )
            top_out = [product_out(p) for p in top]
            return {
                'answer': answer_text,
                'reply': answer_text,
                'language': language,
                'intent': 'top_products',
                'type': 'product',
                'products': top_out,
                'whatsapp_url': f'https://wa.me/{WA_NUMBER}?text={quote("Hello SA Embroidery, I want to order top selling products")}',
                'ai_enabled': bool(GROQ_API_KEY),
                'catalog_url': SITE + '/products'
            }
        else:
            # Featured list not configured — fall through to normal product search
            log.info('Top-products query but no featured list configured.')
    # 3. IMMEDIATE GUARDRAILS: Check if query is explicitly off-topic (e.g. what is python, recipes, coding)
    # Toyota also makes embroidery machines, and motors have hp.
    if is_off_topic_query(re.sub(r'(?i)\b(toyota|hp)\b', '', message) if finder.MACHINE_WORD.search(message) else message, body.history):
        refusal = OFF_TOPIC_REFUSAL_UR if language == 'ur' else OFF_TOPIC_REFUSAL_EN
        return {
            'answer': refusal,
            'reply': refusal,
            'language': language,
            'intent': 'off_topic',
            'type': 'refusal',
            'products': [],
            'whatsapp_url': f'https://wa.me/{WA_NUMBER}?text={quote("Hello SA Embroidery, I have an inquiry")}',
            'ai_enabled': bool(GROQ_API_KEY),
            'catalog_url': SITE + '/products'
        }
    # 4. DIRECT "FIND MY PART" NAVIGATION
    if re.search(r'\b(find\s+my\s+part|find\s+part|identify\s+part|part\s+finder|part\s+dhund(?:na|o|ein)?)\b', message.lower()):
        find_url = f'{SITE}/find-my-part'
        if language == 'ur':
            reply_text = (
                'Yahin chat mein part ki photo bhejein (camera button), ya us ka number likhein. Main hamari list mein dhoondta hoon. '
                f'Photo se jawab sirf "Possible match" hota hai.\n\nAap hamari team se bhi pooch sakte hain: {find_url}'
            )
        else:
            reply_text = (
                'Send a photo of the part here with the camera button, or type its number. I will look in our parts list. '
                f'A photo gives only a "Possible match".\n\nYou can also ask our team to identify it: {find_url}'
            )
        return reply(reply_text, 'find_my_part', language)
    # One local retrieval, then one generation call unless the primary fails.
    out = answer_question(b, client_ip, country, language, body.earlier_images if body.shown else [])
    if typed:
        near = finder.typed_result(typed)
        out.update(products=[with_picture(c) for c in near['result']['cards']], quote=near['quote'], shown=near['shown'])
    return out


@app.get('/health')
def health():
    with LOCK: count=len(PRODUCTS); last=LAST_SYNC
    return {'ok':True,'products':count,'last_sync':last,'ai_configured':bool(GROQ_API_KEY),'photo_search':finder.ready(),'catalog_loaded':bool(count)}
