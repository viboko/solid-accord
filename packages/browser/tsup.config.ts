import {defineConfig} from 'tsup';

export default defineConfig({
    entry: ['src/index.ts'],
    // ESM for bundlers, CommonJS for Node tooling such as Jest.
    format: ['esm', 'cjs'],
    clean: true,
    target: 'es2020'
});
