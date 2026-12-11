import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import vue from 'eslint-plugin-vue'

// 旧的 HTML 模板规则对 pug 模板不适用，由 vue-eslint-parser-template-tokenizer-pug 接管模板解析。
const pugIncompatibleVueRules = {
  'vue/html-self-closing': 'off',
  'vue/html-end-tags': 'off',
  'vue/html-indent': 'off',
  'vue/max-attributes-per-line': 'off',
  'vue/multiline-html-element-content-newline': 'off',
  'vue/singleline-html-element-content-newline': 'off',
  'vue/multi-word-component-names': 'off',
  'vue/use-v-on-exact': 'off',
  'vue/component-definition-name-casing': 'off',
}

const nodeBuiltinModules = [
  'assert', 'async_hooks', 'buffer', 'child_process', 'cluster', 'console',
  'constants', 'crypto', 'dgram', 'diagnostics_channel', 'dns', 'domain',
  'events', 'fs', 'http', 'http2', 'https', 'inspector', 'module', 'net',
  'os', 'path', 'perf_hooks', 'process', 'punycode', 'querystring',
  'readline', 'repl', 'stream', 'string_decoder', 'timers', 'tls',
  'trace_events', 'tty', 'url', 'util', 'v8', 'vm', 'wasi',
  'worker_threads', 'zlib',
]

export default tseslint.config(
  {
    ignores: [
      'node_modules/**',
      'dist/**',
      'build/**',
      'publish/assets/**',
      '**/*.min.js',
    ],
  },
  {
    files: ['**/*.js'],
    ...js.configs.recommended,
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
      sourceType: 'module',
    },
    rules: {
      ...js.configs.recommended.rules,
      'no-console': ['error', { allow: ['warn', 'error'] }],
      'no-empty': 'off',
      'no-cond-assign': 'off',
      'no-control-regex': 'off',
      'no-useless-escape': 'off',
      'no-prototype-builtins': 'off',
      'no-useless-assignment': 'off',
      'no-fallthrough': 'off',
      'prefer-const': 'off',
      'no-unused-vars': ['warn', { args: 'none', varsIgnorePattern: '^_' }],
    },
  },
  ...tseslint.configs.recommended.map((config) => ({
    ...config,
    files: ['**/*.ts', '**/*.vue'],
  })),
  ...vue.configs['flat/recommended'],
  {
    files: ['**/*.vue'],
    languageOptions: {
      parserOptions: {
        parser: tseslint.parser,
        extraFileExtensions: ['.vue'],
        templateTokenizer: { pug: 'vue-eslint-parser-template-tokenizer-pug' },
      },
    },
    rules: pugIncompatibleVueRules,
  },
  {
    files: ['**/*.ts', '**/*.vue'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      'no-console': ['error', { allow: ['warn', 'error'] }],
      '@typescript-eslint/no-unused-vars': ['warn', {
        args: 'none',
        varsIgnorePattern: '^_',
        caughtErrors: 'none',
      }],
      '@typescript-eslint/no-empty-object-type': 'off',
      '@typescript-eslint/no-require-imports': 'off',
      '@typescript-eslint/no-namespace': 'off',
      '@typescript-eslint/ban-ts-comment': 'off',
      '@typescript-eslint/no-unused-expressions': 'off',
      '@typescript-eslint/no-useless-assignment': 'off',
      'no-fallthrough': 'off',
      'prefer-const': 'off',
    },
  },
  {
    // Domain 层必须保持纯净：不得依赖框架、渲染层或 Node 运行时。
    files: ['src/domain/**/*.{ts,js,vue}'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [
          {
            group: ['vue', 'electron', '@renderer/*', '@main/*'],
            message: 'domain 层不得依赖框架或上层模块。',
          },
          {
            group: ['node:*', ...nodeBuiltinModules],
            message: 'domain 层不得依赖 Node 内置模块。',
          },
        ],
      }],
      'no-restricted-globals': ['error', ...nodeBuiltinModules.map(name => ({
        name,
        message: 'domain 层不得依赖 Node 内置模块。',
      }))],
    },
  },
)
