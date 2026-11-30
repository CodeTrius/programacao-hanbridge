// Optional network smoke test. Only synthetic phrases are transmitted.
const {Translator} = require('../extension/translator.js');
const assert = require('node:assert/strict');
let requests=0;
const translator=new Translator({fetchImpl:(...args)=>{requests++;return fetch(...args);}});
const inputs=['我喜欢这个视频。','这个评论很有意思。','谢谢你的分享。','這是一個測試。','我想学习中文。','今天天气很好。'];
(async()=>{
  const outputs=await Promise.all(inputs.map(text=>translator.translate(text)));
  assert.equal(requests,1,'The service must preserve batch boundaries without individual retries');
  assert.equal(translator.batchingEnabled,true);
  assert.ok(outputs.every(text=>text.length&&!text.includes('[HB')));
  assert.ok(outputs[4].includes('Chinese'));
  const report={syntheticPhrases:inputs.length,requests,batchingEnabled:translator.batchingEnabled,outputs};
  require('node:fs').writeFileSync(require('node:path').join(__dirname,'../test-results/live-batch.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
})().catch(error=>{console.error(error);process.exitCode=1;});
