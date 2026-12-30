import type { AxiosInstance } from 'axios'
import type { B3PendingReview, B3ImportCommitResponse, B3PreviewResponse, B3MatchResponse, B3BrokerOption, B3BrokerAliasResponse, B3BrokerRegistrationResponse } from '../types/b3Import'

/**
 * Pré-visualiza negociações da B3 sem gravar transações.
 * Reutiliza o Axios existente e sua autenticação JWT.
 */
export async function previewB3Spreadsheet(
    api: Pick<AxiosInstance, 'post' | 'defaults'>,
    file: File,
): Promise<B3PreviewResponse> {
  const formData = new FormData()
  formData.append('file', file)

  const baseURL = (api.defaults.baseURL ?? '').replace(/\/+$/, '')

  // A API de importação usa /api/imports, não /api/v1.
  // Remove o prefixo de versionamento quando presente.
  const apiRoot = baseURL.replace(/\/api(?:\/v\d+)?$/i, '')

  const endpoint = `${apiRoot}/api/imports/b3/preview`

  // Não definir Content-Type: o navegador adiciona o multipart boundary.
  const { data } = await api.post<B3PreviewResponse>(endpoint, formData)

  return data
}

/** Evita /api/v1/api/... e mantém o interceptor de JWT do Axios. */
function b3Endpoint(api: Pick<AxiosInstance, 'defaults'>, suffix: string): string {
  const baseURL = (api.defaults.baseURL ?? '').replace(/\/+$/, '')
  const root = baseURL.replace(/\/api(?:\/v\d+)?$/i, '')
  return `${root}/api/imports/b3/${suffix}`
}

export async function matchB3Spreadsheet(api: Pick<AxiosInstance, 'post' | 'defaults'>, file: File): Promise<B3MatchResponse> {
  const formData = new FormData()
  formData.append('file', file)
  const { data } = await api.post<B3MatchResponse>(b3Endpoint(api, 'matches'), formData)
  return data
}

export async function listB3BrokerOptions(api: Pick<AxiosInstance, 'get' | 'defaults'>): Promise<B3BrokerOption[]> {
  const { data } = await api.get<B3BrokerOption[]>(b3Endpoint(api, 'broker-options'))
  return data
}

export async function confirmB3BrokerAlias(api: Pick<AxiosInstance, 'post' | 'defaults'>, institution: string, brokerId: number): Promise<B3BrokerAliasResponse> {
  const { data } = await api.post<B3BrokerAliasResponse>(b3Endpoint(api, 'broker-aliases'), { institution, brokerId })
  return data
}

/** Cadastra corretora e associa o nome da B3 na mesma transação backend. */
export async function registerB3Broker(
  api: Pick<AxiosInstance, 'post' | 'defaults'>,
  institution: string,
  brokerName: string,
): Promise<B3BrokerRegistrationResponse> {
  const { data } = await api.post<B3BrokerRegistrationResponse>(
    b3Endpoint(api, 'broker-registration'),
    { institution, brokerName },
  )
  return data
}

/** Consulta catálogo confiável, sem cadastrar ativo. */
export async function lookupB3Asset(api: Pick<AxiosInstance, 'get' | 'defaults'>, ticker: string): Promise<import('../types/b3Import').B3AssetCandidate> {
  const { data } = await api.get<import('../types/b3Import').B3AssetCandidate>(b3Endpoint(api, 'assets/candidate'), { params: { ticker } })
  return data
}

/** Só chama após confirmação explícita na interface; não importa negociações. */
export async function registerB3Asset(api: Pick<AxiosInstance, 'post' | 'defaults'>, ticker: string): Promise<import('../types/b3Import').B3AssetRegistrationResponse> {
  const { data } = await api.post<import('../types/b3Import').B3AssetRegistrationResponse>(b3Endpoint(api, 'assets/register'), { ticker })
  return data
}

/** IM-041: analisa uma carteira, sem criar transações. */
export async function reconcileB3Spreadsheet(
  api: Pick<AxiosInstance, 'post' | 'defaults'>,
  file: File,
  portfolioId: number,
): Promise<import('../types/b3Import').B3ReconciliationResponse> {
  const formData = new FormData()
  formData.append('file', file)
  const { data } = await api.post<import('../types/b3Import').B3ReconciliationResponse>(
    b3Endpoint(api, 'reconcile'), formData, { params: { portfolioId } },
  )
  return data
}

/** IM-042: chamada única, explícita, atomicamente revalidada pelo backend. */
export async function commitB3Spreadsheet(
  api: Pick<AxiosInstance, 'post' | 'defaults'>,
  file: File,
  portfolioId: number,
): Promise<import('../types/b3Import').B3ImportCommitResponse> {
  const formData = new FormData()
  formData.append('file', file)
  const { data } = await api.post<import('../types/b3Import').B3ImportCommitResponse>(
    b3Endpoint(api, 'commit-partial'), formData, { params: { portfolioId, confirmed: true } },
  )
  return data
}

/** Histórico auditável limitado à carteira autenticada; consulta sem qualquer gravação. */
export async function listB3RejectedAttempts(
  api: Pick<AxiosInstance, 'get' | 'defaults'>,
  portfolioId: number,
): Promise<import('../types/b3Import').B3RejectedAttempt[]> {
  const { data } = await api.get<import('../types/b3Import').B3RejectedAttempt[]>(
    b3Endpoint(api, 'rejected-attempts'), { params: { portfolioId } },
  )
  return data
}

/** IM-064: cadastra automaticamente identidades confirmadas, antes da conciliação financeira. */
export async function autoRegisterB3Spreadsheet(
  api: Pick<AxiosInstance, 'post' | 'defaults'>, file: File, portfolioId: number, offset: number,
): Promise<{ nextOffset: number; totalTickers: number; createdAssets: number; createdBrokers: number; reusedAssets: number; reusedBrokers: number; unresolvedTickers: string[]; totalRows: number }> {
  const formData = new FormData()
  formData.append('file', file)
  const { data } = await api.post(b3Endpoint(api, 'auto-register'), formData, { params: { portfolioId, offset } })
  return data
}

/** Arquiva o apontamento após conferência humana; não exclui a evidência. */
export async function resolveB3RejectedAttempt(
  api: Pick<AxiosInstance, 'post' | 'defaults'>,
  portfolioId: number, attemptId: number, note: string,
): Promise<void> {
  await api.post(b3Endpoint(api, `rejected-attempts/${attemptId}/resolve`),
    { note, confirmed: true }, { params: { portfolioId } })
}

/** Arquiva somente UMA linha rejeitada; preserva as demais abertas e toda a trilha de auditoria. */
export async function resolveB3RejectedRow(
  api: Pick<AxiosInstance, 'post' | 'defaults'>,
  portfolioId: number, attemptId: number, excelRow: number, note: string,
): Promise<void> {
  await api.post(b3Endpoint(api, `rejected-attempts/${attemptId}/rows/${excelRow}/resolve`),
    { note, confirmed: true }, { params: { portfolioId } })
}

export function b3Pending(api: Pick<AxiosInstance, 'post' | 'defaults'>, portfolioId: number) {
  const url = (suffix: string) => b3Endpoint(api, `rejected-attempts/${suffix}`)
  const config = { params: { portfolioId } }
  return {
    reconcile: async () => (await api.post<number>(url('reconcile'), {}, config)).data,
    restore: async (attempt: number, file: File) => {
      const form = new FormData()
      form.append('file', file)
      return (await api.post<number>(url(`${attempt}/source`), form, config)).data
    },
    register: async (attempt: number, lines: number[]) => {
      let offset = 0
      const unresolved = new Set<string>()
      for (;;) {
        const { data } = await api.post<Awaited<ReturnType<typeof autoRegisterB3Spreadsheet>>>(
          url(`${attempt}/register`), { lines, confirmed: true }, { params: { portfolioId, offset } })
        if (!(data.nextOffset > offset && data.nextOffset <= data.totalTickers)) throw new Error('Lote inválido')
        data.unresolvedTickers.forEach(ticker => unresolved.add(ticker))
        offset = data.nextOffset
        if (offset === data.totalTickers) return [...unresolved]
      }
    },
    preview: async (attempt: number, lines: number[]) =>
      (await api.post<B3PendingReview>(url(`${attempt}/preview`), { lines }, config)).data,
    commit: async (attempt: number, review: B3PendingReview) =>
      (await api.post<B3ImportCommitResponse>(url(`${attempt}/commit`), {
        lines: review.eligible.map(row => row.excelRow), fingerprint: review.fingerprint, confirmed: true,
      }, config)).data,
  }
}
