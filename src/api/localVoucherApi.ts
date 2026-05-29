import type { LocalVoucherFile } from '../types/accounting'

export const localVoucherApi = {
  async save(file: File | Blob, options: {
    entryId: string
    fileName: string
    mimeType: string
    userEmail: string
    voucherId: string
  }): Promise<LocalVoucherFile> {
    const response = await fetch('/__local_vouchers', {
      method: 'POST',
      headers: {
        'Content-Type': options.mimeType,
        'X-Entry-Id': options.entryId,
        'X-File-Name': encodeURIComponent(options.fileName),
        'X-File-Type': options.mimeType,
        'X-User-Email': options.userEmail,
        'X-Voucher-Id': options.voucherId,
      },
      body: file,
    })
    if (!response.ok) {
      throw new Error('凭证文件保存失败')
    }
    const data = (await response.json()) as { voucher: LocalVoucherFile }
    return data.voucher
  },

  async remove(localPath?: string): Promise<void> {
    if (!localPath) {
      return
    }
    await fetch(`/__local_vouchers?path=${encodeURIComponent(localPath)}`, {
      method: 'DELETE',
    })
  },

  async read(localPath: string, mimeType: string): Promise<Blob> {
    const response = await fetch(
      `/__local_vouchers?path=${encodeURIComponent(localPath)}&type=${encodeURIComponent(mimeType)}`,
    )
    if (!response.ok) {
      throw new Error('凭证文件读取失败')
    }
    return response.blob()
  },
}
