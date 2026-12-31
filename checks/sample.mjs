// The invented sample figures, as they would be on a given day.
import { runnerImport } from 'vite';
export const sampleFor = async today => (await runnerImport('./src/data/sample.ts', { logLevel: 'error' })).module.sampleState(today);
