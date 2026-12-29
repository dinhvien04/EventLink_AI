// Run on the server with its existing environment. Never load or echo env files.
import { configIssues } from "../src/server/ai/workers-ai.ts";

const issues = configIssues();
console.log(JSON.stringify(issues));
if (issues.missing.length || issues.invalid.length) process.exitCode = 1;
