/* Translation data is untrusted: return plain strings, never HTML or executable code. */
(() => {
  "use strict";
  const HAN = /\p{Script=Han}/u;
  const MAX_TEXT = 50000;
  const MAX_BATCH_CHARS = 900;
  const MAX_BATCH_ITEMS = 12;
  class TranslationError extends Error {
    constructor(code, message) { super(message); this.name = "TranslationError"; this.code = code; }
  }
  function splitText(text, limit = 900) {
    if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError("Invalid split limit");
    const chars = Array.from(text);
    const result = [];
    for (let start = 0; start < chars.length;) {
      let end = Math.min(start + limit, chars.length);
      if (end < chars.length) {
        for (let i = end - 1; i > start + limit * 0.6; i--) {
          if (/[。！？.!?\n]/u.test(chars[i])) { end = i + 1; break; }
        }
      }
      result.push(chars.slice(start, end).join(""));
      start = end;
    }
    return result;
  }
  function parseResponse(data) {
    if (!Array.isArray(data) || !Array.isArray(data[0])) {
      throw new TranslationError("RESPONSE", "O serviço retornou um formato inesperado. Tente novamente mais tarde.");
    }
    const result = data[0].filter(Array.isArray).map(row => typeof row[0] === "string" ? row[0] : "").join("").trim();
    if (!result) throw new TranslationError("EMPTY", "O serviço respondeu sem uma tradução.");
    return result;
  }
  class Translator {
    constructor({ fetchImpl = (...args) => fetch(...args), timeout = 18000, delay = 60, batchWindow = 20 } = {}) {
      this.fetchImpl = fetchImpl; this.timeout = timeout; this.delay = delay;
      this.cache = new Map(); this.pending = new Map(); this.queue = []; this.active = 0;
      this.batchWindow = batchWindow; this.flushTimer = null; this.batchingEnabled = true;
    }
    schedule(text) {
      if (this.queue.length > 100) return Promise.reject(new TranslationError("BUSY", "Há muitas traduções em andamento. Aguarde e tente novamente."));
      return new Promise((resolve, reject) => {
        this.queue.push({ text, resolve, reject });
        if (this.flushTimer === null) this.flushTimer = setTimeout(() => { this.flushTimer = null; this.drain(); }, this.batchWindow);
      });
    }
    drain() {
      while (this.active < 3 && this.queue.length) {
        const jobs = [this.queue.shift()];
        let size = Array.from(jobs[0].text).length + 60;
        while (this.batchingEnabled && this.queue.length && jobs.length < MAX_BATCH_ITEMS) {
          const nextSize = Array.from(this.queue[0].text).length + 35;
          if (size + nextSize > MAX_BATCH_CHARS) break;
          size += nextSize; jobs.push(this.queue.shift());
        }
        this.active++;
        this.requestGroup(jobs.map(job => job.text)).then(
          values => jobs.forEach((job, index) => job.resolve(values[index])),
          error => {
            if (error.code === "BATCH_FORMAT") {
              // Never guess boundaries: retry separately if the provider altered a marker.
              this.batchingEnabled = false; this.queue.unshift(...jobs);
            } else jobs.forEach(job => job.reject(error));
          }
        ).finally(() => {
          setTimeout(() => { this.active--; this.drain(); }, this.delay);
        });
      }
    }
    async requestGroup(texts) {
      if (texts.length === 1) return [await this.request(texts[0])];
      const nonce = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
      const markers = texts.map((_, i) => `[HB${nonce}_${i}]`);
      markers.push(`[HB${nonce}_END]`);
      const input = texts.map((text, i) => `${markers[i]}\n${text}`).join("\n") + `\n${markers.at(-1)}`;
      const output = await this.request(input);
      const matches = [...output.matchAll(new RegExp(`\\[HB${nonce}_(?:\\d+|END)\\]`, "g"))];
      if (matches.length !== markers.length || output.slice(0, matches[0]?.index).trim() ||
          matches.some((match, i) => match[0] !== markers[i]) ||
          output.slice(matches.at(-1).index + markers.at(-1).length).trim()) {
        throw new TranslationError("BATCH_FORMAT", "O serviço alterou os separadores do lote.");
      }
      const values = texts.map((_, i) => output.slice(matches[i].index + markers[i].length, matches[i + 1].index).trim());
      if (values.some(value => !value)) throw new TranslationError("BATCH_FORMAT", "O serviço omitiu um trecho do lote.");
      return values;
    }
    async request(text) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeout);
      try {
        const url = new URL("https://translate.googleapis.com/translate_a/single");
        url.search = new URLSearchParams({ client: "gtx", sl: "zh-CN", tl: "en", dt: "t", q: text }).toString();
        const response = await this.fetchImpl(url.href, { signal: controller.signal, credentials: "omit", referrerPolicy: "no-referrer" });
        if (!response.ok) {
          const message = response.status === 429 ? "O Google limitou as consultas (HTTP 429). Aguarde alguns minutos antes de tentar novamente."
            : response.status === 403 ? "O Google recusou a conexão (HTTP 403). O serviço pode estar bloqueado nesta rede."
            : `O serviço de tradução retornou HTTP ${response.status}. Tente novamente mais tarde.`;
          throw new TranslationError(`HTTP_${response.status}`, message);
        }
        let data;
        try { data = await response.json(); }
        catch (error) {
          if (controller.signal.aborted) throw error;
          throw new TranslationError("RESPONSE", "O serviço não retornou uma resposta de tradução válida.");
        }
        return parseResponse(data);
      } catch (error) {
        if (error instanceof TranslationError) throw error;
        if (controller.signal.aborted) throw new TranslationError("TIMEOUT", "O serviço demorou demais para responder. Confira a conexão e tente novamente.");
        throw new TranslationError("NETWORK", "Não foi possível acessar o serviço. Confira a internet, VPN, bloqueadores e a permissão de acesso a translate.googleapis.com.");
      } finally { clearTimeout(timer); }
    }
    async translate(text, { fresh = false } = {}) {
      if (typeof text !== "string" || !text.trim()) throw new TranslationError("INPUT", "Selecione ou cole um texto em chinês.");
      if (text.length > MAX_TEXT) throw new TranslationError("TOO_LONG", "O trecho é muito longo. Selecione uma parte menor do texto.");
      if (!HAN.test(text)) return text;
      if (!fresh && this.cache.has(text)) return this.cache.get(text);
      if (!fresh && this.pending.has(text)) return this.pending.get(text);
      const work = (async () => {
        const parts = [];
        for (const chunk of splitText(text)) {
          parts.push(HAN.test(chunk) ? await this.schedule(chunk) : chunk);
        }
        const output = parts.join(" ").trim();
        // Proper names and short terms may legitimately be returned unchanged.
        this.cache.set(text, output);
        while (this.cache.size > 800) this.cache.delete(this.cache.keys().next().value);
        return output;
      })();
      if (!fresh) this.pending.set(text, work);
      try { return await work; }
      finally { if (this.pending.get(text) === work) this.pending.delete(text); }
    }
  }
  globalThis.HanBridgeTranslate = { Translator, TranslationError, splitText, parseResponse, HAN };
  if (typeof module !== "undefined") module.exports = globalThis.HanBridgeTranslate;
})();
