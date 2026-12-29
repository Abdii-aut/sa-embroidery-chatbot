"""Per-tab quotation state. Only catalogue IDs cross the trust boundary for selection."""
import re
from pydantic import BaseModel, Field
from . import part_finder as f

CATALOG = {**f.BY_ID, **{m['id']: m for m in f.MACHINES}}


class Context(BaseModel):
    selected: str = Field('', max_length=40)
    results: list[str] = Field(default_factory=list, max_length=12)
    intent: str = Field('', max_length=40)
    qty: int | None = Field(None, ge=1, le=99999)
    unit: str = Field('', max_length=12)
    city: str = Field('', max_length=60)
    country: str = Field('', max_length=60)
    brand: str = Field('', max_length=60)
    model: str = Field('', max_length=60)
    photo: bool = False
    exact_number: bool = False


COUNTRIES = {x.lower(): x for x in (
    'Pakistan|UAE|Saudi Arabia|UK|USA|India|Bangladesh|Qatar|Bahrain|Oman|Kuwait|Canada|Australia|'
    'Germany|France|Spain|Italy|China|Japan|Turkey|Egypt|South Africa|Sri Lanka|Indonesia|Malaysia|'
    'Singapore|Nepal|Afghanistan|Kenya|Nigeria|Brazil|Mexico|Netherlands|New Zealand|Vietnam|Thailand'
).split('|')}
COUNTRIES.update({'united arab emirates':'UAE', 'ksa':'Saudi Arabia', 'united kingdom':'UK',
                  'united states':'USA', 'united states of america':'USA', 'england':'UK'})
CITIES = {city.lower(): (city, country) for country, cities in {
    'Pakistan':'Lahore|Karachi|Islamabad|Rawalpindi|Faisalabad|Peshawar|Sialkot|Multan|Gujranwala|Quetta',
    'UAE':'Dubai|Abu Dhabi|Sharjah|Ajman', 'Saudi Arabia':'Riyadh|Jeddah|Dammam',
    'India':'Mumbai|New Delhi|Bengaluru', 'Bangladesh':'Dhaka', 'Qatar':'Doha',
    '':'London|Paris|Manchester|Hyderabad|Birmingham|Springfield|Cambridge|Sydney|Toronto'
}.items() for city in cities.split('|')}


def place_pattern(names):
    return re.compile(r'\b(?:' + '|'.join(map(re.escape, sorted(names, key=len, reverse=True))) + r')\b', re.I)


CITY, COUNTRY = place_pattern(CITIES), place_pattern(COUNTRIES)
BRAND = r'Barudan|Tajima|Juki|Brother|Ricoma|SWF|Toyota|Jack|Melco|HappyJapan'
MODEL = re.compile(rf'\b(?:({BRAND})\s+(?:model\s+)?|(?:machine\s+)?model\s*[:#]?\s*)'
                   r'((?=[a-z0-9/-]*\d)[a-z0-9][a-z0-9/-]{1,39})\b', re.I)
QUANTITY = re.compile(r'(?<![\w./+,-])(\d+)(?![\w./-])\s*(pieces?|pcs?|units?|sets?|pairs?|adad|dozen|boxes|packs?)\b', re.I)
COUNT = re.compile(r'\b(?:make (?:that|it)|change (?:it|qty|quantity) to|qty|quantity|how much for|send|need|want|iske|mujhe)\s*[:=]?\s*(\d+)\b(?=\s*(?:of\b|instead\b|to\b|chahiye\b|[?.!,]|$))', re.I)
REFERENCE = re.compile(r'\b(this|that|it|same|these|previous|iska|iski|iske|is ka|yeh?|wala|wali|uska|uski)\b', re.I)
FIT = re.compile(r'\b(fits?|compatible|compatibility|suitable|will it work|kis machine|lagta|lagega|lagay ga|chal(e|ay) ga)\b', re.I)
CODE = re.compile(r'(?<![\w-])(?=[a-z\d./-]*\d)(?=[a-z\d./-]*[a-z])[a-z\d][a-z\d./-]{3,}[a-z\d]\b', re.I)
NAMES = {p['id']: f._stemmed(p['name']) for p in CATALOG.values()}


def named(t):
    phrase = f._stemmed(t)
    target = f._stemmed(subject(t))
    return [CATALOG[key] for key, name in NAMES.items() if name and name in (phrase, target)]


def details(text, ctx, parts):
    """Apply only explicit changes. Conflicts invalidate the field rather than reusing stale data."""
    issues = []
    t = ' '.join(text.split())
    # In a correction the superseded amount or destination is not a second order.
    t = re.split(r'\binstead of\b', t, flags=re.I)[0].strip()
    model = MODEL.search(t)
    if model and not f.exact(model[2]) and not re.match(r'\d+\s+(pcs|pieces|units)', t[model.start(2):], re.I):
        if model[1]:
            ctx.brand = model[1]
        ctx.model = model[2]
        t = t[:model.start()] + ' ' + t[model.end():]
    else:
        brand = re.search(rf'\b(?:my|machine|brand|meri|for)\s*:?\s*({BRAND})\b', t, re.I)
        if brand and brand[1].lower() != ctx.brand.lower():
            ctx.brand, ctx.model = brand[1], ''
    cities = {CITIES[x.lower()] for x in CITY.findall(t)}
    countries = {COUNTRIES[x.lower()] for x in COUNTRY.findall(t)}
    if cities or countries:
        city, inferred = next(iter(cities), ('', ''))
        country = next(iter(countries), inferred)
        if len(cities)>1 or len(countries)>1 or (inferred and inferred != country):
            ctx.city = ctx.country = ''
            issues.append('destination')
        else:
            if not city and (country == ctx.country or not ctx.country):
                city = ctx.city
            ctx.city, ctx.country = city, country
            if not country:
                issues.append('country')
    elif re.search(r'\b(?:deliver(?:y)?|ship(?:ping)?|send)\s+to\s+[a-z]', t, re.I):
        ctx.city = ctx.country = ''
        issues.append('destination')
    # Mask matched identifiers before parsing counts, including numeric-only SKUs.
    for part in parts:
        t_code = re.escape(part['no'])
        t = re.sub(r'(?<!\w)' + t_code + r'(?!\w)', ' ', t, flags=re.I)
    clean = t
    values = QUANTITY.findall(clean)
    if not values:
        values = [(v, '') for v in COUNT.findall(clean)]
    if not values and ctx.intent == 'price' and re.fullmatch(r'\d{1,3}', clean):
        values = [(clean, '')]
    if values:
        value, unit = values[0]
        if len(values)>1 or not 0<int(value)<=99999 or re.search(r'\d+\s*(?:-|or|ya|to)\s*\d+\s*(?:pc|piece|unit)', clean, re.I):
            ctx.qty, ctx.unit = None, ''
            issues.append('quantity')
        else:
            ctx.qty = int(value)
            ctx.unit = unit.lower() or ctx.unit
    elif re.search(r'(?:-\d+|\d+[.,]\d+|\d+-\d+)\s*(?:pcs?|pieces?|units?)\b', clean, re.I) and not f.exact(clean):
        ctx.qty, ctx.unit = None, ''
        issues.append('quantity')
    return t, bool(values or cities or countries or issues), issues


def subject(t):
    """Isolate a new item name from ordering language, excluding places and amounts."""
    t = COUNTRY.sub(' ', CITY.sub(' ', QUANTITY.sub(' ', COUNT.sub(' ', t))))
    t = f.SHOP.sub(' ', t)
    return ' '.join(w for w in re.findall('[a-z]+', t.lower()) if not f._GENERIC.fullmatch(w)
                    and not f._SKIP.fullmatch(w) and not REFERENCE.fullmatch(w)
                    and w not in 'actually make but instead or ya internationally international ship shipping time times charges worldwide across express change quantity units pcs pieces unit piece sets pairs boxes packs with sath saath ke liye mein me hain bhejne bhejo chahiye these previous one product same send waala wala please delivered free also would like get need there is kitne milenge milega cost another different more only my machine model'.split())


def choose(ctx, rows, photo=False):
    ids = list(dict.fromkeys(p['id'] for p in rows))[:12]
    selected = ids[0] if len(ids)==1 else ''
    switching = ctx.selected and selected != ctx.selected
    unrelated = ctx.results and not set(ids).intersection(ctx.results)
    if switching or unrelated or photo:
        ctx.qty, ctx.unit, ctx.city, ctx.country = None, '', '', ''
        ctx.brand = ctx.model = ''
    if selected != ctx.selected or photo:
        ctx.exact_number = False
    ctx.results, ctx.selected, ctx.photo = ids, selected, photo


def quote(ctx):
    p = CATALOG.get(ctx.selected)
    if not p:
        return f._quote()
    return f._quote(p['name'], p.get('no'), p.get('url'), ctx.exact_number and p.get('ok') and not ctx.photo)


class Turn:
    """Resolve selection before interpreting a follow-up. No global session store."""
    def __init__(self, body):
        old = body.context
        self.ctx = ctx = old.model_copy(deep=True)
        ctx.results = [key for key in ctx.results if key in CATALOG]
        if ctx.selected not in CATALOG:
            ctx.selected = ''
        t = body.message.strip()
        self.typed = f.exact(t)
        if len(self.typed) > 1:
            model_hint = MODEL.search(t)
            if model_hint:
                key = f.norm(model_hint[2])
                compatible = [p for p in self.typed if key in f._pieces([p.get('fits') or ''])]
                if len(compatible) == 1:
                    self.typed = compatible
        self.fit = bool(FIT.search(t))
        self.ref = bool(REFERENCE.search(t))
        residual, ordering, preliminary = details(t, old.model_copy(), self.typed)
        uncertain_place = 'destination' in preliminary
        self.order = f.only_shop(t) or (ordering and not f.ASKING.search(f._PRICE_ASK.sub(' ', t))
                                         and not f.FAULT.search(t))
        self.order |= bool(self.typed and re.search(r'\b(do you have|available|milega|chahiye)\b', t, re.I))
        self.order |= bool(old.intent=='price' and MODEL.search(t) and not self.fit)
        if self.ref and re.search(r'\b(do you have|in stock|available|mil jayega)\b', t, re.I):
            self.order = True
        self.fit |= bool(old.intent=='compatibility' and MODEL.search(t) and not self.typed)
        self.order = self.order and not self.fit and not f.other_script(t)
        codes = [x for x in CODE.findall(residual) if not re.fullmatch(r'\d+(?:pcs?|units?|pieces?|mm|rpm)', x, re.I)]
        machines = f.machines_in(t)
        self.unknown = bool(not self.typed and codes and not machines and not f.is_model(t))
        machine_hits = [] if self.fit or (self.order and MODEL.search(t)) else machines
        # Keep the selected spare part when the visitor supplies a machine for it.
        if old.selected and MODEL.search(t) and old.intent in ('compatibility', 'price'):
            machine_hits = []
        self.rows = self.typed or machine_hits or named(residual)
        if self.unknown:
            self.rows = []
        if not self.typed and not self.rows and not self.fit and not ordering:
            if re.search(r'(?<![\w./-])\d{5,}(?![\w./-])', residual) and not f.is_model(t):
                self.unknown = True
        if not self.typed and not self.unknown and not self.rows and not self.order and not self.fit:
            self.rows = f.browse(t) or []
        if (old.selected or old.results) and not self.rows and not self.ref and not self.order and not self.fit:
            search = re.search(r'^(?:show|find|search|looking for|i need|i want|mujhe|do you have)\b', t, re.I)
            navigation = re.search(r'\b(find (?:my )?part|top selling|spare parts|products)\b', t, re.I)
            bare_item = re.fullmatch(r'[a-z -]{2,70}(?:motor|spring|belt|hook|needle|bearing|gear|sensor|winder|tyre|bobbin|plate|lever|shaft|tensioner)s?', t, re.I)
            if (search or (bare_item and not f.ASKING.search(t))) and not navigation and not f.FAULT.search(t) and not f.is_model(t):
                self.unknown = True
        self.new = bool(self.rows or self.unknown or body.images)
        self.unclear = False
        if body.images:
            choose(ctx, [], True)
        elif not body.follow:
            if not self.new and len(ctx.results)>1:
                hint = MODEL.search(t)
                if hint:
                    choices = [CATALOG[k] for k in ctx.results
                               if f.norm(hint[2]) in f._pieces([CATALOG[k].get('fits') or ''])]
                    if len(choices) == 1:
                        self.rows, self.new = choices, True
                index = re.search(r'\b(first|second|third|pehla|doosra|teesra)\b', t, re.I)
                if index:
                    pos = ('first second third pehla doosra teesra'.split().index(index[1].lower()) % 3)
                    if pos < len(ctx.results):
                        self.rows = [CATALOG[ctx.results[pos]]]
                        self.new = True
            if self.order and not self.new:
                name = subject(residual)
                previous = CATALOG.get(ctx.selected)
                matches = previous and set(f._stemmed(name).split()) <= set(f._stemmed(previous['name']).split())
                if name and not matches and not MODEL.search(t) and not uncertain_place:
                    self.rows = f.browse(name) or []
                    self.new = True
                    self.unclear = not self.rows
            if self.new:
                choose(ctx, self.rows)
                if self.typed and ctx.selected:
                    ctx.exact_number = True
        if body.brand and (not self.new or body.brand != old.brand or body.images):
            ctx.brand = body.brand.strip()
        if body.model and (not self.new or body.model != old.model or body.images):
            ctx.model = body.model.strip()
        _, _, self.issues = details(t, ctx, self.typed)
        self.changed = self.new and (old.selected != ctx.selected or not ctx.selected or bool(body.images))
        self.ambiguous = not ctx.selected and len(ctx.results) > 1
