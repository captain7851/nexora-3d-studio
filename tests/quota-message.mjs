// NEXORA G2-K P4: quota messages show a retry time only when the provider gave one.  node tests/quota-message.mjs
import { quotaText } from '../nx-gen.js';
let pass = 0, fail = 0; const t = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? ': ' + d : '')); };
const real = 'You have exceeded your ZeroGPU quota (60s requested vs. 89s left). Try again in 0:09:12. Authenticate with a Hugging Face token for more quota';
t('real Hugging Face message: retry time taken from the provider', /try again in 0:09:12\./.test(quotaText(real)), quotaText(real));
t('no time given: says "try again later", no invented time', /try again later\.$/.test(quotaText('ZeroGPU quota exceeded')) && !/\d:\d\d/.test(quotaText('ZeroGPU quota exceeded')));
t('it is marked as the provider\'s limit, not a NEXORA error', /not a NEXORA error/.test(quotaText(real)));
t('no daily numbers or remaining quota are claimed', !/per day|left today|\bremaining\b|models a day/i.test(quotaText(real) + quotaText('')));
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
