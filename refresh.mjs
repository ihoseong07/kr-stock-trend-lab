import {writeFile} from 'node:fs/promises';
import worker from './strategy-worker.mjs';
const response=await worker.fetch(new Request('https://example.com/scan'));
const data=await response.json();
if(!response.ok || data.verified<90)throw Error(data.error ?? 'Too few verified symbols');
await writeFile(new URL('./site/scan.json',import.meta.url),JSON.stringify(data));
