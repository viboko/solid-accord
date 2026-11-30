// ESLint here checks only what Biome can't: the syntax of the packages' doc
// comments, with the TSDoc rule, and a blank line before each doc comment, so
// it's plain which member a comment belongs to. Biome does the rest of the
// linting.
import stylistic from '@stylistic/eslint-plugin';
import tsParser from '@typescript-eslint/parser';
import tsdoc from 'eslint-plugin-tsdoc';

export default [
    {
        files: ['packages/*/src/**/*.ts'],
        languageOptions: {parser: tsParser},
        plugins: {tsdoc},
        rules: {'tsdoc/syntax': 'error'},
    },
    {
        files: ['packages/*/src/**/*.ts', 'packages/*/test/**/*.ts'],
        languageOptions: {parser: tsParser},
        plugins: {'@stylistic': stylistic},
        rules: {
            '@stylistic/lines-around-comment': ['error', {
                beforeBlockComment: true,
                allowBlockStart: true,
                allowObjectStart: true,
                allowArrayStart: true,
                allowClassStart: true,
                allowInterfaceStart: true,
                allowTypeStart: true,
                allowEnumStart: true,
                allowModuleStart: true,
            }],
        },
    },
];
