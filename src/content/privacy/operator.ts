import "server-only";

/** Who answers for the data. In the environment and not here, because the repository may be public. */
export const OPERATOR = {
  name: process.env.OPERATOR_NAME?.trim() || null,
  email: process.env.OPERATOR_EMAIL?.trim() || null,
};
