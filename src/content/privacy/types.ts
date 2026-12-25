/** {operator} in a line = who answers for the data, `unknown` when it is not set. */
export type PrivacyText = { unknown: string; sections: { title: string; lines: string[] }[] };
