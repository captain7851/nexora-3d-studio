// NEXORA G2-K P4: quota messages show a retry time only when the provider gave one.  node tests/quota-message.mjs
import { quotaText, imageTo3DAny } from '../nx-gen.js';
let pass = 0, fail = 0; const t = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? ': ' + d : '')); };
const real = 'You have exceeded your ZeroGPU quota (60s requested vs. 89s left). Try again in 0:09:12. Authenticate with a Hugging Face token for more quota';
t('real Hugging Face message: retry time taken from the provider', /try again in 0:09:12\./.test(quotaText(real)), quotaText(real));
t('no time given: says "try again later", no invented time', /try again later\.$/.test(quotaText('ZeroGPU quota exceeded')) && !/\d:\d\d/.test(quotaText('ZeroGPU quota exceeded')));
t('it is marked as the provider\'s limit, not a NEXORA error', /not a NEXORA error/.test(quotaText(real)));
t('no daily numbers or remaining quota are claimed', !/per day|left today|\bremaining\b|models a day/i.test(quotaText(real) + quotaText('')));
// after a quota refusal no other engine is tried (they share the same free quota)
const calls = []; const quotaMsg = JSON.stringify({ msg: 'You have exceeded your ZeroGPU quota (60s requested vs. 0s left). Try again in 1:00:00' });
const fakeFetch = async (url, o = {}) => { calls.push(url); if (/\/config$/.test(url)) return new Response(JSON.stringify({ dependencies: [{ api_name: 'requires_bg_remove', id: 0 }, { api_name: 'run_button', id: 1 }, { api_name: 'start_session', id: 2 }, { api_name: 'run_segmentation', id: 3 }], api_prefix: '' }), { status: 200 });
  if (/queue\/join/.test(url)) return new Response(JSON.stringify({ event_id: 'e1' }), { status: 200 });
  if (/queue\/data/.test(url)) return new Response('data: ' + JSON.stringify({ msg: 'process_completed', event_id: 'e1', success: false, output: { error: 'You have exceeded your ZeroGPU quota (60s requested vs. 0s left). Try again in 1:00:00' } }) + '\n\n', { status: 200 });
  return new Response('{}', { status: 404 }); };
let err = ''; try { await imageTo3DAny({ url: 'https://example.com/x.png' }, { kind: 'hf', token: '', spaces: {}, fetch: fakeFetch }, ['sf3d', 'triposg', 'trellis'], {}); } catch (e) { err = e.message; }
t('after a quota refusal the next engines are not tried', calls.every(u => /stable-fast-3d/.test(u)) && calls.length > 0, `${calls.length} calls, all to SF3D: ${calls.every(u => /stable-fast-3d/.test(u))}`);
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
