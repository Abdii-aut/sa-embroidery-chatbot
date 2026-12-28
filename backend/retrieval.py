"""Small in-memory BM25 index with additional weight on titles and model codes."""
import math
import re
from collections import Counter

STOP = set("the is and my what which how does do why can of for with are on this that machine machines embroidery part parts need want show please tell about hai ka ke ki kya mein".split())
ALIASES = dict(dhaga="thread", dhagga="thread", sui="needle", firki="bobbin",
               toot="break", tootna="break", breaking="break", breaks="break",
               skipping="skip", skipped="skip", stitches="stitch", stitching="stitch")


def tokens(text):
    text = re.sub(r'\b(ba+r)[ -]+ba+r\b', 'keeps', text.lower())
    for word in re.findall('[a-z0-9]+', text):
        if len(word) > 1 and word not in STOP:
            yield ALIASES.get(word, word.removesuffix('s'))


class Index:
    def __init__(self, rows, fields):
        self.docs = []
        df = Counter()
        for row in rows:
            title, *other = (row.get(k) or '' for k in fields)
            heading = set(tokens(title))
            counts = Counter(tokens(' '.join([title, *other])))
            df.update(counts.keys())
            self.docs.append((row, heading, counts))
        self.idf = {t: math.log((len(rows)+1)/(n+0.5)) for t, n in df.items()}
        self.avg = sum(c.total() for _, _, c in self.docs) / len(rows)

    def search(self, query, limit):
        terms = set(tokens(query))
        ranked = []
        for row, heading, counts in self.docs:
            length = 0.3 + 0.9 * counts.total() / self.avg
            score = sum(self.idf[t] * (counts[t]*2.2/(counts[t]+length) + 2*(t in heading))
                        for t in terms if t in counts)
            if score:
                ranked.append((score, row))
        ranked.sort(key=lambda item: -item[0])
        return [row for score, row in ranked[:limit] if score >= ranked[0][0]*0.22]
