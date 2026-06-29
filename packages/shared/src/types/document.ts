export interface Document {
  id: string
  userId: string | null
  title: string
  filename: string
  contentType: string
  size: number
  s3Key: string
  createdAt: string
  updatedAt: string
}

/** Response of GET /documents/:id/url — a short-lived presigned download URL. */
export interface DocumentDownload {
  url: string
  filename: string
  contentType: string
}
