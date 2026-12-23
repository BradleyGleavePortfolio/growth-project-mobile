module.exports = {
  preset: 'jest-expo',
  rootDir: '../../..',
  setupFilesAfterEnv: ['<rootDir>/src/testSupport/lo1175/lo.setup.js', '<rootDir>/jest.setup.js'],
  testPathIgnorePatterns: ['/node_modules/', '/.expo/', '/scripts/__tests__/fixtures/'],
};
