// Throwaway proof, never merged: red in the fourth attempt only.
it('LO proof B: red in attempt 4 only', () => {
  expect(process.env.GITHUB_RUN_ATTEMPT).not.toBe('4');
});
