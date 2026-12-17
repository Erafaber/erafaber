// The price test's ordinary samples (blockchain/test/price-measure.js samplesOf), as plain data for a browser (Node only).
import { samplesOf } from '../../../test/price-measure.js';
import { programFiles } from '../../../test/build-vectors.mjs';
export const samples = () => samplesOf(programFiles());
