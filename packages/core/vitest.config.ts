import {defineConfig} from 'vitest/config';

export default defineConfig({
    test: {
        environment: 'jsdom',
        globals: true,
        coverage: {
            include: ['src/**'],
            // The lcov paths are relative to the root of the repository, which is what the coverage report expects
            reporter: ['text-summary', 'html', ['lcovonly', {projectRoot: '../..'}]]
        }
    }
});
