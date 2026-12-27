/** An error with a message people can read. */
export class Problem extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code = "problem",
  ) {
    super(message);
    this.name = "Problem";
  }
}
