import {
  keccak256,
  stringToBytes,
  isHex,
  getAddress,
  isAddress,
  parseAbiItem,
  parseAbiParameters,
  encodeFunctionData,
  encodeAbiParameters,
  decodeFunctionData,
  decodeAbiParameters,
  toFunctionSelector,
  toEventSelector,
  pad,
  type Abi,
  type AbiFunction,
  type AbiParameter
} from 'viem';

export interface AbiPreset {
  id: string;
  label: string;
  mode: 'function' | 'constructor';
  signature: string;
  sampleArgs: string[];
}

export const ABI_PRESETS: AbiPreset[] = [
  {
    id: 'erc20-transfer',
    label: 'ERC-20: transfer(address,uint256)',
    mode: 'function',
    signature: 'function transfer(address to, uint256 amount)',
    sampleArgs: ['0x71C7656EC7ab88b098defB751B7401B5f6d8976F', '1000000000000000000']
  },
  {
    id: 'erc20-approve',
    label: 'ERC-20: approve(address,uint256)',
    mode: 'function',
    signature: 'function approve(address spender, uint256 amount)',
    sampleArgs: [
      '0x111111125421cA6dc452d289314280a0f8842A65',
      '115792089237316195423570985008687907853269984665640564039457584007913129639935'
    ]
  },
  {
    id: 'uniswap-swap',
    label: 'DEX: swapExactTokensForTokens(...)',
    mode: 'function',
    signature:
      'function swapExactTokensForTokens(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline)',
    sampleArgs: [
      '1000000000',
      '995000000',
      '["0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2"]',
      '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
      '1798761600'
    ]
  },
  {
    id: 'erc20-constructor',
    label: 'Constructor: (string,string,uint8,uint256)',
    mode: 'constructor',
    signature: 'string name, string symbol, uint8 decimals, uint256 initialSupply',
    sampleArgs: ['DevUtils Token', 'DEVU', '18', '1000000000000000000000000']
  }
];

export interface ParsedSignatureInfo {
  name: string;
  inputs: readonly AbiParameter[];
  selector: `0x${string}` | null;
  error: string | null;
}

export function parseSoliditySignature(
  mode: 'function' | 'constructor',
  rawSignature: string
): ParsedSignatureInfo {
  const trimmed = rawSignature.trim();
  if (!trimmed) {
    return { name: '', inputs: [], selector: null, error: 'Enter a Solidity signature or parameter list.' };
  }

  try {
    if (mode === 'constructor') {
      const cleaned = trimmed
        .replace(/^constructor\s*\(/i, '')
        .replace(/\)\s*$/, '')
        .trim();
      if (!cleaned) {
        return { name: 'constructor', inputs: [], selector: null, error: null };
      }
      const params = parseAbiParameters(cleaned);
      return { name: 'constructor', inputs: params, selector: null, error: null };
    }

    const normalized = trimmed.startsWith('function ') ? trimmed : `function ${trimmed}`;
    const item = parseAbiItem(normalized) as AbiFunction;
    if (item.type !== 'function') {
      return { name: '', inputs: [], selector: null, error: 'Signature must describe a function.' };
    }

    const selector = toFunctionSelector(item);
    return { name: item.name, inputs: item.inputs, selector, error: null };
  } catch (err: unknown) {
    return {
      name: '',
      inputs: [],
      selector: null,
      error: err instanceof Error ? err.message.split('\n')[0] : 'Invalid Solidity signature syntax.'
    };
  }
}

/**
 * Coerces user string inputs into typed JS values expected by viem's ABI encoder
 */
function coerceAbiValue(rawValue: string, param: AbiParameter): unknown {
  const val = (rawValue ?? '').trim();
  const type = param.type;

  // Arrays & Tuples: parse as JSON
  if (type.endsWith(']') || type === 'tuple') {
    if (!val) return [];
    const parsed = JSON.parse(val);
    return normalizeJsonBigInts(parsed);
  }

  if (type === 'bool') {
    if (val === 'true' || val === '1') return true;
    if (val === 'false' || val === '0') return false;
    throw new Error(`Invalid bool for "${param.name || type}": use true or false`);
  }

  if (type.startsWith('uint') || type.startsWith('int')) {
    if (!val) return 0n;
    return BigInt(val);
  }

  if (type === 'address') {
    if (!isAddress(val, { strict: false })) {
      throw new Error(`Invalid EVM address for "${param.name || 'address'}"`);
    }
    return getAddress(val.toLowerCase());
  }

  if (type.startsWith('bytes')) {
    if (!val) return '0x';
    if (!isHex(val)) {
      throw new Error(`Value for "${param.name || type}" must be 0x-prefixed hex`);
    }
    return val;
  }

  // string
  return rawValue ?? '';
}

function normalizeJsonBigInts(input: unknown): unknown {
  if (Array.isArray(input)) {
    return input.map(normalizeJsonBigInts);
  }
  if (input !== null && typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input)) {
      out[k] = normalizeJsonBigInts(v);
    }
    return out;
  }
  if (typeof input === 'number' && Number.isInteger(input)) {
    return BigInt(input);
  }
  if (typeof input === 'string' && /^-?\d+$/.test(input)) {
    return BigInt(input);
  }
  return input;
}

export interface EncodeCalldataResult {
  calldata: `0x${string}` | '';
  selector: `0x${string}` | null;
  words: string[];
  error: string | null;
}

export function encodeSolidityCalldata(
  mode: 'function' | 'constructor',
  rawSignature: string,
  argStrings: string[]
): EncodeCalldataResult {
  const parsed = parseSoliditySignature(mode, rawSignature);
  if (parsed.error) {
    return { calldata: '', selector: null, words: [], error: parsed.error };
  }

  try {
    const coercedArgs = parsed.inputs.map((param, idx) =>
      coerceAbiValue(argStrings[idx] ?? '', param)
    );

    if (mode === 'constructor') {
      const encoded = encodeAbiParameters(parsed.inputs, coercedArgs);
      const rawHex = encoded.slice(2);
      const words = rawHex.match(/.{1,64}/g) ?? [];
      return { calldata: encoded, selector: null, words, error: null };
    }

    const normalized = rawSignature.trim().startsWith('function ')
      ? rawSignature.trim()
      : `function ${rawSignature.trim()}`;
    const fnItem = parseAbiItem(normalized) as AbiFunction;
    const calldata = encodeFunctionData({
      abi: [fnItem],
      functionName: fnItem.name,
      args: coercedArgs
    });

    const argsHex = calldata.slice(10); // Strip 0x + 4-byte selector (8 hex chars)
    const words = argsHex.match(/.{1,64}/g) ?? [];

    return {
      calldata,
      selector: parsed.selector,
      words,
      error: null
    };
  } catch (err: unknown) {
    return {
      calldata: '',
      selector: parsed.selector,
      words: [],
      error: err instanceof Error ? err.message.split('\n')[0] : 'Failed to encode ABI parameters.'
    };
  }
}

export interface DecodedParamRow {
  index: number;
  name: string;
  type: string;
  value: string;
}

export interface DecodeCalldataResult {
  functionName: string;
  selector: string | null;
  params: DecodedParamRow[];
  error: string | null;
}

function formatDecodedValue(val: unknown): string {
  if (typeof val === 'bigint') return val.toString();
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (typeof val === 'string') return val;
  return JSON.stringify(
    val,
    (_k, v) => (typeof v === 'bigint' ? v.toString() : v),
    2
  );
}

export function decodeSolidityCalldata(
  abiOrSignature: string,
  rawCalldata: string
): DecodeCalldataResult {
  const sigInput = abiOrSignature.trim();
  const dataInput = rawCalldata.trim();

  if (!dataInput) {
    return { functionName: '', selector: null, params: [], error: 'Paste 0x-prefixed calldata to decode.' };
  }
  if (!isHex(dataInput)) {
    return { functionName: '', selector: null, params: [], error: 'Calldata must be valid 0x-prefixed hex.' };
  }
  if (!sigInput) {
    return { functionName: '', selector: null, params: [], error: 'Provide a function signature, parameter list, or JSON ABI.' };
  }

  try {
    // Case A: User pasted a full JSON ABI array
    if (sigInput.startsWith('[')) {
      const parsedAbi = JSON.parse(sigInput) as Abi;
      const decoded = decodeFunctionData({
        abi: parsedAbi,
        data: dataInput
      });

      const matchedFn = parsedAbi.find(
        (item): item is AbiFunction =>
          item.type === 'function' && item.name === decoded.functionName
      );

      const argsList = Array.isArray(decoded.args) ? decoded.args : [];
      const params: DecodedParamRow[] = argsList.map((val, idx) => ({
        index: idx,
        name: matchedFn?.inputs[idx]?.name || `arg${idx}`,
        type: matchedFn?.inputs[idx]?.type || typeof val,
        value: formatDecodedValue(val)
      }));

      return {
        functionName: decoded.functionName,
        selector: dataInput.slice(0, 10),
        params,
        error: null
      };
    }

    // Case B: Human-readable function signature (e.g., "transfer(address,uint256)")
    if (sigInput.includes('(')) {
      const normalized = sigInput.startsWith('function ') ? sigInput : `function ${sigInput}`;
      const fnItem = parseAbiItem(normalized) as AbiFunction;
      const expectedSelector = toFunctionSelector(fnItem);

      if (dataInput.length >= 10 && dataInput.slice(0, 10).toLowerCase() !== expectedSelector.toLowerCase()) {
        return {
          functionName: fnItem.name,
          selector: expectedSelector,
          params: [],
          error: `Selector mismatch: calldata starts with ${dataInput.slice(0, 10)}, expected ${expectedSelector} for ${fnItem.name}.`
        };
      }

      const decoded = decodeFunctionData({
        abi: [fnItem],
        data: dataInput
      });

      const argsList = Array.isArray(decoded.args) ? decoded.args : [];
      const params: DecodedParamRow[] = argsList.map((val, idx) => ({
        index: idx,
        name: fnItem.inputs[idx]?.name || `arg${idx}`,
        type: fnItem.inputs[idx]?.type || typeof val,
        value: formatDecodedValue(val)
      }));

      return {
        functionName: fnItem.name,
        selector: expectedSelector,
        params,
        error: null
      };
    }

    // Case C: Constructor / raw ABI parameter types without selector (e.g., "address owner, uint256 supply")
    const abiParams = parseAbiParameters(sigInput);
    const decodedTuple = decodeAbiParameters(abiParams, dataInput);
    const params: DecodedParamRow[] = decodedTuple.map((val, idx) => ({
      index: idx,
      name: abiParams[idx]?.name || `param${idx}`,
      type: abiParams[idx]?.type || typeof val,
      value: formatDecodedValue(val)
    }));

    return {
      functionName: 'Raw Parameters / Constructor',
      selector: null,
      params,
      error: null
    };
  } catch (err: unknown) {
    return {
      functionName: '',
      selector: null,
      params: [],
      error: err instanceof Error ? err.message.split('\n')[0] : 'Unable to decode calldata with provided ABI.'
    };
  }
}

export interface KeccakAnalysisResult {
  fullHash: `0x${string}` | '';
  functionSelector: string;
  eventTopic0: string;
  eip1967Slot: string;
  byteLength: number;
  error: string | null;
}

export function computeKeccakAnalysis(
  input: string,
  inputFormat: 'utf8' | 'hex'
): KeccakAnalysisResult {
  if (!input) {
    return {
      fullHash: '',
      functionSelector: '',
      eventTopic0: '',
      eip1967Slot: '',
      byteLength: 0,
      error: null
    };
  }

  try {
    let hash: `0x${string}`;
    let byteLength = 0;

    if (inputFormat === 'hex') {
      const normalizedHex = input.trim().startsWith('0x') ? input.trim() : `0x${input.trim()}`;
      if (!isHex(normalizedHex)) {
        return {
          fullHash: '',
          functionSelector: '',
          eventTopic0: '',
          eip1967Slot: '',
          byteLength: 0,
          error: 'Input is not valid hexadecimal bytes.'
        };
      }
      byteLength = (normalizedHex.length - 2) / 2;
      hash = keccak256(normalizedHex);
    } else {
      const bytes = stringToBytes(input);
      byteLength = bytes.byteLength;
      hash = keccak256(bytes);
    }

    // Compute canonical selector/topic if input looks like a Solidity signature
    let functionSelector = hash.slice(0, 10);
    let eventTopic0: string = hash;

    if (inputFormat === 'utf8' && input.includes('(') && input.endsWith(')')) {
      try {
        functionSelector = toFunctionSelector(input.trim());
        eventTopic0 = toEventSelector(input.trim());
      } catch {
        // Keep raw hash slices if signature has named params not normalized
      }
    }

    // EIP-1967 Proxy Storage Slot: bytes32(uint256(keccak256(label)) - 1)
    const slotBigInt = BigInt(hash) - 1n;
    const eip1967Slot = `0x${slotBigInt.toString(16).padStart(64, '0')}`;

    return {
      fullHash: hash,
      functionSelector,
      eventTopic0,
      eip1967Slot,
      byteLength,
      error: null
    };
  } catch (err: unknown) {
    return {
      fullHash: '',
      functionSelector: '',
      eventTopic0: '',
      eip1967Slot: '',
      byteLength: 0,
      error: err instanceof Error ? err.message : 'Keccak-256 computation failed.'
    };
  }
}

export interface ChecksumAddressRow {
  raw: string;
  isValid: boolean;
  status: 'valid-checksum' | 'unchecksummed' | 'invalid-checksum' | 'invalid-format';
  checksummed: string;
  lowercase: string;
  abiWord32: string;
}

export function inspectEvmAddresses(multilineInput: string): ChecksumAddressRow[] {
  const lines = multilineInput
    .split(/[\n,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  return lines.map((raw) => {
    const looseValid = isAddress(raw, { strict: false });
    if (!looseValid) {
      return {
        raw,
        isValid: false,
        status: 'invalid-format',
        checksummed: '',
        lowercase: '',
        abiWord32: ''
      };
    }

    const strictValid = isAddress(raw, { strict: true });
    const checksummed = getAddress(raw.toLowerCase());
    const lowercase = checksummed.toLowerCase();
    const abiWord32 = pad(lowercase as `0x${string}`, { size: 32 });

    let status: ChecksumAddressRow['status'] = 'valid-checksum';
    if (raw === lowercase || raw === checksummed.toUpperCase().replace('0X', '0x')) {
      status = 'unchecksummed';
    } else if (!strictValid) {
      status = 'invalid-checksum';
    }

    return {
      raw,
      isValid: true,
      status,
      checksummed,
      lowercase,
      abiWord32
    };
  });
}