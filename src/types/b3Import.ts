export type B3PreviewRow = {
  excelRow: number
  tradeDate: string | null
  movementType: string
  market: string
  expiry: string
  institution: string
  ticker: string
  quantity: number
  unitPrice: number
  totalValue: number
  errors: string[]
  warnings: string[]
}

export type B3PreviewResponse = {
  fileName: string
  totalRows: number
  validRows: number
  invalidRows: number
  rows: B3PreviewRow[]
}

/** Resultado somente de consulta: NÃO representa elegibilidade para gravar operações. */
export type B3MatchRow = {
  excelRow: number
  ticker: string
  institution: string
  assetStatus: string
  assetId: number | null
  brokerStatus: string
  brokerId: number | null
  brokerSuggestions: B3BrokerOption[]
  messages: string[]
}

export type B3MatchResponse = {
  fileName: string
  totalRows: number
  matchedRows: number
  reviewRows: number
  invalidRows: number
  rows: B3MatchRow[]
}

export type B3BrokerOption = {
  id: number
  name: string
}

export type B3BrokerAliasResponse = {
  institution: string
  brokerId: number
  brokerName: string
}

export type B3BrokerRegistrationResponse = {
  institution: string
  brokerId: number
  brokerName: string
}

export type B3AssetCandidate = {
  ticker: string
  name: string
  type: 'STOCK' | 'FII' | 'ETF'
  exchange: string
  assetId: number | null
  requiresReview: boolean
}

export type B3AssetRegistrationResponse = {
  ticker: string
  assetId: number
  created: boolean
}

/** IM-041: resultado somente de consulta; READY não autoriza gravação. */
export type B3ReconciliationRow = {
  excelRow: number
  tradeDate: string | null
  ticker: string
  institution: string
  movementType: string
  assetId: number | null
  brokerId: number | null
  quantity: number | null
  unitPrice: number | null
  status: 'READY' | 'REVIEW' | 'BLOCKED'
  messages: string[]
}
export type B3ReconciliationResponse = {
  fileName: string
  portfolioId: number
  totalRows: number
  readyRows: number
  reviewRows: number
  blockedRows: number
  rows: B3ReconciliationRow[]
}

/** IM-042: retorno persistido do lote de importação. */
export type B3ImportCommitResponse = {
  batchId: number | null
  portfolioId: number
  status: 'IMPORTED' | 'ALREADY_IMPORTED' | 'PARTIALLY_IMPORTED' | 'NO_ELIGIBLE_ROWS'
  importedRows: number
  rejectedRows?: number
  rows: Array<{ excelRow: number; transactionId: number }>
}

/** Pendências auditadas, inclusive quando outras linhas do arquivo foram importadas. */
export type B3RejectedAttempt = {
  id: number
  fileName: string
  rejectedAt: string
  reason: string
  resolutionStatus?: 'OPEN' | 'RESOLVED'
  resolvedAt?: string | null
  resolutionNote?: string | null
  rows: Array<{
    excelRow: number
    reason: string
    ticker?: string | null
    resolutionStatus?: 'OPEN' | 'RESOLVED'
    trade?: B3PreviewRow | null
    resolutionNote?: string | null
    resolvedAt?: string | null
    transactionId?: number | null
    reversed?: boolean
  }>
}

export type B3PendingReview = {
  eligible: B3PreviewRow[]
  blocked: Array<{ excelRow: number; ticker: string; reason: string }>
  fingerprint: string
}
