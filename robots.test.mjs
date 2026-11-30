import assert from 'node:assert/strict'; import { blocksAll } from './audit.mjs';
assert.equal(blocksAll('User-agent: *\nDisallow: /'), true);
assert.equal(blocksAll('User-agent: *\nDisallow: /admin\n\nUser-agent: BadBot\nDisallow: /'), false);
assert.equal(blocksAll('User-agent: BadBot\nUser-agent: *\nDisallow: /'), true);
assert.equal(blocksAll('User-agent: GPTBot\nDisallow: /\nUser-agent: *\nAllow: /'), false);
console.log('robots ok');
