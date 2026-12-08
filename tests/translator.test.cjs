const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Translator, splitText, parseResponse } = require('../extension/translator.js');
const response = text => ({ ok: true, json: async () => [[[text]]] });

test('preserves Unicode and every character when splitting long text', () => {
  const input = ('你好。𠀀😀世界！\n').repeat(700);
  const parts = splitText(input);
  assert.equal(parts.join(''), input);
  assert.ok(parts.every(part => Array.from(part).length <= 900));
  assert.ok(parts.every(part => !/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/.test(part)));
});
test('forces Chinese to English, omits cookies and referrer, deduplicates requests', async () => {
  let calls = 0;
  const t = new Translator({ delay: 0, fetchImpl: async (url, options) => {
    calls++;
    const parsed = new URL(url);
    assert.equal(parsed.origin, 'https://translate.googleapis.com');
    assert.equal(parsed.searchParams.get('sl'), 'zh-CN');
    assert.equal(parsed.searchParams.get('tl'), 'en');
    assert.equal(parsed.searchParams.get('q'), '学习');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.referrerPolicy, 'no-referrer');
    return response('study');
  }});
  assert.deepEqual(await Promise.all([t.translate('学习'), t.translate('学习')]), ['study', 'study']);
  assert.equal(await t.translate('学习'), 'study');
  assert.equal(calls, 1);
  await t.translate('学习', { fresh: true });
  assert.equal(calls, 2);
});
test('non-Chinese content does not leave the browser', async () => {
  const t = new Translator({ fetchImpl: () => { throw new Error('must not request'); }});
  assert.equal(await t.translate('English <script>'), 'English <script>');
});
test('reports rate limits, malformed data and network failures', async () => {
  for (const [fetchImpl, code] of [
    [async () => ({ ok: false, status: 429 }), 'HTTP_429'],
    [async () => ({ ok: false, status: 403 }), 'HTTP_403'],
    [async () => ({ ok: false, status: 503 }), 'HTTP_503'],
    [async () => ({ ok: true, json: async () => ({ wrong: true }) }), 'RESPONSE'],
    [async () => response(''), 'EMPTY'],
    [async () => { throw new TypeError('Failed to fetch'); }, 'NETWORK']
  ]) {
    const t = new Translator({ fetchImpl, delay: 0 });
    await assert.rejects(t.translate('你好'), error => error.code === code);
  }
});
test('timeout aborts the request and produces an actionable error', async () => {
  const t = new Translator({ timeout: 10, delay: 0, fetchImpl: (_url, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('aborted')));
  }) });
  await assert.rejects(t.translate('你好'), error => error.code === 'TIMEOUT');
});
test('limits concurrent network requests to three, even with many batches queued', async () => {
  let active = 0, max = 0;
  const t = new Translator({ delay: 0, fetchImpl: async url => {
    active++; max = Math.max(max, active);
    await new Promise(r => setTimeout(r, 8)); active--;
    return response(new URL(url).searchParams.get('q').replaceAll('你好', 'hello'));
  }});
  await Promise.all(Array.from({ length: 48 }, (_, i) => t.translate('你好' + i)));
  assert.equal(max, 3);
});
test('unchanged names are successful, cached results, not fatal page errors', async () => {
  let calls = 0;
  const t = new Translator({ delay: 0, fetchImpl: async () => { calls++; return response('龘'); }});
  assert.equal(await t.translate('龘'), '龘');
  assert.equal(await t.translate('龘'), '龘');
  assert.equal(calls, 1);
});
test('batches distinct comments into one request and maps results without mixing them', async () => {
  let calls = 0;
  const t = new Translator({ delay: 0, fetchImpl: async url => {
    calls++;
    return response(new URL(url).searchParams.get('q').replaceAll('评论', 'Comment'));
  }});
  const inputs = Array.from({length: 12}, (_, i) => `评论${i}。`);
  assert.deepEqual(await Promise.all(inputs.map(text => t.translate(text))), inputs.map(text => text.replace('评论', 'Comment')));
  assert.equal(calls, 1);
});
test('altered or reordered batch markers cause bounded individual retries, never misassigned text', async () => {
  for (const mode of ['missing', 'reversed', 'duplicated', 'empty']) {
    let calls = 0, active = 0, max = 0;
    const t = new Translator({ delay: 0, batchWindow: 0, fetchImpl: async url => {
      calls++; active++; max = Math.max(max, active);
      await new Promise(r => setTimeout(r, 5)); active--;
      const q = new URL(url).searchParams.get('q');
      if (q.includes('[HB')) {
        if (mode === 'missing') return response('unusable response');
        if (mode === 'reversed') return response(q.split('\n').reverse().join('\n'));
        if (mode === 'duplicated') return response(q + q);
        return response(q.replace(/评论\d+。/g, ''));
      }
      return response(q.replace('评论', 'Comment'));
    }});
    const inputs = Array.from({length: 5}, (_, i) => `评论${i}。`);
    assert.deepEqual(await Promise.all(inputs.map(text => t.translate(text))), inputs.map(text => text.replace('评论', 'Comment')));
    assert.equal(calls, 6);
    assert.ok(max <= 3);
    assert.equal(t.batchingEnabled, false);
  }
});
test('unchanged and translated items can coexist in the same batch', async () => {
  const t = new Translator({ delay: 0, fetchImpl: async url => response(new URL(url).searchParams.get('q').replace('你好', 'hello')) });
  assert.deepEqual(await Promise.all(['龘', '你好'].map(x => t.translate(x))), ['龘', 'hello']);
});
test('failed requests can be retried and oversized or empty requests are rejected', async () => {
  let calls = 0;
  const t = new Translator({ delay: 0, fetchImpl: async () => {
    if (!calls++) throw new Error('offline'); return response('hello');
  }});
  await assert.rejects(t.translate('你好'));
  assert.equal(await t.translate('你好'), 'hello');
  await assert.rejects(t.translate('你'.repeat(50001)), e => e.code === 'TOO_LONG');
  await assert.rejects(t.translate(' '), e => e.code === 'INPUT');
});
test('translation output remains plain text, including any markup', () => {
  assert.equal(parseResponse([[['<img src=x onerror=alert(1)>'], [' hello']]]), '<img src=x onerror=alert(1)> hello');
});

test('splitText rejects invalid limits and accepts one Unicode code point', () => {
  for (const limit of [NaN, Infinity, 0, -1, 1.5]) assert.throws(() => splitText('你好', limit), RangeError);
  assert.deepEqual(splitText('你𠀀😀', 1), ['你','𠀀','😀']);
});
