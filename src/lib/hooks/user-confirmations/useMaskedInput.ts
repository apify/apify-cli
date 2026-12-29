import password from '@inquirer/password';

import { promptContext, stdinCheckWrapper } from './_stdinCheckWrapper.js';

interface UseMaskedInputInput {
	message: string;
	mask?: boolean | string;
	validate?: (value: string) => boolean | string | Promise<boolean | string>;
}

export const useMaskedInput = stdinCheckWrapper(async ({ message, mask, validate }: UseMaskedInputInput) => {
	const result = await password({ message, mask: mask ?? '*', validate }, promptContext);

	return result;
});
