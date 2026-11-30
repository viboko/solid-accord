import {defineConfig} from 'tsup';

export default defineConfig({
    entry: ['src/index.ts', 'src/check.ts'],
    // ESM for bundlers, CommonJS for Node tooling such as Jest. The Turtle files are copied as they are, for `check` to
    // read and for anyone to publish or load.
    format: ['esm', 'cjs'],
    clean: true,
    shims: true,
    target: 'es2020'
});
