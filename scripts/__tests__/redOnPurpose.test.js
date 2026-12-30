// Red on purpose, on a throwaway branch: it proves that one failing test turns the collected check red.
it('fails on purpose', () => {
  expect('one red test').toBe('a green check');
});
