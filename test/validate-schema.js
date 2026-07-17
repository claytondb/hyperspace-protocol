const Ajv = require('ajv/dist/2020');
const fs = require('fs');
const ajv = new Ajv({ allErrors: true, strict: false });
const schema = JSON.parse(fs.readFileSync('world.schema.json', 'utf8'));
const validate = ajv.compile(schema);
let fail = 0;
for (const f of fs.readdirSync('examples').filter(f => f.endsWith('.world.json'))) {
  const data = JSON.parse(fs.readFileSync('examples/' + f, 'utf8'));
  const okv = validate(data);
  console.log((okv ? '  ✓ ' : '  ✗ ') + f + (okv ? '' : '  ' + ajv.errorsText(validate.errors)));
  if (!okv) fail++;
}
// negative test: an invalid manifest must fail
const bad = validate({ name: 'no version member' });
console.log((!bad ? '  ✓ ' : '  ✗ ') + 'rejects manifest missing "hyperspace" member');
if (bad) fail++;
process.exit(fail ? 1 : 0);
