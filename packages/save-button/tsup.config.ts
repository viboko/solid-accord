import {defineConfig} from 'tsup';

export default defineConfig({
    entry: ['src/index.ts'],
    // ESM for bundlers, CommonJS for Node tooling such as Jest. The stylesheet is copied as it is, for the app to import.
    format: ['esm', 'cjs'],
    clean: true,
    target: 'es2020'
});
