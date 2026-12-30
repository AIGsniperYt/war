import globals from 'globals';

const sharedRules = {
  'no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
  'no-undef': 'warn',
  'no-constant-condition': 'warn',
  'no-empty': 'warn',
  eqeqeq: ['warn', 'always'],
  curly: ['warn', 'all'],
  'no-implicit-globals': 'warn',
  'no-redeclare': 'warn',
};

export default [
  {
    files: ['src/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...globals.browser,
      },
    },
    rules: sharedRules,
  },
  {
    files: ['tests/**/*.js', 'scripts/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...globals.node,
      },
    },
    rules: {
      ...sharedRules,
      'no-unused-vars': 'off',
      'no-undef': 'off',
    },
  },
];
