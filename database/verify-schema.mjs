// Read-only verification; no changes to ERP.
import { createERPClient } from './erp-rest.mjs';
import { inspectSchema, reportSchema } from './schema-tools.mjs';
try {
  const result = await inspectSchema(createERPClient());
  reportSchema(result);
  process.exitCode = result.missing.length || result.conflicts.length ? 1 : 0;
} catch (error) {
  console.error('Schema verification stopped: ' + error.message);
  process.exitCode = 1;
}
