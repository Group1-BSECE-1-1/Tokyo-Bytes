import fs from 'node:fs';
export const schema = JSON.parse(fs.readFileSync(new URL('./schema.json', import.meta.url), 'utf8'));
export const providers = ['GCash','Maya','GoTyme Bank','BDO','BPI','Metrobank','UnionBank','LANDBANK','QR Ph'];
const options = value => String(value ?? '').split(/\r?\n/).map(s => s.trim());
const yes = value => Number(value ?? 0) === 1;

// Inspect both native DocType fields and Custom Field records. Existing fields
// are never overwritten by the setup script. Property Setters are reviewed manually.
export async function inspectSchema(erp) {
  const missing = [], conflicts = [];
  for (const def of schema.doctypes) {
    const actual = await erp.get('DocType', def.name);
    if (!actual) { missing.push({ type: 'DocType', def }); continue; }
    if (!yes(actual.custom) || yes(actual.is_submittable) || actual.autoname !== def.autoname)
      conflicts.push(def.name + ': must be custom, non-submittable, named by order_no');
    const extra = await erp.list('Custom Field', [['dt','=',def.name]],
      ['fieldname','fieldtype','options','reqd','unique']);
    const fields = new Map([...(actual.fields || []), ...extra].map(f => [f.fieldname, f]));
    for (const f of def.fields) {
      const a = fields.get(f.fieldname);
      const label = def.name + '.' + f.fieldname;
      if (!a) { conflicts.push(label + ': missing — add the field using the manifest'); continue; }
      const compatible = a.fieldtype === f.fieldtype ||
        (['stock_entry_reference','original_erp_record'].includes(f.fieldname) && a.fieldtype === 'Data') ||
        (f.fieldname === 'payment_provider' && a.fieldtype === 'Select' &&
         [''].concat(providers).every(v => options(a.options).includes(v)));
      if (!compatible) conflicts.push(label + ': expected ' + f.fieldtype + ', found ' + a.fieldtype);
      if (f.fieldtype === 'Select' && !options(f.options).every(v => options(a.options).includes(v)))
        conflicts.push(label + ': missing required Select options');
      if (f.fieldtype === 'Link' && a.fieldtype === 'Link' && a.options !== f.options)
        conflicts.push(label + ': expected link to ' + f.options);
      if (f.unique && !yes(a.unique)) conflicts.push(label + ': must be unique');
      if (f.fieldname === 'order_no' && !yes(a.reqd)) conflicts.push(label + ': must be required');
      if (['demo_transaction','payment_provider','subtotal','discount_type','discount_amount','discount_verified'].includes(f.fieldname)
          && yes(a.reqd) && ['payment_provider','subtotal','discount_amount'].includes(f.fieldname))
        conflicts.push(label + ': must not be required for ordinary cash orders');
    }
  }
  for (const def of schema.custom_fields) {
    const name = def.dt + '-' + def.fieldname;
    const actual = await erp.get('Custom Field', name);
    if (!actual) { missing.push({ type: 'Custom Field', def }); continue; }
    if (actual.dt !== def.dt || actual.fieldname !== def.fieldname ||
        actual.fieldtype !== 'Data' || !yes(actual.unique) || yes(actual.reqd))
      conflicts.push(name + ': expected unique, optional Data field');
  }
  return { missing, conflicts };
}
export function reportSchema(result) {
  for (const m of result.missing) console.log('MISSING ' + m.type + ': ' + (m.def.name || m.def.dt + '.' + m.def.fieldname));
  for (const text of result.conflicts) console.log('REVIEW  ' + text);
  if (!result.missing.length && !result.conflicts.length) console.log('Expected custom schema fields verified.');
}
export async function createMissingSchema(erp, result, moduleName = 'Custom') {
  if (result.conflicts.length)
    throw new Error('Existing schema needs manual review; no automatic changes made.');
  if (result.missing.some(m => m.type === 'DocType') && !await erp.get('Module Def', moduleName))
    throw new Error('Choose an existing ERP Module Def with ERP_SCHEMA_MODULE before creating DocTypes.');
  // Order Record comes before Refund Record (which links to it).
  for (const m of result.missing) {
    if (m.type === 'DocType') {
      if (await erp.get('DocType', m.def.name)) throw new Error('Schema changed during setup; rerun verification.');
      await erp.create('DocType', { ...m.def, module: moduleName,
        permissions: [{ role: 'System Manager', read: 1, write: 1, create: 1, report: 1 }] });
    } else {
      if (await erp.get('Custom Field', m.def.dt + '-' + m.def.fieldname))
        throw new Error('Schema changed during setup; rerun verification.');
      await erp.create('Custom Field', m.def);
    }
    console.log('CREATED ' + (m.def.name || m.def.dt + '.' + m.def.fieldname));
  }
}
