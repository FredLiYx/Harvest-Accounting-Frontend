import { requestBlob, requestJson } from './accountApi'
import type { VoucherFile } from '../types/accounting'

export const voucherApi = {
  async upload(token: string, file: File, entryId: string): Promise<VoucherFile> {
    const body = new FormData()
    body.append('file', file)
    body.append('entryId', entryId)
    const response = await requestJson<{ voucher: VoucherFile }>('/api/vouchers', {
      method: 'POST',
      token,
      body,
    })
    return response.voucher
  },

  async delete(token: string, id: string): Promise<void> {
    await requestJson<{ ok: boolean }>(`/api/vouchers/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      token,
    })
  },

  download(token: string, url: string): Promise<Blob> {
    return requestBlob(url, { token })
  },
}
