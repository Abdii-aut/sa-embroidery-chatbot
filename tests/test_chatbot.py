"""Run: python -m unittest discover tests     (needs: pip install httpx)
The AI answers here are pretend. These tests prove that the code runs, not that the AI is right."""
import json
import os
import re
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from fastapi.testclient import TestClient

from backend import main as M
from backend import part_finder as F

client = TestClient(M.app)
HOME = {'origin': 'https://saembroidery.com'}
JPEG = '/9j/AAAA'
HOOK = {'status': 'part', 'type': 'Bobbin case', 'certainty': 'high', 'couldBe': ['Rotary hook'], 'category': 'Hook and bobbin', 'seen': 'A round metal case.',
        'readText': [], 'does': 'It holds the bobbin.', 'where': 'In the hook.', 'madeOf': ['Latch'], 'wear': ['Burred edges'],
        'matches': [{'id': 'S31', 'why': 'Same case'}, {'id': 'M4', 'why': 'machine'}, {'id': 'XX', 'why': ''}], 'next': ''}


class Answer:
    def __init__(self, text, status=200):
        self.status_code, self.text = status, 'x'
        self.data = {'candidates': [{'content': {'parts': [{'text': text}]}}]} if status == 200 else {'error': {'message': 'secret detail'}}

    def json(self):
        return self.data


class Chat(unittest.TestCase):
    def setUp(self):
        F.reset_limits()
        self.sent, self.ai, self.groq = [], 'I do not know.\nNOTES: none', None
        env = {'GEMINI_API_KEY': 'test-key', 'GEMINI_WAIT': '0', 'GEMINI_PLAN': 'free', 'KV_REST_API_URL': '', 'UPSTASH_REDIS_REST_URL': '', 'VISITOR_DAILY_LIMIT': '20', 'SITE_DAILY_LIMIT': '400'}
        for p in (patch.dict(os.environ, env), patch.object(F, '_send', self.fake), patch.object(M, 'GROQ_API_KEY', ''),
                  patch.object(M, 'groq_call', lambda *a, **k: self.groq), patch.object(M.rate_limiter, 'burst_limit', 999), patch.object(M.rate_limiter, 'rpm', 999)):
            p.start()
            self.addCleanup(p.stop)

    def fake(self, model, body):
        self.sent.append(body)
        a = self.ai
        return a if isinstance(a, Answer) else Answer(a if isinstance(a, str) else json.dumps(a))

    def say(self, message='', status=200, headers=None, **more):
        r = client.post('/chat', json={'message': message, **more}, headers={**HOME, **(headers or {})})
        self.assertEqual(r.status_code, status, r.text)
        return r.json()

    def test_typed_number_is_decided_by_code(self):
        d = self.say('QK230451')
        self.assertEqual(d['result']['label'], 'Number matches our list')
        self.assertTrue(d['quote']['sure'])
        d = self.say('XC7206001')
        self.assertTrue(d['result']['label'] in ('Number matches our list', 'Number not confirmed'))
        self.ai = 'yes, it matches ZZZ99999'
        n = len(self.sent)
        d = self.say('ZZZ99999')
        self.assertIn(F.NOT_SURE, d['answer'])
        self.assertEqual(len(self.sent), n)

    def test_unconfirmed_number_is_never_sure(self):
        p = next(p for p in F.PARTS if p.get('no') and not p.get('ok') and F.exact(p['no']) and not F.exact(p['no'])[0].get('ok'))
        d = self.say(p['no'])
        self.assertEqual(d['result']['label'], 'Number not confirmed')
        self.assertFalse(d['quote']['sure'])

    def test_photo_is_only_a_possible_match(self):
        for read in ([], ['QK230451']):
            self.ai = {**HOOK, 'readText': read}
            d = self.say(images=[JPEG])
            self.assertEqual(d['result']['label'], 'Possible match')
            self.assertTrue(all(c['tag'] == 'Possible match' and not c['sure'] and c['id'][0] != 'M' for c in d['result']['cards']))
            self.assertFalse(d['quote']['sure'])

    def test_photo_that_disagrees_with_the_typed_number(self):
        self.ai = {**HOOK, 'category': 'Needles'}
        d = self.say('QK230451', images=[JPEG])
        self.assertIn('do not agree', d['result']['clash'])
        self.assertFalse(d['quote']['sure'] or any(c['sure'] for c in d['result']['cards']))

    def test_strange_ai_answers_do_not_break_the_chat(self):
        for a in ({**HOOK, 'matches': 'x', 'couldBe': None, 'readText': 5, 'does': {}, 'wear': [1, None]}, {'status': 'not_a_part'}, {'status': 'unclear_photo', 'matches': [None, {'id': 3}]}):
            self.ai = a
            self.say(images=[JPEG])
        self.ai = 'no json'
        self.assertNotIn('Traceback', self.say(images=[JPEG], status=502)['detail'])

    def test_photo_question_is_asked_next(self):
        self.ai = HOOK
        d = self.say('why does it break the thread?', images=[JPEG])
        self.assertTrue(d['follow'])
        self.ai = 'A burred edge can cut thread.\nNOTES: K64'
        d = self.say('why does it break the thread?', follow=True, shown=d['shown'], earlier_images=[JPEG])
        self.assertNotIn('NOTES', d['answer'])
        self.assertIn('inlineData', json.dumps(self.sent[-1]))

    def test_no_price_stock_or_delivery(self):
        for q in ('price of QK230451?', 'iska rate kya hai', 'I need a wholesale quote', 'delivery time to Dubai?', 'is it in stock'):
            d = self.say(q)
            self.assertTrue(d['form'], q)
        self.assertEqual(self.sent, [])
        self.ai = 'It costs $12 and DHL brings it in 3-5 days.\nNOTES: none'
        self.assertNotRegex(self.say('why is the hook so loud?')['answer'], r'\$|DHL')
        for q in ('Show top selling products', 'Show rotary hooks'):
            for p in self.say(q)['products']:
                self.assertFalse({'price', 'price_amount', 'stock'} & set(p))
        self.assertFalse(any(k in p for p in M.PRODUCTS for k in M.PRICE_KEYS))

    def test_own_hook_never_gets_koban_machines(self):
        self.ai = 'It fits Tajima and Barudan.\nNOTES: K55'
        self.assertEqual(self.say('khs12 ryp kis machine mein lagta hai?')['answer'], F.OUR_HOOK)

    def test_groq_answers_are_checked_too(self):
        with patch.object(M, 'GROQ_API_KEY', 'x'):
            self.groq = 'We have it for $5.00, in stock.'
            self.assertNotIn('$', self.say('I need a bobbin winder tyre')['answer'])
            self.groq = 'Use part AB1234567.'
            self.assertIn('AB1234567', ' '.join(self.say('I need a bobbin winder tyre')['warnings']))

    def test_links_and_bold_marks_are_not_part_numbers(self):
        with patch.object(M, 'GROQ_API_KEY', 'x'):
            self.groq = 'See **050210020000** or https://wa.me/923167937030.'
            self.assertNotIn('Not in our own', ' '.join(self.say('I need a bobbin winder tyre')['warnings']))
            self.groq = 'Use **AB1234567**.'
            self.assertIn('AB1234567', ' '.join(self.say('I need a bobbin winder tyre')['warnings']))
            self.groq = None  # Groq is at its limit: Gemini answers
            self.assertEqual(self.say('I need a bobbin winder tyre')['answer'], 'I do not know.')

    def test_other_topics_and_toyota(self):
        self.assertEqual(self.say('what is python')['intent'], 'off_topic')
        self.assertNotEqual(self.say('why does my toyota embroidery machine skip stitches')['intent'], 'off_topic')
        self.assertEqual(self.say('hello')['intent'], 'greeting')

    def test_find_my_part_does_not_promise_an_exact_part(self):
        self.assertIn('Possible match', self.say('find my part')['answer'])

    def test_lm9(self):
        self.assertEqual(self.say('LM9')['result']['cards'][0]['name'], 'Pressure Foot Cam LM9')
        self.assertFalse([p['name'] for p in M.PRODUCTS if 'LM6' in p['name']])

    def test_limits_country_and_origin(self):
        self.ai = HOOK
        with patch.dict(os.environ, {'VISITOR_DAILY_LIMIT': '2'}):
            self.say(images=[JPEG]); self.say(images=[JPEG])
            self.assertIn('limit', self.say(images=[JPEG], status=429)['detail'])
        self.assertEqual(self.say(images=[JPEG], status=403, headers={'cf-ipcountry': 'DE'})['code'], 'region')
        self.say('hi', headers={'cf-ipcountry': 'DE'})
        self.say('hi', status=403, headers={'origin': 'https://other.example'})
        self.assertEqual(client.post('/chat', json={'message': 'hi'}).status_code, 403)
        n = len(self.sent)
        self.say(images=['iVBORw0KGgo='], status=400)
        self.say(images=[JPEG] * 4, status=422)
        self.assertEqual(self.say('x', status=413, headers={'content-length': '9999999'})['detail'], 'The photos are too big. Try fewer photos.')
        self.assertEqual(len(self.sent), n)

    def test_errors_do_not_leak(self):
        for status in (400, 403, 429, 500, 503):
            self.ai = Answer('', status)
            r = client.post('/chat', json={'images': [JPEG]}, headers=HOME)
            self.assertGreaterEqual(r.status_code, 429)
            self.assertNotIn('secret', r.text); self.assertNotIn('test-key', r.text)
        with patch.dict(os.environ, {'GEMINI_API_KEY': ''}):
            self.assertEqual(self.say(images=[JPEG], status=503)['code'], 'not_set_up')

    def test_public_files_hold_no_private_data(self):
        text = ''.join((ROOT / f).read_text(encoding='utf8') for f in ('data/parts.json', 'data/notes.json', 'data/machines.json', 'frontend/widget.js', 'backend/part_finder.py', 'backend/main.py', '.env.example', 'README.md'))
        self.assertIsNone(re.search(r'AIza[\w-]{20,}|AQ\.[\w-]{20,}|gsk_(?!your)\w{20,}', text))
        links = set(re.findall(r'https?://([\w.-]+)', ''.join((ROOT / f'data/{f}.json').read_text(encoding='utf8') for f in ('parts', 'notes', 'machines'))))
        self.assertLessEqual(links, {'saembroidery.com'})
        self.assertFalse((ROOT / 'sources.json').exists())

    def test_home_page_tells_the_true_numbers(self):
        page = client.get('/').text
        self.assertNotIn('{{BASE}}', page)
        for n, what in ((len(F.PARTS), 'parts'), (sum(bool(p.get('ok')) for p in F.PARTS), 'numbers'), (len(F.NOTES), 'checked notes')):
            self.assertIn(f'<b>{n} {what}</b>', page)
        for path in set(re.findall(r'(?:src|href)="(/[^"#]+)"', page)):
            self.assertEqual(client.get(path).status_code, 200, path)

    def test_grounding_filters_citations_and_limits_context(self):
        self.ai = 'Check the Toyota manual.\nNOTES: K2, K9999'
        result = self.say('What is the hook timing on Toyota ESP9000?')
        self.assertEqual(result['sources'], [F.NOTES[1]['title']])
        prompt = json.dumps(self.sent[-1])
        self.assertIn('Toyota ESP9000', prompt)
        self.assertNotIn('QK230451', prompt)
        self.assertLess(len(prompt), 18000)

    def test_roman_urdu_repeated_breakage(self):
        first = F.NOTE_INDEX.search('Meri machine ka dhaga bar bar toot raha hai', 1)
        self.assertIn('Thread keeps breaking', first[0]['title'])

    def test_photo_timeout_switches_models(self):
        with patch.dict(os.environ, {'GEMINI_MODEL':'primary','GEMINI_BACKUP_MODEL':'backup'}), patch.object(
                F, '_send', side_effect=[F.requests.Timeout(), Answer(json.dumps(HOOK))]) as send:
            self.assertEqual(self.say(images=[JPEG])['result']['label'], 'Possible match')
            self.assertEqual([c.args[0] for c in send.call_args_list], ['primary','backup'])

    def test_fast_busy_retry_recovers(self):
        with patch.object(F.time, 'sleep'), patch.object(F, '_send', side_effect=[
                Answer('', 503), Answer(json.dumps(HOOK))]) as send:
            self.assertEqual(self.say(images=[JPEG])['result']['label'], 'Possible match')
            self.assertEqual(send.call_args_list[0], send.call_args_list[1])

    def test_vision_failover_and_exhaustion(self):
        with patch.object(M, 'GROQ_API_KEY', 'test-key'), patch.object(F.time, 'sleep'), patch.object(
                F.requests, 'post') as backup:
            self.ai = Answer('', 503)
            backup.return_value.json.return_value = {'choices':[{'message':{'content':json.dumps(HOOK)}}]}
            result = self.say(images=[JPEG])
            self.assertEqual(len(self.sent), 3)
            self.assertEqual(backup.call_count, 1)
            self.assertEqual(result['result']['label'], 'Possible match')
            self.assertFalse(result['quote']['sure'])
            backup.side_effect = F.requests.Timeout()
            self.assertEqual(self.say(images=[JPEG], status=503)['code'], 'ai_busy')
            self.say(images=['invalid'], status=400)
            self.assertEqual(backup.call_count, 2)

    def test_count(self):
        self.assertEqual(client.post('/event', json={'name': 'quote'}, headers=HOME).json(), {'ok': True})
        self.assertEqual(client.post('/event', json={'name': 'x'}, headers=HOME).status_code, 400)


if __name__ == '__main__':
    unittest.main()
