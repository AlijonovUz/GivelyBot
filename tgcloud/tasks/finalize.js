// Yakuniy tekshiruvning navbatdagi bo'lagi.
import { finalizeStep } from '../lib/lifecycle.js';

export default async function (input) {
  await finalizeStep(input.contestId, input.recounted === true);
}
