import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

import { expect } from 'chai';

type PackageJson = { exports: Record<string, string>; typesVersions: { '*': Record<string, string[]> } };

const ROOT = join(__dirname, '..', '..');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as PackageJson;

/**
 * O pacote não tem a entrada `.`: quem instala só importa os subcaminhos de `exports`. Um módulo novo de
 * `src/sdk` que não sai pelo `Client` precisa do próprio subcaminho, ou fica inalcançável depois do publish.
 */
describe('package exports', () => {
	it.each(['events', 'webhookSignature'])('exposes ./%s with its types', name => {
		expect(existsSync(join(ROOT, 'src', 'sdk', `${name}.ts`))).to.equal(true);
		expect(pkg.exports[`./${name}`]).to.equal(`./dist/sdk/${name}.js`);
		expect(pkg.typesVersions['*'][name]).to.deep.equal([`./dist/sdk/${name}.d.ts`]);
	});
});
