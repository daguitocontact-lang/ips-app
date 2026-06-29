import { desc, eq } from 'drizzle-orm'
import { db } from '../db'
import { documents } from '../db/schema'

type Document = typeof documents.$inferSelect
type InsertDocument = typeof documents.$inferInsert

export class DocumentRepository {
  async list(): Promise<Document[]> {
    return db.select().from(documents).orderBy(desc(documents.createdAt))
  }

  async findById(id: string): Promise<Document | null> {
    const [doc] = await db.select().from(documents).where(eq(documents.id, id)).limit(1)
    return doc ?? null
  }

  async create(data: InsertDocument): Promise<Document> {
    const [doc] = await db.insert(documents).values(data).returning()
    return doc
  }

  async delete(id: string): Promise<Document | null> {
    const [deleted] = await db.delete(documents).where(eq(documents.id, id)).returning()
    return deleted ?? null
  }
}
