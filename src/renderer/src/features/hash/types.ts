export type HashCategory = 'sha2' | 'sha3' | 'blake' | 'legacy' | 'checksums' | 'kdf'
export type HashEngineId = 'hash-wasm' | 'noble'
export type HashExecutionKind = 'streaming' | 'kdf'
export type DigestOutputFormat = 'hex-lower' | 'hex-upper' | 'base64'
export type TextInputEncoding = 'utf8' | 'hex'
export type HashParamKind =
  'xof-bytes' | 'xxhash-seed' | 'argon2' | 'bcrypt' | 'scrypt' | 'pbkdf2' | 'hkdf'

export interface HashComputeOptions {
  hmacEnabled?: boolean
  hmacKey?: string
  hmacKeyEncoding?: TextInputEncoding
  xofOutputBytes?: number
  xxhashSeed?: number
  kdfSalt?: string
  argon2Iterations?: number
  argon2MemoryKiB?: number
  argon2Parallelism?: number
  bcryptCost?: number
  scryptCostN?: number
  scryptBlockSizeR?: number
  pbkdf2Iterations?: number
  hkdfInfo?: string
  kdfKeyLength?: number
}

export interface StreamingHasher {
  update: (chunk: Uint8Array) => void
  digestHex: () => string
  hmacApplied: boolean
}

export interface KdfComputeResult {
  hex: string
  encoded?: string
  note?: string
}

export interface HashAlgorithm {
  id: string
  order: number
  name: string
  description: string
  example: string
  category: HashCategory
  engine: HashEngineId
  executionKind: HashExecutionKind
  digestBits: number
  supportsHmac: boolean
  paramKind?: HashParamKind
  createHasher?: (options?: HashComputeOptions) => Promise<StreamingHasher>
  computeKdf?: (data: Uint8Array, options?: HashComputeOptions) => Promise<KdfComputeResult>
}

export interface HashDigestEntry {
  algorithmId: string
  hex: string
  encoded?: string
  hmacApplied: boolean
  note?: string
  skippedReason?: string
}

export type HashSourceDescriptor =
  { kind: 'text'; text: string; encoding: TextInputEncoding } | { kind: 'file'; file: File }

export interface HashSessionSnapshot {
  activeTab: 'single' | 'all'
  selectedAlgorithmId: string
  plainText: string
  inputEncoding: TextInputEncoding
  loadedFile: File | null
  outputFormat: DigestOutputFormat
  options: HashComputeOptions
  verifyInput: string
  batchCategory: HashCategory | 'all'
  batchQuery: string
}
