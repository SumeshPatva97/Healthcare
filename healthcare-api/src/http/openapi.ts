import { extendZodWithOpenApi } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

extendZodWithOpenApi(z);

export { z };

/** Plain words for problems that a schema does not explain itself. */
z.config({
  customError(issue) {
    if (issue.code === "invalid_type") return issue.input === undefined || issue.input === null || Number.isNaN(issue.input) ? "This is required." : issue.expected === "int" ? "Use a whole number." : "This is not in the right form.";
    if (issue.code === "too_small" && issue.origin === "number") return `Use ${issue.minimum} or more.`;
    if (issue.code === "too_big" && issue.origin === "number") return `Use ${issue.maximum} or less.`;
    if (issue.code === "invalid_format" && issue.format === "date") return "Choose a date.";
    return undefined;
  },
});
