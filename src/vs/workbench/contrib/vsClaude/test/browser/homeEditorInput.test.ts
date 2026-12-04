/*---------------------------------------------------------------------------------------------
 *  VS claude cockpit. Part of the VS claude fork (not upstream).
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../../base/test/common/utils.js';
import { HomeEditorInput, HomeEditorInputSerializer } from '../../browser/homeEditorInput.js';

suite('VS claude Home editor input', () => {

	ensureNoDisposablesAreLeakedInTestSuite();

	test('ids are stable and distinct (the tab restore depends on them)', () => {
		assert.strictEqual(HomeEditorInput.ID, 'workbench.editors.vsClaude.homeInput');
		assert.notStrictEqual(HomeEditorInput.ID, HomeEditorInput.EDITOR_ID);
		assert.strictEqual(HomeEditorInput.RESOURCE.toString(), 'walkThrough://vsclaude_home');
	});

	test('serializer only handles Home inputs and keeps no state', () => {
		const serializer = new HomeEditorInputSerializer();
		assert.strictEqual(serializer.canSerialize({} as never), false);
		assert.strictEqual(serializer.serialize({} as never), undefined);
	});
});
