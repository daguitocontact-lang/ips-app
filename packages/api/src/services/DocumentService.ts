import { randomUUID } from 'crypto'
import { DocumentRepository } from '../repositories/DocumentRepository'
import { StorageService } from './StorageService'

export class DocumentService {
  constructor(
    private repo: DocumentRepository,
    private storage: StorageService,
  ) {}

  async list() {
    const docs = await this.repo.list()
    return { data: docs }
  }

  async upload(input: {
    title: string
    userId?: string
    file: File
  }) {
    const bytes = new Uint8Array(await input.file.arrayBuffer())
    const safeName = input.file.name.replace(/[^\w.\-]+/g, '_')
    const s3Key = `documents/${randomUUID()}-${safeName}`

    await this.storage.upload(s3Key, bytes, input.file.type || 'application/octet-stream')

    const doc = await this.repo.create({
      title: input.title,
      userId: input.userId || null,
      filename: input.file.name,
      contentType: input.file.type || 'application/octet-stream',
      size: input.file.size,
      s3Key,
    })
    return { data: doc }
  }

  async getDownloadUrl(id: string) {
    const doc = await this.repo.findById(id)
    if (!doc) return { error: 'Document not found', status: 404 } as const
    const url = await this.storage.getDownloadUrl(doc.s3Key)
    return { data: { url, filename: doc.filename, contentType: doc.contentType } } as const
  }

  async remove(id: string) {
    const doc = await this.repo.findById(id)
    if (!doc) return { error: 'Document not found', status: 404 } as const
    await this.storage.delete(doc.s3Key)
    await this.repo.delete(id)
    return { data: { success: true } } as const
  }
}
