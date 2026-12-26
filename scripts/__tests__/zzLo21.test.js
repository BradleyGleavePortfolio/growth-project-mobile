// Throwaway proof, never merged: red in the first attempt only, like a machine that had a bad minute.
it('LO proof A: red in attempt 1 only', () => {
  expect(process.env.GITHUB_RUN_ATTEMPT).not.toBe('1');
});
