// Read-only plan by default. Explicit --apply creates ONLY wholly missing records.
import { createERPClient } from './erp-rest.mjs';
import { inspectSchema, reportSchema, createMissingSchema } from './schema-tools.mjs';
try {
  const args = process.argv.slice(2);
  if (args.some(a => a !== '--apply')) throw new Error('Usage: node database/setup-schema.mjs [--apply]');
  const erp = createERPClient();
  let result = await inspectSchema(erp);
  reportSchema(result);
  if (args.includes('--apply')) {
    await createMissingSchema(erp, result, process.env.ERP_SCHEMA_MODULE || 'Custom');
    result = await inspectSchema(erp);
    reportSchema(result);
  } else {
    console.log('Plan only. Existing records are not modified. Review before using --apply.');
  }
  process.exitCode = result.conflicts.length || result.missing.length ? 1 : 0;
} catch (error) {
  console.error('Schema setup stopped: ' + error.message);
  console.error('If any records were already created, rerun read-only verification; never delete historical data.');
  process.exitCode = 1;
}
