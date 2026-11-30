// Controlled latency benchmark: simulated provider, synthetic short comments.
const { Translator } = require('../extension/translator.js');
const assert = require('node:assert/strict');
const inputs = Array.from({length: 36}, (_, i) => `这是第${i}条评论。我喜欢这个视频。`);
const delay = ms => new Promise(r => setTimeout(r, ms));
async function measure({batching, workers, pause}) {
  let requests = 0, cursor = 0;
  const translator = new Translator({delay: pause, fetchImpl: async url => {
    requests++; await delay(120);
    return {ok:true,json:async()=>[[[new URL(url).searchParams.get('q').replace(/这是第(\d+)条评论。我喜欢这个视频。/g, 'Comment $1. I like this video.')]]]};
  }});
  translator.batchingEnabled = batching;
  // v0.1 page sent two concurrent fragments; v0.2 feeds twelve into the batching queue.
  const start = performance.now();
  await Promise.all(Array.from({length: workers}, async () => {
    while (cursor < inputs.length) {
      const i = cursor++;
      assert.equal(await translator.translate(inputs[i]), `Comment ${i}. I like this video.`);
    }
  }));
  return {requests, milliseconds: Math.round(performance.now() - start)};
}
(async () => {
  const oldPattern = await measure({batching:false, workers:2, pause:180});
  const newPattern = await measure({batching:true, workers:12, pause:60});
  assert.ok(newPattern.requests <= 6);
  assert.ok(newPattern.milliseconds < oldPattern.milliseconds);
  const result = {type:'simulated-network', comments:inputs.length, latencyPerRequestMs:120, oldPattern, newPattern};
  require('node:fs').writeFileSync(require('node:path').join(__dirname,'../test-results/batching-benchmark.json'), JSON.stringify(result,null,2));
  console.log(JSON.stringify(result,null,2));
})();
