import {defineConfig} from 'tsup';

export default defineConfig({
    entry: ['src/client-id.ts', 'src/vite.ts'],
    // ESM for bundlers, CommonJS for Node tooling such as a webpack config or Jest.
    format: ['esm', 'cjs'],
    clean: true,
    target: 'es2020'
});
