/** One key for a condition however it was written: "Heart disease" and "heart_disease" are the same. */
export const conditionKey = (label: string) => label.trim().toLowerCase().replace(/\s+/g, "_");
